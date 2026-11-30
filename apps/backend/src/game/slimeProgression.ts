import {
    type HerbKind,
    MASTERY_REWARDS,
    MASTERY_XP_SCALE,
    type SlimeStarProgress,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import {
    finalSlimeHerbThreshold,
    slimeCombatStars,
    slimeHerbStars,
    slimeRoot,
    slimeStars,
} from './constellationSlime'
import { awardMasteryExperience, canReceiveMastery } from './skillProgression'

const baseBonuses = {
    damageMultiplier: 1,
    recoveryPerSecond: 0,
    slowFraction: 0,
    slowMs: 0,
    poisonDamage: 0,
    magicResistance: 0,
    maxHpMultiplier: 1,
}

export function slimeBonuses(
    actor: GameCharacter
): Readonly<typeof baseBonuses> {
    if (actor.archetype !== 'slime') {
        return baseBonuses
    }
    const bonuses = { ...baseBonuses }
    const { opened, dormant } = actor.progression.constellations
    for (const { id, bonuses: effect } of slimeStars) {
        if (opened.has(id) && !dormant.has(id)) {
            Object.assign(bonuses, effect)
        }
    }
    return bonuses
}

export function initializeSlimeStars(
    actor: GameCharacter,
    dangerLevel = 0
): void {
    if (actor.archetype !== 'slime') {
        return
    }
    const progress = (actor.progression.slime ??= {
        starterStars: 0,
        herbMeals: {},
    })
    progress.starterStars = Math.max(
        progress.starterStars,
        Math.min(4, Math.trunc(dangerLevel))
    )
    actor.progression.constellations.opened.add(slimeRoot)
    syncSlimeCombatStars(actor)
}

export function syncSlimeCombatStars(actor: GameCharacter): void {
    if (actor.archetype !== 'slime') {
        return
    }
    const { opened } = actor.progression.constellations
    const starterStars = actor.progression.slime?.starterStars ?? 0
    const level = actor.progression.masteries.slime.level
    for (const [index, star] of slimeCombatStars.entries()) {
        if (index >= starterStars && level < star.minimumLevel) {
            break
        }
        opened.add(star.id)
    }
}

export function isSlimeStarterStar(
    actor: GameCharacter,
    nodeId: string
): boolean {
    const starterStars = actor.progression.slime?.starterStars ?? 0
    return slimeCombatStars
        .slice(0, starterStars)
        .some(({ id }) => id === nodeId)
}

export function slimeStarProgress(
    actor: GameCharacter,
    nodeId: string
): SlimeStarProgress | undefined {
    if (actor.archetype !== 'slime') {
        return undefined
    }
    const herbStar = slimeHerbStars.find(({ id }) => id === nodeId)
    if (herbStar !== undefined) {
        return {
            kind: 'herb',
            herb: herbStar.herb,
            current: actor.progression.slime?.herbMeals[herbStar.herb] ?? 0,
            required: herbStar.required,
        }
    }
    const combatStar = slimeCombatStars.find(({ id }) => id === nodeId)
    return combatStar === undefined
        ? undefined
        : {
              kind: 'mastery',
              current: actor.progression.masteries.slime.level,
              required: combatStar.minimumLevel,
          }
}

export function slimeHerbNeeds(actor: GameCharacter, kind: HerbKind): boolean {
    return (
        actor.archetype === 'slime' &&
        kind !== 'common' &&
        (actor.progression.slime?.herbMeals[kind] ?? 0) <
            finalSlimeHerbThreshold
    )
}

export function creditSlimeHit(
    actor: GameCharacter,
    receiptId: string,
    now: number
) {
    return credit(
        actor,
        MASTERY_REWARDS.slimeHit,
        `slime:hit:${receiptId}`,
        now
    )
}

export function creditSlimeVictory(
    actor: GameCharacter,
    receiptId: string,
    now: number
) {
    return credit(
        actor,
        MASTERY_REWARDS.slimeVictory,
        `slime:victory:${receiptId}`,
        now
    )
}

export function creditSlimeCorpse(
    actor: GameCharacter,
    inheritedExperience: bigint,
    receiptId: string,
    now: number
) {
    return credit(
        actor,
        MASTERY_REWARDS.slimeCorpse,
        `slime:corpse:${receiptId}`,
        now,
        inheritedExperience
    )
}

export function creditSlimeHerb(
    actor: GameCharacter,
    kind: HerbKind,
    receiptId: string,
    now: number
) {
    const receipt = `slime:herb:${receiptId}`
    const practice = actor.progression.slime
    if (
        actor.archetype !== 'slime' ||
        practice === undefined ||
        !canReceiveMastery(actor, receipt)
    ) {
        return []
    }
    const { herbMeals } = practice
    const count = (herbMeals[kind] ?? 0) + 1
    const previousMax = actor.maxHp
    herbMeals[kind] = count
    for (const star of slimeHerbStars) {
        if (star.herb === kind && count >= star.required) {
            actor.progression.constellations.opened.add(star.id)
        }
    }
    actor.hp += actor.maxHp - previousMax
    return credit(actor, MASTERY_REWARDS.slimeHerb, receipt, now)
}

function credit(
    actor: GameCharacter,
    experience: number,
    receiptId: string,
    now: number,
    inherited = 0n
) {
    return actor.archetype === 'slime'
        ? awardMasteryExperience(
              actor,
              'slime',
              BigInt(experience) * MASTERY_XP_SCALE + inherited,
              { now, receiptId }
          )
        : []
}
