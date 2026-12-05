import {
    CHEST_INTERACTION_RANGE,
    chestInteractionDistance,
    containerAcceptsItem,
    type ScenarioStep,
    type WorldChestSnapshot,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { chestHasLineOfSight } from './chestInteraction'
import { type InventoryItemInstance, itemQuantity } from './inventory'
import { availableInventoryQuantity } from './rewardReservations'
import type { GameRoom } from './room'
import { workingApproach } from './scenarioApproach'
import { scenarioReason } from './scenarioFeedback'
import type { ScenarioOutcome } from './scenarioNavigation'
import { retryOutcome, retryScenarioAction } from './scenarioRetries'
import type { ScenarioRuntime } from './scenarioState'
import { visibleScenarioTargets } from './scenarioTargets'

export function depositScenario(
    actor: GameCharacter,
    run: ScenarioRuntime,
    room: GameRoom,
    step: Extract<ScenarioStep, { kind: 'deposit' }>,
    now: number
): ScenarioOutcome {
    const item = actor.inventory.find(
        (candidate) => scenarioDepositQuantity(actor, run, step, candidate) > 0
    )
    if (item === undefined) {
        return { state: 'done' }
    }
    if (!chestLocationMatches(actor, step)) {
        return {
            state: 'blocked',
            reason: scenarioReason('scenario.chestOtherLocation'),
        }
    }
    const targets = visibleScenarioTargets(actor, room, 'chest', undefined, now)
    const target =
        step.chestId === undefined
            ? (targets.find(
                  ({ chest }) =>
                      chest !== undefined &&
                      containerAcceptsItem(chest.kind, item.itemId)
              ) ?? targets[0])
            : targets.find((candidate) => candidate.id === step.chestId)
    const chest = target?.chest
    if (target === undefined || chest === undefined) {
        return {
            state: 'blocked',
            reason: scenarioReason('scenario.chestNotVisible'),
        }
    }
    if (!chestReached(actor, room, chest)) {
        return workingApproach(actor, run, room, target, now)
    }
    if (now - run.step.lastActionAt < 500) {
        return retryOutcome(run)
    }
    run.step.lastActionAt = now
    const opened = room.chestActions.handleResult(
        actor,
        { type: 'open_chest', chestId: chest.id },
        now
    )
    room.publishEvents(opened.events)
    if (!opened.accepted) {
        return retryScenarioAction(run, 'scenario.chestCannotOpen', opened)
    }
    const quantity = scenarioDepositQuantity(actor, run, step, item)
    const result = room.chestActions.handleResult(
        actor,
        {
            type: 'put_chest_item',
            chestId: chest.id,
            itemInstanceId: item.instanceId,
            quantity,
        },
        now
    )
    room.publishEvents(result.events)
    run.ledger.reconcile(actor.inventory)
    if (!result.accepted) {
        return retryScenarioAction(run, 'scenario.depositFailed', result)
    }
    delete run.step.lastFailure
    return { state: 'progress' }
}

export function scenarioDepositQuantity(
    actor: GameCharacter,
    run: ScenarioRuntime,
    step: Extract<ScenarioStep, { kind: 'deposit' }>,
    item: InventoryItemInstance
): number {
    if (step.itemIds.length > 0 && !step.itemIds.includes(item.itemId)) {
        return 0
    }
    return step.mode === 'all'
        ? itemQuantity(item)
        : Math.min(
              run.ledger.quantity(item),
              availableInventoryQuantity(actor.inventory, item.instanceId)
          )
}

function chestLocationMatches(
    actor: GameCharacter,
    step: Extract<ScenarioStep, { kind: 'deposit' }>
): boolean {
    return step.locationId === undefined || step.locationId === actor.locationId
}

function chestReached(
    actor: GameCharacter,
    room: GameRoom,
    chest: WorldChestSnapshot
): boolean {
    return (
        chestInteractionDistance(
            actor.position,
            chest.position,
            chest.bounds
        ) <= CHEST_INTERACTION_RANGE &&
        chestHasLineOfSight(
            actor.position,
            chest.position,
            room.navigationFor(actor),
            CHEST_INTERACTION_RANGE + 1,
            chest.bounds
        )
    )
}
