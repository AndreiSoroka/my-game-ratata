import type { GameEventPayload } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { PendingAttackHit } from './characterState'
import { arrowPhaseEvent } from './combatArchery'
import { movementInputLocked } from './combatMovement'

const projectileInterruptions = new WeakMap<GameCharacter, GameEventPayload[]>()

/** Moving before contact spends the committed swing and releases its movement lock. */
export function cancelBasicMeleeWindup(
    actor: GameCharacter,
    now: number
): void {
    const { pendingAttack: attack } = actor
    const action = actor.combat.action
    if (
        attack?.origin !== 'basic' ||
        attack.delivery !== 'melee_physical' ||
        attack.abilityId !== undefined ||
        attack.hitAt <= now ||
        action === undefined ||
        action.id !== attack.actionId ||
        actor.stunUntil > now ||
        movementInputLocked(actor)
    ) {
        return
    }
    actor.clearPendingAttackHit()
    delete actor.combat.action
    actor.attackZones = []
    actor.attackZoneUntil = 0
    if (actor.actionLockUntil === action.movementAt) {
        actor.actionLockUntil = now
    }
    if (actor.animationAction === 'attack') {
        actor.animationUntil = now
        actor.setAnimation('idle', now)
    }
}

export function sparkPhaseEvent(
    actor: GameCharacter,
    attack: PendingAttackHit,
    phase: 'completed' | 'interrupted'
): GameEventPayload {
    return {
        kind: 'attack',
        actorId: actor.id,
        abilityId: 'spark',
        attackOrigin: 'ability',
        delivery: 'magic',
        phase,
        ...(attack.actionId === undefined ? {} : { actionId: attack.actionId }),
    }
}

/** Cancelled projectile attacks keep their receipt and the map on which they began. */
export function recordProjectileInterruption(actor: GameCharacter): void {
    const attack = actor.pendingAttack
    if (attack === undefined) {
        return
    }
    const event =
        attack.sparkPath !== undefined
            ? sparkPhaseEvent(actor, attack, 'interrupted')
            : attack.arrow?.abilityId === 'shot'
              ? arrowPhaseEvent(actor, attack, 'interrupted')
              : undefined
    if (event === undefined) {
        return
    }
    const events = projectileInterruptions.get(actor) ?? []
    events.push({ ...event, locationId: actor.locationId })
    projectileInterruptions.set(actor, events)
}

export function takeProjectileInterruptions(
    characters: Iterable<GameCharacter>
): GameEventPayload[] {
    const events: GameEventPayload[] = []
    for (const actor of characters) {
        const interruptions = projectileInterruptions.get(actor)
        if (interruptions !== undefined) {
            events.push(...interruptions)
            projectileInterruptions.delete(actor)
        }
    }
    return events
}
