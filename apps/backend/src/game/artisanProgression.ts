import {
    ARTISAN_STARS,
    type ArtisanBranch,
    type GameEventPayload,
    MASTERY_REWARDS,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { awardMasteries, canReceiveMastery } from './skillProgression'

/** One committed log from a standing tree, with the final log opening the path. */
export function recordWoodHarvest(
    actor: GameCharacter,
    completedTree: boolean,
    now: number,
    random?: () => number
): GameEventPayload[] {
    return recordArtisanHarvest(actor, 'wood', completedTree, now, random)
}

/** One committed stone, with the final stone opening a previously unknown root. */
export function recordStoneHarvest(
    actor: GameCharacter,
    completedDeposit: boolean,
    now: number,
    random?: () => number
): GameEventPayload[] {
    return recordArtisanHarvest(actor, 'stone', completedDeposit, now, random)
}

/** A productive mine portion is practice even before the vein opens the root. */
export function recordMineHarvest(
    actor: GameCharacter,
    completedDeposit: boolean,
    now: number,
    random?: () => number
): GameEventPayload[] {
    return recordArtisanHarvest(
        actor,
        'stone',
        completedDeposit,
        now,
        random,
        true
    )
}

function recordArtisanHarvest(
    actor: GameCharacter,
    branch: ArtisanBranch,
    completedSource: boolean,
    now: number,
    random?: () => number,
    practiceBeforeRoot = false
): GameEventPayload[] {
    const { opened } = actor.progression.constellations
    if (
        !canReceiveMastery(actor, undefined) ||
        (!practiceBeforeRoot &&
            !completedSource &&
            !opened.has(ARTISAN_STARS.root))
    ) {
        return []
    }
    if (completedSource) {
        opened.add(ARTISAN_STARS.root)
    }
    return awardMasteries(
        actor,
        [
            {
                constellationId: 'artisan',
                experience:
                    branch === 'wood'
                        ? MASTERY_REWARDS.woodHarvest
                        : MASTERY_REWARDS.stoneHarvest,
            },
        ],
        { now, random, artisanBranch: branch }
    )
}
