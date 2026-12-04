import { type GameEventPayload, isItemBroken } from '@my-game-ratata/contracts'

import { knowsAbility } from './abilityState'
import { actorRefusesCombat } from './agentCapabilities'
import type { CompanionWorld } from './agentDecisions'
import type { GameCharacter } from './character'
import { effectiveAbility } from './effectiveParameters'
import { equipmentChangeFor } from './equipmentChange'
import { canPerformSkillAction } from './skillProgression'
interface NpcAbilityWorld extends CompanionWorld {
    publishEvents(events: GameEventPayload[]): void
}

const brokenWeaponStows = new WeakMap<
    GameCharacter,
    { instanceId: string; deathSequence: number; retryAt: number }
>()
const interruptedStowRecoveryMs = 1000

export function recoveringFromBrokenWeaponStow(
    actor: GameCharacter,
    now: number
): boolean {
    const attempt = brokenWeaponStows.get(actor)
    return (
        actor.deathSequence === attempt?.deathSequence &&
        now < attempt.retryAt &&
        actor.equipment.weapon?.instanceId === attempt.instanceId &&
        isItemBroken(actor.equipment.weapon) &&
        equipmentChangeFor(actor) === undefined
    )
}

/** A policy chooses an intention; the ordinary ability service owns all combat mutation. */
export function trySkeletonStrike(
    actor: GameCharacter,
    target: GameCharacter,
    world: NpcAbilityWorld,
    now: number
): boolean {
    if (
        world.requestAbility === undefined ||
        actorRefusesCombat(actor) ||
        actor.equipment.weapon === undefined ||
        !knowsAbility(actor, 'skeleton_strike') ||
        !canPerformSkillAction(actor, now)
    ) {
        return false
    }
    if (
        now < (actor.abilities.availableAt.skeleton_strike ?? 0) ||
        actor.energy < effectiveAbility(actor, 'skeleton_strike').energy
    ) {
        return false
    }
    const events = world.requestAbility(
        actor,
        {
            type: 'use_ability',
            abilityId: 'skeleton_strike',
            targetId: target.id,
        },
        now
    )
    if (
        !events.some(
            (event) => event.kind === 'attack' && event.actorId === actor.id
        )
    ) {
        return false
    }
    world.publishEvents(events)
    return true
}

export function requestNpcAttack(
    actor: GameCharacter,
    target: GameCharacter,
    world: NpcAbilityWorld,
    now: number,
    explicitTarget = actor.archetype === 'skeleton'
): void {
    if (
        actorRefusesCombat(actor) ||
        equipmentChangeFor(actor) !== undefined ||
        stowBrokenWeapon(actor, world, now)
    ) {
        return
    }
    if (trySkeletonStrike(actor, target, world, now)) {
        return
    }
    if (explicitTarget) {
        world.requestAttack(actor, now, target.id)
    } else {
        world.requestAttack(actor, now)
    }
}

/** A broken weapon must be stowed through the timed inventory command before melee. */
function stowBrokenWeapon(
    actor: GameCharacter,
    world: NpcAbilityWorld,
    now: number
): boolean {
    const weapon = actor.equipment.weapon
    if (
        actor.archetype !== 'skeleton' ||
        weapon === undefined ||
        !isItemBroken(weapon)
    ) {
        return false
    }
    if (recoveringFromBrokenWeaponStow(actor, now)) {
        return true
    }
    const stowed = world.requestInventoryAction?.(
        actor,
        { type: 'equipment_action', action: 'unequip', slot: 'weapon' },
        now
    )
    if (stowed?.accepted === true) {
        const change = equipmentChangeFor(actor)
        if (change !== undefined) {
            brokenWeaponStows.set(actor, {
                instanceId: weapon.instanceId,
                deathSequence: actor.deathSequence,
                retryAt: change.completesAt + interruptedStowRecoveryMs,
            })
        }
        world.publishEvents(stowed.events)
    }
    return true
}
