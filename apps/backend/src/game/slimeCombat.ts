import type { DamageKind, GameEventPayload } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { creditSlimeVictory, slimeBonuses } from './slimeProgression'

const recoveryDelayMs = 3_000
const recovery = new WeakMap<GameCharacter, { life: number; readyAt: number }>()
const sticky = new WeakMap<
    GameCharacter,
    { life: number; fraction: number; expiresAt: number }
>()

export function slimeResistance(
    target: GameCharacter,
    kind: DamageKind
): number {
    if (target.archetype !== 'slime') {
        return 0
    }
    if (kind === 'physical') {
        return 0.4
    }
    return kind === 'arcane' ? slimeBonuses(target).magicResistance : 0
}

export function recordSlimeCombatDamage(
    actor: GameCharacter,
    now: number
): void {
    if (actor.archetype === 'slime') {
        recovery.set(actor, {
            life: actor.deathSequence,
            readyAt: now + recoveryDelayMs,
        })
    }
}

export function slimeRecoveryRate(
    actor: GameCharacter,
    now: number,
    deltaMs: number
): number {
    const rate = slimeBonuses(actor).recoveryPerSecond
    if (rate === 0 || deltaMs <= 0) {
        return 0
    }
    const cooldown = recovery.get(actor)
    if (cooldown?.life !== actor.deathSequence) {
        return rate
    }
    const restingMs = Math.max(0, Math.min(deltaMs, now - cooldown.readyAt))
    return (rate * restingMs) / deltaMs
}

export function applySlimeStickyHit(
    actor: GameCharacter,
    target: GameCharacter,
    now: number
): void {
    const { slowFraction, slowMs } = slimeBonuses(actor)
    if (slowFraction <= 0 || !target.alive) {
        return
    }
    const current = activeSticky(target, now)
    if (current !== undefined && current.fraction > slowFraction) {
        return
    }
    sticky.set(target, {
        life: target.deathSequence,
        fraction: slowFraction,
        expiresAt: now + slowMs,
    })
}

export function slimeMovementMultiplier(
    target: GameCharacter,
    now: number
): number {
    return 1 - (activeSticky(target, now)?.fraction ?? 0)
}

function activeSticky(target: GameCharacter, now: number) {
    const effect = sticky.get(target)
    return effect?.life === target.deathSequence && effect.expiresAt > now
        ? effect
        : undefined
}

export function rewardSlimeVictory(
    actor: GameCharacter,
    target: GameCharacter,
    now: number
): GameEventPayload[] {
    return creditSlimeVictory(
        actor,
        `${target.id}:${String(target.deathSequence)}`,
        now
    )
}
