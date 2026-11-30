import type { GameEventPayload } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { PendingAttackHit } from './characterState'
import { movementInputLocked } from './combatMovement'

const interruptedCasts = new WeakMap<GameCharacter, GameEventPayload[]>()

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

/** Cancelled casts keep their receipt and the map on which they began. */
export function recordSparkInterruption(actor: GameCharacter): void {
    const attack = actor.pendingAttack
    if (attack?.sparkPath === undefined) {
        return
    }
    const events = interruptedCasts.get(actor) ?? []
    events.push({
        ...sparkPhaseEvent(actor, attack, 'interrupted'),
        locationId: actor.locationId,
    })
    interruptedCasts.set(actor, events)
}

export function takeSparkInterruptions(
    characters: Iterable<GameCharacter>
): GameEventPayload[] {
    const events: GameEventPayload[] = []
    for (const actor of characters) {
        const interruptions = interruptedCasts.get(actor)
        if (interruptions !== undefined) {
            events.push(...interruptions)
            interruptedCasts.delete(actor)
        }
    }
    return events
}
