import type { ScenarioStep } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { resourceApproach, resourceReachable } from './resourcePlacement'
import type { GameRoom } from './room'
import type { ScenarioRuntime } from './scenarioState'
import {
    resourceEdgeVisible,
    type ScenarioTarget,
    visibleScenarioTargets,
} from './scenarioTargets'

export function gatherTarget(
    actor: GameCharacter,
    run: ScenarioRuntime,
    room: GameRoom,
    step: Extract<ScenarioStep, { kind: 'gather' }>,
    now: number
): ScenarioTarget | 'depleted' | undefined {
    const { targetId, targetLocationId } = run.step
    const material = step.resource
    const pinnedDeposit =
        (material === 'stone' || material === 'iron_ore') &&
        step.amount === 'depleted' &&
        targetId !== undefined
    if (pinnedDeposit && targetLocationId !== actor.locationId) {
        return undefined
    }
    const kind = step.resource === 'wood' ? 'tree' : step.resource
    const target = visibleScenarioTargets(
        actor,
        room,
        kind,
        undefined,
        now,
        targetId
    )[0]
    if (target !== undefined) {
        return target
    }
    if (!pinnedDeposit) {
        delete run.step.targetId
    } else if (visibleDepletedDeposit(actor, room, targetId, material)) {
        return 'depleted'
    }
    return undefined
}

function visibleDepletedDeposit(
    actor: GameCharacter,
    room: GameRoom,
    nodeId: string,
    material: 'stone' | 'iron_ore'
): boolean {
    const deposit = room
        .adventureForWorkers()
        .resourceSnapshot(actor.locationId, nodeId)[0]
    if (
        deposit?.id !== nodeId ||
        deposit.locationId !== actor.locationId ||
        deposit.source !== 'stone' ||
        deposit.kind !== material ||
        deposit.phase !== 'depleted' ||
        deposit.remaining !== 0 ||
        deposit.bounds === undefined ||
        !resourceEdgeVisible(actor, deposit, room)
    ) {
        return false
    }
    const navigation = room.navigationFor(actor)
    return (
        resourceReachable(actor, deposit.bounds, navigation) ||
        resourceApproach(actor, deposit.bounds, navigation, 240) !== undefined
    )
}
