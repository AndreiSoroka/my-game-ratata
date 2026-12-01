import {
    type AutoActionWaiting,
    type CharacterAutoAction,
    type CharacterControlCommand,
    type CharacterControlSnapshot,
    type ClientMessage,
    isAttackAbility,
    isMotherPrayer,
} from '@my-game-ratata/contracts'

import type { AbilityContext } from './abilityContext'
import {
    executeAutoAction,
    keepsMovingShotRoute,
    singleAbilityCanResolve,
} from './autoActionExecution'
import { sameCombatAction } from './autoActionIdentity'
import { rejectedAutoActionNotice } from './autoActionNotices'
import {
    autoActionStatus,
    autoTargetId,
    type CombatAction,
    isRepeatedAttack,
    keepsRepeatedMeleeOnRejection,
} from './autoActionRules'
import { autoWorldTarget } from './autoActionWorldTargets'
import type { GameCharacter } from './character'
import type { ControlWorld } from './characterControl'
import { findAttackApproachPath } from './characterSpacing'
import { availableToStartAttack } from './combat'
import { manualMovementPreemptsAttack } from './combatMovement'
import { findActorPath } from './doorNavigation'
import {
    advanceForestAction,
    clearForestAction,
    samePendingPlant,
    setForestAction,
    snapshotForestAction,
} from './forestAutoAction'

interface AutomaticActionState {
    action: CombatAction
    waiting: AutoActionWaiting
    lastPlanAt: number
    sequenceAtStart: number
}
const actions = new WeakMap<GameCharacter, AutomaticActionState>()

export function waitsToReplaceQueuedAttack(
    actor: GameCharacter,
    message: ClientMessage
): boolean {
    const queued = actions.get(actor)?.action
    return (
        message.type === 'use_ability' &&
        message.abilityId === 'shot' &&
        queued?.kind === 'attack' &&
        queued.once === true
    )
}

export function snapshotAutoAction(
    actor: GameCharacter
): CharacterControlSnapshot | undefined {
    const state = actions.get(actor)
    const forest = snapshotForestAction(actor)
    if (forest !== undefined) {
        return forest
    }
    return state === undefined
        ? undefined
        : {
              mode: 'action',
              targetId: autoTargetId(state.action) ?? null,
              action: structuredClone(state.action),
              waiting: state.waiting,
          }
}
export function clearAutoAction(actor: GameCharacter): boolean {
    const forest = clearForestAction(actor)
    return actions.delete(actor) || forest
}
export function setAutoPrayerFocus(
    actor: GameCharacter,
    command: Extract<CharacterControlCommand, { type: 'set_prayer_focus' }>
): void {
    const action = actions.get(actor)?.action
    if (action === undefined || !('targeting' in action)) {
        return
    }
    action.targeting =
        command.target !== undefined
            ? isMotherPrayer(action.abilityId)
                ? { mode: 'triage', preferredGrave: command.target }
                : { mode: 'triage' }
            : command.targetId === null
              ? { mode: 'triage' }
              : { mode: 'triage', preferredTargetId: command.targetId }
}
function replaceCombatAction(
    actor: GameCharacter,
    action: CombatAction,
    world: ControlWorld,
    now: number,
    cancel: () => void
): boolean {
    const current = actions.get(actor)?.action
    if (current !== undefined && sameCombatAction(current, action)) {
        return true
    }
    const context =
        world.publishEvents === undefined
            ? undefined
            : world.abilityContextFor?.(actor, now)
    if (context === undefined) {
        cancel()
        return false
    }
    const status = autoActionStatus(actor, action, context)
    if (status === 'stop') {
        if (!keepsRepeatedMeleeOnRejection(actor, current, action, context)) {
            cancel()
        }
        return false
    }
    if (!keepsMovingShotRoute(actor, action, status)) {
        cancel()
    }
    if (singleAbilityCanResolve(action, status)) {
        executeAutoAction(actor, action, world, context, status)
        return true
    }
    startAutoAction(actor, action)
    return true
}

function startAutoAction(actor: GameCharacter, action: CombatAction): void {
    const next = structuredClone(action)
    if (next.kind === 'prayer') {
        next.abilityId ??= 'pray'
    }
    actions.set(actor, {
        action: next,
        waiting: null,
        lastPlanAt: -Infinity,
        sequenceAtStart: actor.combat.sequence,
    })
    actor.clearPath()
    actor.setMoveInput({ x: 0, y: 0 })
}

export function advanceAutoAction(
    actor: GameCharacter,
    world: ControlWorld,
    now: number
): boolean | undefined {
    const forest = advanceForestAction(actor, world, now)
    if (forest !== undefined) {
        return forest
    }
    const state = actions.get(actor)
    if (state === undefined) {
        return undefined
    }
    const context = world.abilityContextFor?.(actor, now)
    const { action } = state
    if (context === undefined) {
        return stopInvalidAutoAction(actor, state, world)
    }
    const status = autoActionStatus(actor, action, context)
    if (status === 'stop') {
        return stopInvalidAutoAction(actor, state, world)
    }
    state.waiting = status === 'ready' ? null : status
    if (status === 'range') {
        return approach(actor, state, world, context, now)
    }
    actor.clearPath()
    actor.setMoveInput({ x: 0, y: 0 })
    if (status === 'ready' || singleAbilityCanResolve(action, status)) {
        if (!executeAutoAction(actor, action, world, context, status)) {
            actions.delete(actor)
        }
    }
    return true
}
function stopInvalidAutoAction(
    actor: GameCharacter,
    state: AutomaticActionState,
    world: ControlWorld
): false {
    const { action } = state
    const notify =
        actor.combat.sequence === state.sequenceAtStart &&
        action.kind === 'ability' &&
        isAttackAbility(action.abilityId)
    return stopAutoAction(actor, action, world, notify)
}

function stopAutoAction(
    actor: GameCharacter,
    action: CombatAction,
    world: ControlWorld,
    notify: boolean
): false {
    actions.delete(actor)
    actor.clearPath()
    actor.setMoveInput({ x: 0, y: 0 })
    if (notify) {
        world.publishEvents?.([rejectedAutoActionNotice(actor.id, action)])
    }
    return false
}

function approach(
    actor: GameCharacter,
    state: AutomaticActionState,
    world: ControlWorld,
    context: AbilityContext,
    now: number
): boolean {
    const reference = autoWorldTarget(state.action)
    const target =
        reference === undefined
            ? world.getCharacter(autoTargetId(state.action) ?? '')
            : context.graves?.get(reference.id)
    if (target === undefined || now - state.lastPlanAt < 300) {
        return true
    }
    state.lastPlanAt = now
    const path =
        reference === undefined && state.action.kind === 'attack'
            ? findAttackApproachPath(actor, target, context.navigation)
            : findActorPath(context.navigation, actor, target.position)
    actor.setPath(path)
    return (
        path.length > 0 || stopUnreachableAutoAction(actor, state.action, world)
    )
}

function stopUnreachableAutoAction(
    actor: GameCharacter,
    action: CombatAction,
    world: ControlWorld
): boolean {
    if (action.kind === 'attack') {
        return stopAutoAction(actor, action, world, isRepeatedAttack(action))
    }
    if (action.kind === 'ability' && isAttackAbility(action.abilityId)) {
        return stopAutoAction(actor, action, world, true)
    }
    return true
}

export function replaceAutoAction(
    actor: GameCharacter,
    action: CharacterAutoAction | null,
    world: ControlWorld,
    now: number,
    cancel: () => void
): boolean {
    if (samePendingPlant(actor, action, world)) {
        return true
    }
    if (
        action === null ||
        action.kind === 'gather' ||
        action.kind === 'plant_tree'
    ) {
        cancel()
        return action === null || setForestAction(actor, action, world, now)
    }
    return (
        (action.kind !== 'attack' || !manualMovementPreemptsAttack(actor)) &&
        replaceCombatAction(actor, action, world, now, cancel)
    )
}

export function runWeakAutoAttack(
    actor: GameCharacter,
    world: ControlWorld,
    now: number
): boolean {
    const state = actions.get(actor)
    if (
        state?.waiting !== 'resources' ||
        !isRepeatedAttack(state.action) ||
        actor.config.basicAttackKind !== 'melee' ||
        manualMovementPreemptsAttack(actor) ||
        !availableToStartAttack(actor, now)
    ) {
        return false
    }
    const context = world.abilityContextFor?.(actor, now)
    if (
        context === undefined ||
        autoActionStatus(actor, state.action, context) !== 'resources'
    ) {
        return false
    }
    const sequence = actor.combat.sequence
    world.requestAttack(actor, now, state.action.targetId, state.action.target)
    if (actor.combat.sequence === sequence) {
        return false
    }
    state.waiting = 'action'
    return true
}
