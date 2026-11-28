import {
    ARTISAN_BRANCH_STARS,
    ARTISAN_MINING_FINAL_STARS,
    ARTISAN_MINING_RULES,
    ARTISAN_STARS,
    type ArtisanBranch,
    artisanBranchForStar,
    masteryTotalExperience,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'

function legacyWoodExperience(actor: GameCharacter): bigint {
    const mastery = actor.progression.masteries.artisan
    return masteryTotalExperience(mastery.level) + mastery.experience
}

export function awardArtisanPractice(
    actor: GameCharacter,
    branch: ArtisanBranch,
    experience: bigint,
    random = Math.random
): void {
    const practice = (actor.progression.artisanPractice ??= {
        wood: legacyWoodExperience(actor),
        stone: 0n,
    })
    practice[branch] += experience
    const opened = actor.progression.constellations.opened
    if (!opened.has(ARTISAN_STARS.root)) {
        return
    }
    const choiceLevel = ARTISAN_MINING_RULES.finalChoiceLevel
    const regularStars =
        branch === 'stone'
            ? ARTISAN_BRANCH_STARS.stone.slice(0, choiceLevel - 1)
            : ARTISAN_BRANCH_STARS.wood
    for (const [index, id] of regularStars.entries()) {
        if (practice[branch] >= masteryTotalExperience(index + 1)) {
            opened.add(id)
        }
    }
    if (branch === 'stone') {
        awardMiningFinalStars(opened, practice.stone, random)
    }
}

function awardMiningFinalStars(
    opened: Set<string>,
    experience: bigint,
    random: () => number
): void {
    const choiceLevel = ARTISAN_MINING_RULES.finalChoiceLevel
    if (experience < masteryTotalExperience(choiceLevel)) {
        return
    }
    const available = ARTISAN_MINING_FINAL_STARS.filter((id) => !opened.has(id))
    if (experience >= masteryTotalExperience(choiceLevel + 1)) {
        for (const id of available) {
            opened.add(id)
        }
    } else if (available.length === ARTISAN_MINING_FINAL_STARS.length) {
        opened.add(ARTISAN_MINING_FINAL_STARS[random() < 0.5 ? 0 : 1])
    }
}

export function hasArtisanPractice(
    actor: GameCharacter,
    starId: string,
    requiredLevel: number
): boolean {
    const branch = artisanBranchForStar(starId)
    if (branch === undefined) {
        return true
    }
    const experience =
        actor.progression.artisanPractice?.[branch] ??
        (branch === 'wood' ? legacyWoodExperience(actor) : 0n)
    return experience >= masteryTotalExperience(requiredLevel)
}

export function retainArtisanPractice(
    actor: GameCharacter,
    numerator: bigint,
    denominator: bigint
): void {
    const practice = actor.progression.artisanPractice
    if (practice !== undefined) {
        practice.wood = (practice.wood * numerator) / denominator
        practice.stone = (practice.stone * numerator) / denominator
    }
}
