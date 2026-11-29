import {
    HERB_ITEM_IDS,
    HERBALIST_MERCHANT_ID,
    type Vector2,
} from '@my-game-ratata/contracts'

import { resolveAdventureNpc } from './adventureNpc'
import type { AdventureActionResult } from './adventureTrading'
import { planAssetSettlement } from './assetSettlement'
import type { GameCharacter } from './character'
import { findStandingApproach } from './characterSpacing'
import { isCityHerbCollector } from './cityHerbExchange'
import { distance } from './math'
import type { NavigationService } from './navigation'
import {
    availableInventoryQuantity,
    availableItemQuantity,
} from './rewardReservations'
import type { GameRoom } from './room'
import { recordWorkerActivity, recordWorkerResult } from './workerActivityState'
import { stop, WorkerFieldRoute } from './workerNavigation'

const standingDistance = 36
const stalledDeliveryMs = 5_000
const medicinalHerb = HERB_ITEM_IDS.healing

export function hasMedicinalWorkerCargo(actor: GameCharacter): boolean {
    return (
        actor.id === 'npc_lumberjack_1' &&
        actor.tags.has('worker.lumberjack') &&
        availableItemQuantity(actor.inventory, medicinalHerb) > 0
    )
}

export function handOverMedicinalHerbs(
    actor: GameCharacter,
    herbalist: GameCharacter,
    navigation: NavigationService,
    now: number
): AdventureActionResult {
    if (
        !hasMedicinalWorkerCargo(actor) ||
        !actor.tags.has(`worker.city.${actor.locationId}`) ||
        !isCityHerbCollector(herbalist) ||
        resolveAdventureNpc(
            actor,
            HERBALIST_MERCHANT_ID,
            [herbalist],
            now,
            navigation
        ) === undefined
    ) {
        return {
            accepted: false,
            error: 'Для передачи лечебных трав нужна доступная Злата рядом.',
            events: [],
        }
    }
    const items = actor.inventory.flatMap((item) => {
        if (item.itemId !== medicinalHerb) {
            return []
        }
        const quantity = availableInventoryQuantity(
            actor.inventory,
            item.instanceId
        )
        return quantity > 0 ? [{ instanceId: item.instanceId, quantity }] : []
    })
    const accepted =
        planAssetSettlement({
            items: [{ from: actor.inventory, to: herbalist.inventory, items }],
            gold: [],
        })?.commit() === true
    return {
        accepted,
        error: accepted ? null : 'Злата сейчас не может принять травы.',
        events: [],
    }
}

/** A separate stop on a normal timber return, with no new production demand. */
export class WorkerHerbDelivery {
    private readonly route = new WorkerFieldRoute()
    private progress:
        { locationId: string; position: Vector2; at: number } | undefined

    public advance(
        actor: GameCharacter,
        room: GameRoom,
        cityId: string,
        now: number
    ): boolean {
        const herbalist = room.getCharacter(HERBALIST_MERCHANT_ID)
        if (
            !hasMedicinalWorkerCargo(actor) ||
            herbalist?.locationId !== cityId ||
            !isCityHerbCollector(herbalist) ||
            room.social.exchanges.isBusy(herbalist.id) ||
            this.stalled(actor, now)
        ) {
            stop(actor)
            return false
        }
        recordWorkerActivity(
            actor,
            {
                reason: 'working',
                text: 'Несу лечебные травы Злате.',
                intent: 'deliver',
            },
            now
        )
        if (actor.locationId !== cityId) {
            this.route.advance(actor, room, herbalist, standingDistance, now)
            return true
        }
        return this.approachAndDeliver(actor, herbalist, room, now)
    }

    public reset(): void {
        this.progress = undefined
    }

    private approachAndDeliver(
        actor: GameCharacter,
        herbalist: GameCharacter,
        room: GameRoom,
        now: number
    ): boolean {
        const approach = findStandingApproach(
            actor,
            herbalist,
            room,
            standingDistance,
            true
        )
        if (approach.kind === 'followingPath') {
            return true
        }
        if (approach.kind === 'approaching') {
            actor.setPath(approach.path)
            return true
        }
        stop(actor)
        if (approach.kind === 'arrived') {
            const result = room
                .adventureForWorkers()
                .deliverWorkerSupplies(
                    actor,
                    herbalist,
                    room.navigationFor(actor),
                    now
                )
            recordWorkerResult(actor, 'worker_delivery', result, now)
        }
        return false
    }

    private stalled(actor: GameCharacter, now: number): boolean {
        const last = this.progress
        if (
            last?.locationId !== actor.locationId ||
            distance(last.position, actor.position) >= 0.1
        ) {
            this.progress = {
                locationId: actor.locationId,
                position: { ...actor.position },
                at: now,
            }
            return false
        }
        return now - last.at >= stalledDeliveryMs
    }
}
