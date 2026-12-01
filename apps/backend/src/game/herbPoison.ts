import {
    type CharacterSnapshot,
    type GameEventPayload,
    HERB_ITEM_IDS,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import {
    applyEnvironmentalPoisonDamage,
    canSufferPoison,
} from './environmentalPoisonDamage'
import { herbRank, knowsHerbalism } from './herbalism'
import { countInventoryItem } from './inventory'

const acuteHerbPoisonMs = 10_000
const contactDamage = 3
const acuteDamagePerSecond = 1
const burdenDamagePerHerbPerSecond = 0.25

interface AcutePoison {
    expiresAt: number
    appliedThrough: number
    deathSequence: number
}

const acutePoison = new WeakMap<GameCharacter, AcutePoison>()

export function herbContact(
    actor: GameCharacter,
    now: number,
    rank: number
): GameEventPayload[] {
    if (rank >= 1) {
        return []
    }
    const events = applyEnvironmentalPoisonDamage(
        actor,
        contactDamage,
        now,
        'hit'
    )
    if (!actor.alive) {
        acutePoison.delete(actor)
    }
    if (actor.alive && !knowsHerbalism(actor)) {
        const previous = currentDose(actor)
        acutePoison.set(actor, {
            expiresAt: now + acuteHerbPoisonMs,
            appliedThrough:
                previous !== undefined && previous.expiresAt >= now
                    ? previous.appliedThrough
                    : now,
            deathSequence: actor.deathSequence,
        })
    }
    return events
}

export function advanceHerbPoison(
    actor: GameCharacter,
    now: number,
    deltaMs: number
): GameEventPayload[] {
    if (!canSufferPoison(actor)) {
        return []
    }
    const dose = currentDose(actor)
    let acuteMs = 0
    if (dose !== undefined) {
        const through = Math.min(dose.expiresAt, now)
        acuteMs = Math.max(0, through - dose.appliedThrough)
        dose.appliedThrough = Math.max(dose.appliedThrough, through)
        if (now >= dose.expiresAt) {
            acutePoison.delete(actor)
        }
    }
    const amount =
        (acuteMs * acuteDamagePerSecond +
            deltaMs *
                burdenDamagePerHerbPerSecond *
                carriedPoisonousHerbs(actor)) /
        1000
    const events = applyEnvironmentalPoisonDamage(
        actor,
        amount,
        now,
        'periodic'
    )
    if (!actor.alive) {
        acutePoison.delete(actor)
    }
    return events
}

export function snapshotHerbPoison(
    actor: GameCharacter,
    now: number
): CharacterSnapshot['herbPoison'] {
    if (!canSufferPoison(actor)) {
        return undefined
    }
    const expiresAt = currentDose(actor)?.expiresAt ?? 0
    const burden = carriedPoisonousHerbs(actor) > 0
    return expiresAt > now || burden
        ? {
              ...(expiresAt > now ? { expiresAt } : {}),
              ...(burden ? { burden: true } : {}),
          }
        : undefined
}

function currentDose(actor: GameCharacter): AcutePoison | undefined {
    const dose = acutePoison.get(actor)
    return dose?.deathSequence === actor.deathSequence ? dose : undefined
}

function carriedPoisonousHerbs(actor: GameCharacter): number {
    return herbRank(actor, 'poisonous') >= 2
        ? 0
        : countInventoryItem(actor.inventory, HERB_ITEM_IDS.poisonous)
}
