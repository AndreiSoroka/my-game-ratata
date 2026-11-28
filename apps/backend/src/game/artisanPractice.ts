import {
    ARTISAN_BRANCH_STARS,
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
    experience: bigint
): void {
    const practice = (actor.progression.artisanPractice ??= {
        wood: legacyWoodExperience(actor),
        stone: 0n,
    })
    practice[branch] += experience
    for (const [index, id] of ARTISAN_BRANCH_STARS[branch].entries()) {
        if (practice[branch] >= masteryTotalExperience(index + 1)) {
            actor.progression.constellations.opened.add(id)
        }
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
