import {
    type AdventureResourceNode,
    CENTER_LOCATION_ID,
    WORLD_LOCATION_DEFINITIONS,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { fieldWorkerStockTarget } from './cityEconomyStock'
import { availableItemQuantity } from './rewardReservations'
import type { GameRoom } from './room'
import { recordWorkerActivity, recordWorkerResult } from './workerActivityState'
import { WorkerFieldRest } from './workerFieldRest'
import { WorkerFieldWorksite } from './workerFieldWorksite'
import { gatherWorkerBrushwood, pickUpWorkerMaterial } from './workerForaging'
import { approachCharacter, stop, WorkerFieldRoute } from './workerNavigation'
import {
    type FieldSupplierJob,
    fieldSupplyItems,
    type FieldWorkMaterial,
    supplyMerchantId,
} from './workerSupplies'

interface FieldSupplyDemand {
    cityId: string
    material: FieldWorkMaterial | undefined
}

export class WorkerFieldSupplier {
    private readonly worksite: WorkerFieldWorksite
    private readonly route = new WorkerFieldRoute()
    private readonly rest = new WorkerFieldRest()
    private returning = false
    private gatheredBrushwood = false

    public constructor(private readonly job: FieldSupplierJob) {
        this.worksite = new WorkerFieldWorksite(job)
    }

    public get selected(): AdventureResourceNode | undefined {
        return this.worksite.selected
    }

    public clearWorksite(): void {
        this.worksite.clearWorksite()
    }

    public update(
        actor: GameCharacter,
        room: GameRoom,
        now: number,
        repair: (route: WorkerFieldRoute) => boolean
    ): void {
        if (
            actor.isActionLocked(now) ||
            now < room.adventureForWorkers().workAvailableAt(actor)
        ) {
            return
        }
        const demand = fieldSupplyDemand(actor, room, this.job, now)
        if (demand === undefined) {
            waitForSupply(
                actor,
                now,
                'unavailable',
                'Городской склад недоступен.'
            )
            return
        }
        if (
            this.worksite.plant(actor, room, now) ||
            this.advanceDelivery(actor, room, now, demand) ||
            repair(this.route)
        ) {
            return
        }
        if (demand.material === undefined && this.selected === undefined) {
            this.restInTown(actor, room, demand.cityId, now)
            return
        }
        this.work(actor, room, now, demand)
    }

    private work(
        actor: GameCharacter,
        room: GameRoom,
        now: number,
        demand: FieldSupplyDemand
    ): void {
        const progress = this.worksite.gather(actor, room, now, demand.material)
        if (progress === 'working') {
            this.rest.resume()
            return
        }
        this.returning = progress === 'depleted' || this.hasCargo(actor)
        if (
            !this.returning &&
            progress === 'no_source' &&
            demand.material === 'iron_ore'
        ) {
            this.restInTown(actor, room, demand.cityId, now)
        }
    }

    private advanceDelivery(
        actor: GameCharacter,
        room: GameRoom,
        now: number,
        demand: FieldSupplyDemand
    ): boolean {
        this.pickUpCargo(actor, room, now)
        const cargo = this.hasCargo(actor)
        this.returning ||= this.selected === undefined && cargo
        if (!this.returning) {
            return false
        }
        if (this.forageAtWorksite(actor, room, now)) {
            return true
        }
        this.clearWorksite()
        if (!cargo) {
            this.finishTrip()
            return false
        }
        this.deliver(actor, room, demand.cityId, now)
        return true
    }

    private pickUpCargo(
        actor: GameCharacter,
        room: GameRoom,
        now: number
    ): void {
        if (this.job === 'lumberjack') {
            if (this.returning || this.selected !== undefined) {
                pickUpWorkerMaterial(actor, room, 'brushwood', now)
            }
            return
        }
        if (
            this.selected?.kind === 'stone' &&
            this.selected.locationId === actor.locationId
        ) {
            pickUpWorkerMaterial(actor, room, 'iron_ore', now)
        }
    }

    private hasCargo(actor: GameCharacter): boolean {
        return fieldSupplyItems[this.job].some(
            (itemId) => availableItemQuantity(actor.inventory, itemId) > 0
        )
    }

    private forageAtWorksite(
        actor: GameCharacter,
        room: GameRoom,
        now: number
    ): boolean {
        if (
            this.job !== 'lumberjack' ||
            this.gatheredBrushwood ||
            this.selected?.locationId !== actor.locationId
        ) {
            return false
        }
        this.gatheredBrushwood = true
        return gatherWorkerBrushwood(actor, room, now)
    }

    private deliver(
        actor: GameCharacter,
        room: GameRoom,
        cityId: string,
        now: number
    ): void {
        const merchant = room.getCharacter(supplyMerchantId)
        if (
            merchant?.alive !== true ||
            merchant.locationId !== cityId ||
            merchant.tags.has('state.retired')
        ) {
            waitForSupply(
                actor,
                now,
                'supplier',
                'Городской торговец сейчас недоступен.'
            )
            return
        }
        const materials =
            this.job === 'miner' ? 'камень и руду' : 'древесину и хворост'
        recordWorkerActivity(
            actor,
            {
                reason: 'working',
                text: `Доставляю ${materials} на склад через торговца ${merchant.nickname}.`,
                intent: 'deliver',
            },
            now
        )
        if (actor.locationId !== merchant.locationId) {
            this.route.advance(actor, room, merchant, 36, now)
            return
        }
        if (!approachCharacter(actor, room, merchant, true)) {
            return
        }
        const result = room
            .adventureForWorkers()
            .deliverWorkerSupplies(
                actor,
                merchant,
                room.navigationFor(actor),
                now
            )
        recordWorkerResult(actor, 'worker_delivery', result, now)
        if (result.accepted) {
            this.finishTrip()
        }
    }

    private restInTown(
        actor: GameCharacter,
        room: GameRoom,
        cityId: string,
        now: number
    ): void {
        this.clearWorksite()
        this.finishTrip()
        const place = this.rest.advance(actor, room, cityId, now)
        const material = this.job === 'miner' ? 'камня' : 'древесины'
        recordWorkerActivity(
            actor,
            {
                reason: 'stock_sufficient',
                text:
                    place === ''
                        ? `Городской запас ${material} пополнен.`
                        : `Запас ${material} пополнен, отдыхаю ${place}.`,
                intent: 'wait',
            },
            now
        )
    }

    private finishTrip(): void {
        this.returning = false
        this.gatheredBrushwood = false
    }
}

function fieldSupplyDemand(
    actor: GameCharacter,
    room: GameRoom,
    job: FieldSupplierJob,
    now: number
): FieldSupplyDemand | undefined {
    const cityId =
        WORLD_LOCATION_DEFINITIONS.find((location) =>
            actor.tags.has(`worker.city.${location.id}`)
        )?.id ?? CENTER_LOCATION_ID
    const rows = room.adventureForWorkers().economy.snapshot(cityId, now)?.rows
    const material = fieldSupplyItems[job][0]
    const stock = rows?.find((row) => row.itemId === material)
    if (stock === undefined) {
        return undefined
    }
    if (stock.stock < fieldWorkerStockTarget(stock.capacity)) {
        return { cityId, material }
    }
    const ore = rows?.find((row) => row.itemId === 'iron_ore')
    return {
        cityId,
        material: job === 'miner' && ore?.stock === 0 ? 'iron_ore' : undefined,
    }
}

function waitForSupply(
    actor: GameCharacter,
    now: number,
    reason: 'supplier' | 'unavailable',
    text: string
): void {
    stop(actor)
    recordWorkerActivity(actor, { reason, text, intent: 'wait' }, now)
}
