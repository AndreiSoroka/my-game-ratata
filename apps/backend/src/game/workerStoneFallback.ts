import {
    type AdventureResourceNode,
    INVENTORY_CAPACITY,
} from '@my-game-ratata/contracts'

import type { AdventureActionResult } from './adventureTrading'
import type { GameCharacter } from './character'
import { stopFieldWorkEnergyWait } from './fieldWorkRecovery'
import { gatheringTool } from './harvestRules'
import { resourceApproach, resourceReachable } from './resourcePlacement'
import { availableItemQuantity } from './rewardReservations'
import type { GameRoom } from './room'
import { recordWorkerResult } from './workerActivityState'
import { hasNoRoute } from './workerFarm'
import { approachCharacter, stop, WorkerFieldRoute } from './workerNavigation'
import {
    WORKER_REQUEST_RADIUS,
    type WorkerIncident,
    workTarget,
} from './workerRequestData'
import { atClerk, unsafeWorkRoute } from './workerRequestSafety'
import { gatherWorkerResource, type WorkerCommand } from './workerRequestWork'
import { WorkerStoneFallbackTarget } from './workerStoneFallbackTarget'
import { supplyMerchantId } from './workerSupplies'

const retryMs = 5_000
export const fallbackStoneBagLimit = INVENTORY_CAPACITY - 2
const blockedByDanger =
    'На пути к ближайшей каменной залежи опасно. Жду у распорядителя.'
type Delivery = (merchant: GameCharacter) => AdventureActionResult

/** Work away from the closed mine while its original incident awaits a report. */
export class WorkerStoneFallback {
    public waitReason: string | null = null
    private readonly stone = new WorkerStoneFallbackTarget()
    private readonly route = new WorkerFieldRoute()
    private returningToClerk = true
    private delivering = false
    private nextAttemptAt = 0

    public get stoneId(): string | undefined {
        return this.stone.id
    }

    public stop(actor: GameCharacter, now: number): void {
        this.returningToClerk = true
        this.delivering = false
        this.nextAttemptAt = 0
        this.waitReason = null
        stopFieldWorkEnergyWait(actor, 'trial', now)
        stop(actor)
    }

    public advance(
        incident: WorkerIncident,
        actor: GameCharacter,
        room: GameRoom,
        now: number,
        gather: WorkerCommand,
        deliver: Delivery
    ): boolean {
        const clerk = room.getCharacter(incident.clerkId)
        if (clerk?.alive !== true || clerk.tags.has('state.retired')) {
            return false
        }
        if (!this.resumeAtClerk(actor, clerk, room, now)) {
            return false
        }
        if (
            room.findVisibleTarget(actor, WORKER_REQUEST_RADIUS, now) !==
            undefined
        ) {
            return this.wait(actor, now, blockedByDanger)
        }
        return this.supply(incident, actor, clerk, room, now, gather, deliver)
    }

    private resumeAtClerk(
        actor: GameCharacter,
        clerk: GameCharacter,
        room: GameRoom,
        now: number
    ): boolean {
        if (!this.returningToClerk) {
            return true
        }
        if (now < this.nextAttemptAt || !atClerk(actor, clerk.id, room)) {
            return false
        }
        this.returningToClerk = false
        this.waitReason = null
        return true
    }

    private supply(
        incident: WorkerIncident,
        actor: GameCharacter,
        clerk: GameCharacter,
        room: GameRoom,
        now: number,
        gather: WorkerCommand,
        deliver: Delivery
    ): boolean {
        const space = room
            .adventureForWorkers()
            .economy.stoneDeliverySpace(incident.cityId)
        if (space === 0) {
            return this.wait(
                actor,
                now,
                'На городском складе пока нет места для камня.'
            )
        }
        const cargo = availableItemQuantity(actor.inventory, 'stone')
        const stone = this.stone.find(clerk, room, now)
        const blocked = stoneWorkBlock(actor, stone)
        if (
            cargo > 0 &&
            (this.delivering || cargo >= space || blocked !== null)
        ) {
            return this.deliverStone(incident, actor, room, now, deliver)
        }
        if (blocked !== null || stone === undefined) {
            return this.wait(actor, now, blocked)
        }
        return this.work(incident, actor, room, now, stone, gather)
    }

    private work(
        incident: WorkerIncident,
        actor: GameCharacter,
        room: GameRoom,
        now: number,
        stone: AdventureResourceNode,
        gather: WorkerCommand
    ): boolean {
        const navigation = room.navigationFor(actor)
        const local = stone.locationId === actor.locationId
        const inReach =
            local &&
            stone.bounds !== undefined &&
            resourceReachable(actor, stone.bounds, navigation)
        if (!inReach) {
            const point =
                local && stone.bounds !== undefined
                    ? resourceApproach(actor, stone.bounds, navigation)
                    : stone.position
            return this.travelToStone(incident, actor, room, now, stone, point)
        }
        if (unsafeWorkRoute(actor, room, now, [actor.position])) {
            return this.wait(actor, now, blockedByDanger)
        }
        this.stone.setDangerBlocked(false)
        incident.activityWorksite = workTarget('resource', stone)
        incident.activityIntent = 'work'
        incident.activityReason = 'working'
        incident.view.reason =
            'Пока жду расчистки рудника, добываю обычный камень.'
        stop(actor)
        const result = gatherWorkerResource(actor, room, stone, now, gather)
        if (result.block !== undefined) {
            incident.activityReason = result.block
        }
        if (result.reason !== null) {
            incident.view.reason = result.reason
        }
        return true
    }

    private travelToStone(
        incident: WorkerIncident,
        actor: GameCharacter,
        room: GameRoom,
        now: number,
        stone: AdventureResourceNode,
        point: AdventureResourceNode['position'] | undefined
    ): boolean {
        if (point !== undefined) {
            this.route.advance(
                actor,
                room,
                { ...stone, position: point },
                2,
                now
            )
        }
        if (point === undefined || hasNoRoute(actor)) {
            this.stone.skipUnreachable(stone.id, now)
            return this.wait(actor, now, 'Перепроверяю доступ к залежам камня.')
        }
        const waypoints = actor.remainingPath()
        if (stone.locationId === actor.locationId) {
            waypoints.push(point)
        }
        if (unsafeWorkRoute(actor, room, now, waypoints)) {
            return this.wait(actor, now, blockedByDanger)
        }
        this.stone.setDangerBlocked(false)
        incident.activityWorksite = workTarget('resource', stone)
        incident.activityIntent = 'work'
        incident.activityReason = 'working'
        incident.view.reason =
            'Иду к ближайшей каменной залежи, пока рудник закрыт.'
        return true
    }

    private deliverStone(
        incident: WorkerIncident,
        actor: GameCharacter,
        room: GameRoom,
        now: number,
        deliver: Delivery
    ): boolean {
        this.delivering = true
        const merchant = room.getCharacter(supplyMerchantId)
        if (
            merchant?.alive !== true ||
            merchant.locationId !== incident.cityId
        ) {
            return this.wait(
                actor,
                now,
                'Городской торговец сейчас недоступен.'
            )
        }
        incident.activityIntent = 'deliver'
        incident.activityReason = 'working'
        incident.view.reason = 'Несу обычный камень на городской склад.'
        const arrived =
            actor.locationId === merchant.locationId
                ? approachCharacter(actor, room, merchant, true)
                : this.route.advance(actor, room, merchant, 36, now)
        if (!arrived) {
            return unsafeWorkRoute(actor, room, now, actor.remainingPath()) ||
                hasNoRoute(actor)
                ? this.wait(
                      actor,
                      now,
                      'Жду безопасного прохода к городскому торговцу.'
                  )
                : true
        }
        const result = deliver(merchant)
        recordWorkerResult(actor, 'worker_delivery', result, now)
        this.delivering = false
        return result.accepted || this.wait(actor, now, result.error)
    }

    private wait(
        actor: GameCharacter,
        now: number,
        reason: string | null
    ): false {
        this.stop(actor, now)
        this.nextAttemptAt = now + retryMs
        this.waitReason = reason
        if (reason === blockedByDanger) {
            this.stone.setDangerBlocked(true)
        }
        return false
    }
}

function stoneWorkBlock(
    actor: GameCharacter,
    stone: AdventureResourceNode | undefined
): string | null {
    if (actor.inventory.length >= fallbackStoneBagLimit) {
        return 'Оставляю место в сумке для проверки рудной жилы.'
    }
    if (stone === undefined) {
        return 'Поблизости нет доступной каменной залежи.'
    }
    return gatheringTool(actor, stone, 'harvest') === undefined
        ? 'Для добычи камня нужна исправная кирка.'
        : null
}
