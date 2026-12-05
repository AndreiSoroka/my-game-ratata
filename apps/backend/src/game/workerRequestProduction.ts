import type {
    AdventureClientMessage,
    AdventureResourceNode,
} from '@my-game-ratata/contracts'

import type { FarmSowReceipt } from './adventureFarming'
import type { AdventureActionResult } from './adventureTrading'
import type { GameCharacter } from './character'
import { availableItemQuantity } from './rewardReservations'
import type { GameRoom } from './room'
import { recordWorkerResult } from './workerActivityState'
import {
    isWorkerProduction,
    openIncident,
    WORKER_REQUEST_RADIUS,
    type WorkerIncident,
    type WorkerProductionCommand,
    type WorkerRequestClaim,
} from './workerRequestData'
import type { FallbackWorkerCommands } from './workerRequestPolicy'
import { unsafeWorkRoute } from './workerRequestSafety'
import { isFallbackStone } from './workerRequestWork'
import { fallbackStoneBagLimit } from './workerStoneFallback'

interface TrialSowAuthorization {
    incident: WorkerIncident
    claim: WorkerRequestClaim
    message: AdventureClientMessage
    actor: GameCharacter
    room: GameRoom
}

/** Ordinary trial commands have a synchronous permit. A sow retains its claim until resolution. */
export class WorkerRequestProduction {
    private readonly permits = new Map<string, AdventureClientMessage>()
    private readonly fallbackDeliveries = new Map<string, WorkerIncident>()
    private readonly trialSows = new WeakMap<
        FarmSowReceipt,
        TrialSowAuthorization
    >()

    public allows(
        incident: WorkerIncident | undefined,
        actorId: string,
        message: WorkerProductionCommand,
        continuation?: FarmSowReceipt,
        now?: number
    ): boolean {
        if (message === 'worker_fallback_stone_delivery') {
            return (
                incident !== undefined &&
                fallbackOpen(incident, actorId) &&
                this.fallbackDeliveries.get(actorId) === incident
            )
        }
        if (continuation !== undefined) {
            const trial = this.trialSows.get(continuation)
            if (trial !== undefined) {
                return allowsSow(trial, incident, message, continuation, now)
            }
        }
        return (
            incident === undefined ||
            !openIncident(incident) ||
            !isWorkerProduction(message) ||
            this.permits.get(actorId) === message
        )
    }

    public fallbackCommands(
        incident: WorkerIncident,
        actor: GameCharacter,
        room: GameRoom,
        now: number
    ): FallbackWorkerCommands {
        return {
            gather: (message) => {
                const result = this.performFallbackGather(
                    incident,
                    actor,
                    message,
                    room,
                    now
                )
                recordWorkerResult(actor, message.type, result, now)
                return result
            },
            deliver: (merchant) =>
                this.performFallbackDelivery(
                    incident,
                    actor,
                    merchant,
                    room,
                    now
                ),
        }
    }

    private performFallbackGather(
        incident: WorkerIncident,
        actor: GameCharacter,
        message: AdventureClientMessage,
        room: GameRoom,
        now: number
    ): AdventureActionResult {
        if (
            !fallbackOpen(incident, actor.id) ||
            message.type !== 'gather' ||
            message.nodeId !== incident.stoneFallback?.stoneId
        ) {
            return blockedFallback()
        }
        const stone = room
            .adventureForWorkers()
            .resourceSnapshot(actor.locationId, message.nodeId)[0]
        return canGatherFallbackStone(actor, stone, room, incident, now)
            ? this.perform(incident, actor, message, room, now)
            : blockedFallback()
    }

    private performFallbackDelivery(
        incident: WorkerIncident,
        actor: GameCharacter,
        merchant: GameCharacter,
        room: GameRoom,
        now: number
    ): AdventureActionResult {
        if (
            !fallbackOpen(incident, actor.id) ||
            actor.locationId !== incident.cityId ||
            room.findVisibleTarget(actor, WORKER_REQUEST_RADIUS, now) !==
                undefined
        ) {
            return blockedFallback()
        }
        this.fallbackDeliveries.set(actor.id, incident)
        try {
            return room
                .adventureForWorkers()
                .deliverWorkerSupplies(
                    actor,
                    merchant,
                    room.navigationFor(actor),
                    now,
                    true
                )
        } finally {
            this.fallbackDeliveries.delete(actor.id)
        }
    }

    public perform(
        incident: WorkerIncident,
        actor: GameCharacter,
        message: AdventureClientMessage,
        room: GameRoom,
        now: number
    ): AdventureActionResult {
        this.permits.set(actor.id, message)
        try {
            const result = room.requestAdventure(actor, message, now)
            const receipt = result.farmSowing
            if (receipt !== undefined && incident.claim !== null) {
                incident.farmSowing = {
                    receipt,
                    point: {
                        locationId: actor.locationId,
                        position: { ...actor.position },
                    },
                }
                this.trialSows.set(receipt, {
                    incident,
                    claim: incident.claim,
                    message,
                    actor,
                    room,
                })
            }
            room.publishEvents(result.events)
            return result
        } finally {
            this.permits.delete(actor.id)
        }
    }
}

function fallbackOpen(incident: WorkerIncident, actorId: string): boolean {
    return (
        incident.view.workerId === actorId &&
        incident.published &&
        incident.view.stage === 'waiting' &&
        incident.stoneFallback !== undefined
    )
}

function canGatherFallbackStone(
    actor: GameCharacter,
    stone: AdventureResourceNode | undefined,
    room: GameRoom,
    incident: WorkerIncident,
    now: number
): boolean {
    return (
        isFallbackStone(stone) &&
        actor.inventory.length < fallbackStoneBagLimit &&
        room.findVisibleTarget(actor, WORKER_REQUEST_RADIUS, now) ===
            undefined &&
        !unsafeWorkRoute(actor, room, now, [actor.position]) &&
        room.adventureForWorkers().economy.stoneDeliverySpace(incident.cityId) >
            availableItemQuantity(actor.inventory, 'stone')
    )
}

function blockedFallback(): AdventureActionResult {
    return {
        accepted: false,
        error: 'Запасная работа приостановлена.',
        events: [],
    }
}

function allowsSow(
    trial: TrialSowAuthorization,
    incident: WorkerIncident | undefined,
    message: WorkerProductionCommand,
    receipt: FarmSowReceipt,
    now: number | undefined
): boolean {
    return (
        now !== undefined &&
        incident === trial.incident &&
        incident.view.stage === 'working' &&
        incident.claim === trial.claim &&
        incident.farmSowing?.receipt === receipt &&
        trial.message === message &&
        trial.room.findVisibleTarget(
            trial.actor,
            WORKER_REQUEST_RADIUS,
            now
        ) === undefined
    )
}

export function advanceTrialSow(incident: WorkerIncident): boolean {
    const sow = incident.farmSowing
    if (sow?.receipt.state === 'pending') {
        incident.view.reason = 'Работник сеет пшеницу на проверяемом участке.'
        incident.activityIntent = 'sow'
        incident.activityUntil = sow.receipt.completesAt
        return true
    }
    if (sow?.receipt.state === 'completed') {
        delete incident.farmSowing
        finishWorkerTrial(incident, sow.point)
        return true
    }
    return false
}

export function finishWorkerTrial(
    incident: WorkerIncident,
    point: NonNullable<WorkerIncident['trialPoint']>
): void {
    incident.trialPoint = point
    incident.returnReady = true
    incident.view.stage = 'returning'
}
