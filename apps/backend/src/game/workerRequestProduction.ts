import type { AdventureClientMessage } from '@my-game-ratata/contracts'

import type { FarmSowReceipt } from './adventureFarming'
import type { AdventureActionResult } from './adventureTrading'
import type { GameCharacter } from './character'
import type { GameRoom } from './room'
import {
    isWorkerProduction,
    openIncident,
    WORKER_REQUEST_RADIUS,
    type WorkerIncident,
    type WorkerProductionCommand,
    type WorkerRequestClaim,
} from './workerRequestData'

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
