import {
    ARTISAN_STARS,
    HERB_ITEM_IDS,
    HERB_KINDS,
    type HerbKind,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { hasStar } from './constellationActivity'
import {
    HERBALIST_STAR,
    herbPracticeThresholds,
    herbStarBranches,
} from './constellationHerbalism'
import { compactHerbInventory, countInventoryItem } from './inventory'
import { canReceiveMastery } from './skillProgression'

export function knowsHerbalism(actor: GameCharacter): boolean {
    return hasStar(actor, HERBALIST_STAR)
}

export function canLearnHerbalism(actor: GameCharacter): boolean {
    return (
        !knowsHerbalism(actor) &&
        canReceiveMastery(actor, undefined) &&
        HERB_KINDS.every(
            (kind) =>
                actor.progression.gatheredHerbs.has(kind) &&
                countInventoryItem(actor.inventory, HERB_ITEM_IDS[kind]) > 0
        )
    )
}

export function learnHerbalism(actor: GameCharacter): boolean {
    if (!canLearnHerbalism(actor)) {
        return false
    }
    grantHerbalism(actor)
    return true
}

export function grantHerbalism(actor: GameCharacter): void {
    const { opened } = actor.progression.constellations
    opened.add(ARTISAN_STARS.root)
    opened.add(HERBALIST_STAR)
    compactHerbInventory(actor.inventory)
}

export function recordHerbHarvest(actor: GameCharacter, kind: HerbKind): void {
    const { gatheredHerbs, herbPractice, constellations } = actor.progression
    gatheredHerbs.add(kind)
    const stars = herbStarBranches[kind]
    if (stars.length === 0 || !knowsHerbalism(actor)) {
        return
    }
    const count = (herbPractice[kind] ?? 0) + 1
    herbPractice[kind] = count
    for (const [index, star] of stars.entries()) {
        const threshold = herbPracticeThresholds[index]
        if (threshold !== undefined && count >= threshold) {
            constellations.opened.add(star)
        }
    }
}

export function hasHerbPracticeForStar(
    actor: GameCharacter,
    star: string
): boolean {
    for (const kind of HERB_KINDS) {
        const index = herbStarBranches[kind].findIndex((id) => id === star)
        const threshold = herbPracticeThresholds[index]
        if (threshold !== undefined) {
            return (actor.progression.herbPractice[kind] ?? 0) >= threshold
        }
    }
    return true
}

export function herbRank(actor: GameCharacter, kind: HerbKind): number {
    return herbStarBranches[kind].filter((star) => hasStar(actor, star)).length
}

export function maximumHerbYield(kind: HerbKind, rank: number): number {
    switch (kind) {
        case 'poisonous':
            return rank >= 4 ? 3 : rank >= 3 ? 2 : 1
        case 'healing':
            return rank >= 2 ? 3 : rank >= 1 ? 2 : 1
        case 'common':
            return Math.max(1, Math.min(rank, 3) * 5)
        case 'magical':
            return 1
    }
}

export function herbHarvestYield(
    kind: HerbKind,
    rank: number,
    random: () => number
): number {
    if (kind === 'healing' && rank >= 1) {
        const roll = random()
        return rank >= 2 && roll < 0.4 ? 3 : roll < 0.8 ? 2 : 1
    }
    if (kind === 'poisonous' && rank >= 4) {
        return random() < 0.4 ? 3 : 2
    }
    return maximumHerbYield(kind, rank)
}
