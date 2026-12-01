import {
    type AbilityClientMessage,
    type AutoActionWaiting,
    type CharacterAutoAction,
    type CharacterControlCommand,
    type CharacterControlSnapshot,
    type ClientMessage,
    isMotherPrayer,
} from '@my-game-ratata/contracts'

import { handleAbilityCommand } from './abilityCommands'
import type { AbilityContext } from './abilityContext'
import { sameCombatAction } from './autoActionIdentity'
import {
    autoActionStatus,
    autoTargetId,
    canRunAutoAction,
    type CombatAction,
    isRepeatedAttack,
} from './autoActionRules'
import { autoWorldTarget } from './autoActionWorldTargets'
import type { GameCharacter } from './character'
import type { ControlWorld } from './characterControl'
import { findAttackApproachPath } from './characterSpacing'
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
    const retargeting = isRepeatedAttack(current) && isRepeatedAttack(action)
    if (!retargeting) {
        cancel()
    }
    const context =
        world.publishEvents === undefined
            ? undefined
            : world.abilityContextFor?.(actor, now)
    const accepted = canRunAutoAction(actor, action, context)
    if (
        retargeting &&
        (accepted || !canRunAutoAction(actor, current, context))
    ) {
        cancel()
    }
    if (!accepted) {
        return false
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
    const status =
        context === undefined
            ? 'stop'
            : autoActionStatus(actor, state.action, context)
    if (status === 'stop' || context === undefined) {
        actions.delete(actor)
        actor.clearPath()
        actor.setMoveInput({ x: 0, y: 0 })
        return false
    }
    state.waiting = status === 'ready' ? null : status
    if (status === 'range') {
        return approach(actor, state, world, context, now)
    }
    actor.clearPath()
    actor.setMoveInput({ x: 0, y: 0 })
    if (status !== 'ready') {
        return true
    }
    execute(actor, state.action, world, context, now)
    return true
}
function execute(
    actor: GameCharacter,
    action: CombatAction,
    world: ControlWorld,
    context: AbilityContext,
    now: number
): void {
    if (action.kind === 'attack') {
        const sequence = actor.combat.sequence
        world.requestAttack(actor, now, action.targetId, action.target)
        if (action.once === true && actor.combat.sequence !== sequence) {
            actions.delete(actor)
        }
        return
    }
    const command = autoAbilityCommand(action)
    const events = handleAbilityCommand(actor, command, context, {
        automatic: true,
    }).filter((event) => event.kind !== 'notice')
    if (events.length > 0) {
        world.publishEvents?.(events)
    } else if (!('targeting' in action)) {
        actions.delete(actor)
    }
}
function autoAbilityCommand(
    action: Exclude<CombatAction, { kind: 'attack' }>
): AbilityClientMessage {
    if ('targeting' in action) {
        return {
            type: 'use_ability',
            abilityId: action.abilityId,
            targeting: action.targeting,
        }
    }
    if (action.kind === 'prayer') {
        return {
            type: 'use_ability',
            abilityId: action.abilityId ?? 'pray',
            intent: action.intent,
        }
    }
    const { abilityId, target, targetId } = action
    return {
        type: 'use_ability',
        abilityId,
        ...(target === undefined ? {} : { target }),
        ...(targetId === undefined ? {} : { targetId }),
    }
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
    if (
        path.length === 0 &&
        state.action.kind === 'attack' &&
        state.action.once === true
    ) {
        actions.delete(actor)
        return false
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
