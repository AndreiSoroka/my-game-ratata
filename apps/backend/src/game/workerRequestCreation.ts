import {
    getWorldLocationDefinition,
    HOSTILE_TROPHY_ITEMS,
    type WorkerSettlementProfile,
    type WorkerWorkTarget,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { GameRoom } from './room'
import { WORKER_REQUEST_RADIUS, type WorkerIncident } from './workerRequestData'
import type { WorkerWorkAdapter } from './workerRequestWork'
import { WorkerStoneFallback } from './workerStoneFallback'

export function createWorkerIncident(
    id: string,
    actor: GameCharacter,
    job: string,
    room: GameRoom,
    now: number,
    profiles: readonly WorkerSettlementProfile[],
    adapters: ReadonlyMap<string, WorkerWorkAdapter>,
    target?: WorkerWorkTarget
): WorkerIncident | undefined {
    if (!actor.alive || actor.tags.has('state.retired')) {
        return undefined
    }
    const adapter = adapters.get(job)
    const threat = room.findVisibleTarget(actor, WORKER_REQUEST_RADIUS, now)
    const trophy =
        threat === undefined
            ? undefined
            : HOSTILE_TROPHY_ITEMS[threat.archetype]
    const profile = profiles.find((entry) =>
        actor.tags.has(`worker.city.${entry.cityId}`)
    )
    if (
        adapter === undefined ||
        threat === undefined ||
        trophy === undefined ||
        profile === undefined
    ) {
        return undefined
    }
    const worksite = requestWorksite(actor, adapter, room, now, target)
    const stoneFallback = minerStoneFallback(actor, job, room, threat, target)
    return {
        view: {
            id,
            cityId: profile.cityId,
            clerkId: profile.clerkId,
            workerId: actor.id,
            workerName: actor.nickname,
            locationId: worksite.locationId,
            locationName:
                getWorldLocationDefinition(worksite.locationId)?.name ??
                worksite.locationId,
            ...reportedDangerLocation(stoneFallback, threat, worksite),
            enemyName: threat.nickname,
            requiredTrophyItemId: trophy,
            proofAccepted: false,
            stage: 'reporting',
            reason: null,
        },
        cityId: profile.cityId,
        clerkId: profile.clerkId,
        target: structuredClone(worksite),
        attackPoint: {
            locationId: actor.locationId,
            position: { ...actor.position },
        },
        trialPoint: null,
        threatId: threat.id,
        threatArchetype: threat.archetype,
        adapter,
        claim: null,
        published: false,
        returnReady: false,
        ...(stoneFallback === undefined ? {} : { stoneFallback }),
        threatObservedAt: now,
    }
}

function reportedDangerLocation(
    fallback: WorkerStoneFallback | undefined,
    threat: GameCharacter,
    worksite: WorkerWorkTarget
): { dangerLocationId?: string } {
    return fallback !== undefined && threat.locationId !== worksite.locationId
        ? { dangerLocationId: threat.locationId }
        : {}
}

function requestWorksite(
    actor: GameCharacter,
    adapter: WorkerWorkAdapter,
    room: GameRoom,
    now: number,
    target?: WorkerWorkTarget
): WorkerWorkTarget {
    return (
        target ??
        adapter.findTarget(actor, room, now) ?? {
            kind: adapter.kind,
            sourceId: null,
            locationId: actor.locationId,
            position: { ...actor.position },
        }
    )
}

function minerStoneFallback(
    actor: GameCharacter,
    job: string,
    room: GameRoom,
    threat: GameCharacter,
    target?: WorkerWorkTarget
): WorkerStoneFallback | undefined {
    if (
        actor.id !== 'npc_miner_1' ||
        job !== 'miner' ||
        threat.archetype !== 'skeleton' ||
        target?.kind !== 'resource' ||
        target.sourceId === null
    ) {
        return undefined
    }
    const ore = room
        .adventureForWorkers()
        .resourceSnapshot(target.locationId, target.sourceId)[0]
    return ore?.kind === 'iron_ore' &&
        ore.source === 'stone' &&
        ore.phase === 'ready' &&
        ore.remaining > 0
        ? new WorkerStoneFallback()
        : undefined
}
