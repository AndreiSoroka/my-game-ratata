import {
    type AbilityClientMessage,
    isAttackAbility,
} from '@my-game-ratata/contracts'

import { handleAbilityCommand } from './abilityCommands'
import type { AbilityContext } from './abilityContext'
import { rejectedAutoActionNotice } from './autoActionNotices'
import type { AutoActionStatus, CombatAction } from './autoActionRules'
import { offensiveAbilityMustWait } from './autoActionTargets'
import type { GameCharacter } from './character'
import { hasCharacterRoute } from './characterRoute'
import type { ControlWorld } from './controlWorld'
import { effectiveAbility } from './effectiveParameters'
import { activeMagicChannel } from './magicState'

export function pendingAutoAction(
    actor: GameCharacter,
    action: CombatAction,
    now: number
): boolean {
    return (
        actor.abilities.casting !== null ||
        activeMagicChannel(actor, now) !== undefined ||
        actor.isActionLocked(now) ||
        actor.pendingAttack?.sparkPath !== undefined ||
        (action.kind === 'attack' && actor.pendingAttack !== undefined) ||
        (action.kind === 'ability' &&
            isAttackAbility(action.abilityId) &&
            offensiveAbilityMustWait(actor, action.abilityId, now))
    )
}

export function keepsMovingShotRoute(
    actor: GameCharacter,
    action: CombatAction,
    status: AutoActionStatus
): boolean {
    return (
        status === 'ready' &&
        action.kind === 'ability' &&
        action.once === true &&
        action.abilityId === 'shot' &&
        hasCharacterRoute(actor) &&
        effectiveAbility(actor, 'shot').movementMs === 0
    )
}

export function singleAbilityCanResolve(
    action: CombatAction,
    status: AutoActionStatus
): status is 'ready' | 'resources' {
    return (
        action.kind === 'ability' &&
        action.once === true &&
        (status === 'ready' || status === 'resources')
    )
}

/** Returns whether the automatic action should remain scheduled after this execution. */
export function executeAutoAction(
    actor: GameCharacter,
    action: CombatAction,
    world: ControlWorld,
    context: AbilityContext,
    status: 'ready' | 'resources'
): boolean {
    if (status === 'resources') {
        publishSingleAbilityResourceNotice(actor, action, world)
        return false
    }
    if (action.kind === 'attack') {
        const sequence = actor.combat.sequence
        world.requestAttack(actor, context.now, action.targetId, action.target)
        return action.once !== true || actor.combat.sequence === sequence
    }
    const events = handleAbilityCommand(
        actor,
        autoAbilityCommand(action),
        context,
        {
            automatic: true,
        }
    ).filter((event) => event.kind !== 'notice')
    if (events.length > 0) {
        world.publishEvents?.(events)
        return action.kind !== 'ability' || action.once !== true
    }
    if (action.kind === 'ability' && isAttackAbility(action.abilityId)) {
        world.publishEvents?.([rejectedAutoActionNotice(actor.id, action)])
    }
    return 'targeting' in action
}

function publishSingleAbilityResourceNotice(
    actor: GameCharacter,
    action: CombatAction,
    world: ControlWorld
): void {
    if (action.kind === 'ability') {
        const key =
            actor.mana < effectiveAbility(actor, action.abilityId).mana
                ? 'combat.lowSpellMana'
                : 'combat.lowAbilityEnergy'
        world.publishEvents?.([rejectedAutoActionNotice(actor.id, action, key)])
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
