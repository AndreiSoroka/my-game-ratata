import {
    type AdventureClientMessage,
    FARM_INTERACTION_RANGE,
    HERB_ITEM_IDS,
    type ScenarioStep,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import {
    stopFieldWorkEnergyWait,
    waitForFieldWorkEnergy,
} from './fieldWorkRecovery'
import { isFieldStrikeHarvest } from './harvestRules'
import { countInventoryItem } from './inventory'
import { resourceReachable } from './resourcePlacement'
import type { GameRoom } from './room'
import { workingApproach } from './scenarioApproach'
import { scenarioEventReason, scenarioReason } from './scenarioFeedback'
import { gatherTarget } from './scenarioGatherTargets'
import { navigateScenario, type ScenarioOutcome } from './scenarioNavigation'
import { retryOutcome } from './scenarioRetries'
import type { ScenarioRuntime } from './scenarioState'
import {
    type ScenarioTarget,
    visibleScenarioPlot,
    visibleScenarioTargets,
} from './scenarioTargets'

export function scenarioFarmCommand(
    step: Pick<Extract<ScenarioStep, { kind: 'farm' }>, 'action' | 'plotId'>
): Extract<AdventureClientMessage, { type: 'farm_action' }> {
    return { type: 'farm_action', plotId: step.plotId, action: step.action }
}

export function scenarioGatherCommand(
    nodeId: string
): Extract<AdventureClientMessage, { type: 'gather' }> {
    return { type: 'gather', nodeId }
}

export function farmScenario(
    actor: GameCharacter,
    run: ScenarioRuntime,
    room: GameRoom,
    step: Extract<ScenarioStep, { kind: 'farm' }>,
    now: number
): ScenarioOutcome {
    const plot = visibleScenarioPlot(actor, room, step, now)
    if (plot === undefined) {
        return {
            state: 'blocked',
            reason: scenarioReason('scenario.plotNotVisible'),
        }
    }
    if (step.action === 'sow' && plot.phase === 'growing') {
        return {
            state: 'skipped',
            reason: scenarioReason('scenario.plotAlreadySown'),
        }
    }
    if (step.action === 'harvest' && plot.phase === 'growing') {
        return {
            state: 'waiting',
            reason: scenarioReason('scenario.cropsUnripe'),
        }
    }
    const move = navigateScenario(
        actor,
        run,
        room,
        plot.locationId,
        plot.position,
        FARM_INTERACTION_RANGE,
        now
    )
    if (move.state !== 'done') {
        return move
    }
    if (now < room.adventureForWorkers().workAvailableAt(actor)) {
        return { state: 'waiting' }
    }
    if (now - run.step.lastActionAt < 500) {
        return retryOutcome(run)
    }
    const before = structuredClone(actor.inventory)
    const result = room.requestAdventure(actor, scenarioFarmCommand(step), now)
    run.step.lastActionAt = now
    room.publishEvents(result.events)
    if (!result.accepted) {
        run.step.lastFailure = scenarioEventReason(
            'scenario.farmUnavailable',
            result.events,
            result.error
        )
        return retryOutcome(run)
    }
    run.ledger.acquired(before, actor.inventory)
    return { state: 'done' }
}

export function gatherScenario(
    actor: GameCharacter,
    run: ScenarioRuntime,
    room: GameRoom,
    step: Extract<ScenarioStep, { kind: 'gather' }>,
    now: number
): ScenarioOutcome {
    if (typeof step.amount === 'number' && run.step.progress >= step.amount) {
        return { state: 'done' }
    }
    const target = gatherTarget(actor, run, room, step, now)
    if (target === undefined || target === 'depleted') {
        stopFieldWorkEnergyWait(actor, 'scenario', now)
        return target === 'depleted'
            ? { state: 'done' }
            : {
                  state: 'blocked',
                  reason: scenarioReason('scenario.resourceNotVisible'),
              }
    }
    run.step.targetId = target.id
    run.step.targetLocationId = actor.locationId
    const navigation = room.navigationFor(actor)
    const reached =
        target.resource?.bounds === undefined
            ? Math.hypot(
                  actor.position.x - target.position.x,
                  actor.position.y - target.position.y
              ) <= 36
            : resourceReachable(actor, target.resource.bounds, navigation)
    if (!reached) {
        stopFieldWorkEnergyWait(actor, 'scenario', now)
        return workingApproach(actor, run, room, target, now)
    }
    actor.clearPath()
    actor.setMoveInput({ x: 0, y: 0 })
    if (
        now < room.adventureForWorkers().workAvailableAt(actor) ||
        actor.isActionLocked(now)
    ) {
        return { state: 'waiting' }
    }
    if (now - run.step.lastActionAt < 500) {
        return retryOutcome(run)
    }
    return performGather(actor, run, room, step, target, now)
}

function performGather(
    actor: GameCharacter,
    run: ScenarioRuntime,
    room: GameRoom,
    step: Extract<ScenarioStep, { kind: 'gather' }>,
    target: ScenarioTarget,
    now: number
): ScenarioOutcome {
    if (
        target.resource !== undefined &&
        isFieldStrikeHarvest(target.resource, 'harvest')
    ) {
        const wait = waitForGatherEnergy(actor, room, target.id, now)
        if (wait !== undefined) {
            return wait
        }
    }
    const before = structuredClone(actor.inventory)
    const count = gatheredQuantity(actor, step.resource)
    const command =
        target.farmId === undefined
            ? scenarioGatherCommand(target.id)
            : scenarioFarmCommand({ plotId: target.farmId, action: 'harvest' })
    const result = room.requestAdventure(actor, command, now)
    run.step.lastActionAt = now
    room.publishEvents(result.events)
    if (!result.accepted) {
        run.step.lastFailure = scenarioEventReason(
            'scenario.gatherUnavailable',
            result.events,
            result.error
        )
        return {
            state: 'blocked',
            reason: run.step.lastFailure,
        }
    }
    delete run.step.lastFailure
    run.ledger.acquired(before, actor.inventory)
    run.step.progress += Math.max(
        0,
        gatheredQuantity(actor, step.resource) - count
    )
    if (typeof step.amount === 'number' && run.step.progress >= step.amount) {
        return { state: 'done' }
    }
    if (
        step.amount === 'depleted' &&
        sourceFinished(actor, room, target, now)
    ) {
        return { state: 'done' }
    }
    return { state: 'progress' }
}

function waitForGatherEnergy(
    actor: GameCharacter,
    room: GameRoom,
    nodeId: string,
    now: number
): ScenarioOutcome | undefined {
    const service = room.adventureForWorkers()
    const check = service.inspectGather(
        actor,
        nodeId,
        'harvest',
        now,
        room.navigationFor(actor)
    )
    if (
        check.status !== 'energy' ||
        !service.workIsAllowed(actor, scenarioGatherCommand(nodeId))
    ) {
        stopFieldWorkEnergyWait(actor, 'scenario', now)
        return undefined
    }
    waitForFieldWorkEnergy(actor, 'scenario', now)
    const reason =
        check.reasonMessage !== undefined && check.reason !== undefined
            ? { text: check.reason, textMessage: check.reasonMessage }
            : scenarioReason('scenario.waitForEnergy', check.reason)
    return { state: 'waiting', reason }
}

function sourceFinished(
    actor: GameCharacter,
    room: GameRoom,
    target: ScenarioTarget,
    now: number
): boolean {
    const service = room.adventureForWorkers()
    if (target.farmId !== undefined) {
        return (
            service
                .farmSnapshot(actor.locationId, now)
                .find((plot) => plot.id === target.farmId)?.phase !== 'ripe'
        )
    }
    return (
        service.resourceSnapshot(actor.locationId, target.id)[0]?.remaining ===
        0
    )
}

export function pickupScenario(
    actor: GameCharacter,
    run: ScenarioRuntime,
    room: GameRoom,
    step: Extract<ScenarioStep, { kind: 'pickup' }>,
    now: number
): ScenarioOutcome {
    const target = visibleScenarioTargets(
        actor,
        room,
        'item',
        step.itemId,
        now
    )[0]
    if (target === undefined) {
        return {
            state: 'blocked',
            reason: scenarioReason('scenario.itemsNotVisible'),
        }
    }
    const move = navigateScenario(
        actor,
        run,
        room,
        actor.locationId,
        target.position,
        24,
        now
    )
    if (move.state !== 'done') {
        return move
    }
    const before = structuredClone(actor.inventory)
    const events = room.requestPickup(actor, target.id, now)
    room.publishEvents(events)
    if (!events.some((event) => event.kind === 'item_pickup')) {
        return {
            state: 'blocked',
            reason: scenarioReason('scenario.pickupFailed'),
        }
    }
    run.ledger.acquired(before, actor.inventory)
    return { state: 'done' }
}

function gatheredQuantity(
    actor: GameCharacter,
    resource: Extract<ScenarioStep, { kind: 'gather' }>['resource']
): number {
    return resource === 'herbs'
        ? Object.values(HERB_ITEM_IDS).reduce(
              (total, itemId) =>
                  total + countInventoryItem(actor.inventory, itemId),
              0
          )
        : countInventoryItem(actor.inventory, resource)
}
