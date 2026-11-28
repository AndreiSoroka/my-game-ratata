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
    const pinnedDeposit =
        step.resource === 'stone' &&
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
    } else if (visibleDepletedStone(actor, room, targetId)) {
        return 'depleted'
    }
    return undefined
}

function visibleDepletedStone(
    actor: GameCharacter,
    room: GameRoom,
    nodeId: string
): boolean {
    const stone = room
        .adventureForWorkers()
        .resourceSnapshot(actor.locationId, nodeId)[0]
    if (
        stone?.id !== nodeId ||
        stone.locationId !== actor.locationId ||
        stone.source !== 'stone' ||
        stone.phase !== 'depleted' ||
        stone.remaining !== 0 ||
        stone.bounds === undefined ||
        !resourceEdgeVisible(actor, stone, room)
    ) {
        return false
    }
    const navigation = room.navigationFor(actor)
    return (
        resourceReachable(actor, stone.bounds, navigation) ||
        resourceApproach(actor, stone.bounds, navigation, 240) !== undefined
    )
}
