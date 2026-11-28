import {
    type AdventureResourceNode,
    CENTER_LOCATION_ID,
    type MarketRow,
    WORLD_LOCATION_DEFINITIONS,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { fieldWorkerStockTarget } from './cityEconomyStock'
import { availableItemQuantity } from './rewardReservations'
import type { GameRoom } from './room'
import { recordWorkerActivity, recordWorkerResult } from './workerActivityState'
import { gatherWorkerBrushwood, pickUpWorkerBrushwood } from './workerBrushwood'
import { WorkerFieldRest } from './workerFieldRest'
import { WorkerFieldWorksite } from './workerFieldWorksite'
import { approachCharacter, stop, WorkerFieldRoute } from './workerNavigation'
import {
    type FieldSupplierJob,
    fieldSupplyItems,
    supplyMerchantId,
} from './workerSupplies'

interface FieldSupplyDemand {
    cityId: string
    needed: number
    carried: number
    brushwood: MarketRow | undefined
}

export class WorkerFieldSupplier {
    private readonly worksite: WorkerFieldWorksite
    private readonly route = new WorkerFieldRoute()
    private readonly rest = new WorkerFieldRest()
    private returning = false
    private workingTrip = false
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
        if (demand.needed > 0) {
            this.rest.resume()
        }
        if (
            this.worksite.plant(actor, room, now) ||
            this.advanceDelivery(actor, room, now, demand) ||
            repair(this.route)
        ) {
            return
        }
        if (demand.needed === 0 && this.selected === undefined) {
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
        const progress = this.worksite.gather(actor, room, now)
        if (progress === 'working') {
            this.workingTrip = true
        } else {
            this.returning =
                progress === 'depleted' ||
                demand.carried > 0 ||
                (this.workingTrip && hasBrushwood(actor, demand.brushwood))
        }
    }

    private advanceDelivery(
        actor: GameCharacter,
        room: GameRoom,
        now: number,
        demand: FieldSupplyDemand
    ): boolean {
        if (this.returning || this.selected !== undefined) {
            pickUpWorkerBrushwood(actor, room, demand.brushwood, now)
        }
        const brushwood = hasBrushwood(actor, demand.brushwood)
        this.returning ||=
            this.selected === undefined && this.shouldDeliver(demand, brushwood)
        if (!this.returning) {
            return false
        }
        if (this.forageAtWorksite(actor, room, demand.brushwood, now)) {
            return true
        }
        this.clearWorksite()
        if (!brushwood && !(demand.needed > 0 && demand.carried > 0)) {
            this.finishTrip()
            return false
        }
        this.deliver(actor, room, demand.cityId, now)
        return true
    }

    private shouldDeliver(
        demand: FieldSupplyDemand,
        brushwood: boolean
    ): boolean {
        return demand.needed > 0
            ? demand.carried > 0
            : this.workingTrip && brushwood
    }

    private forageAtWorksite(
        actor: GameCharacter,
        room: GameRoom,
        brushwood: MarketRow | undefined,
        now: number
    ): boolean {
        if (
            brushwood === undefined ||
            this.gatheredBrushwood ||
            this.selected?.locationId !== actor.locationId
        ) {
            return false
        }
        this.gatheredBrushwood = true
        return gatherWorkerBrushwood(actor, room, brushwood, now)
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
            this.job === 'miner' ? 'камень' : 'древесину и хворост'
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
        this.workingTrip = false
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
    return stock === undefined
        ? undefined
        : {
              cityId,
              needed: Math.max(
                  0,
                  fieldWorkerStockTarget(stock.capacity) - stock.stock
              ),
              carried: availableItemQuantity(actor.inventory, material),
              brushwood:
                  job === 'lumberjack'
                      ? rows?.find((row) => row.itemId === 'brushwood')
                      : undefined,
          }
}

function hasBrushwood(
    actor: GameCharacter,
    row: MarketRow | undefined
): boolean {
    return (
        row !== undefined &&
        row.stock < row.capacity &&
        availableItemQuantity(actor.inventory, 'brushwood') > 0
    )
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
