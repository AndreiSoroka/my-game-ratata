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

function recordArtisanHarvest(
    actor: GameCharacter,
    branch: ArtisanBranch,
    completedSource: boolean,
    now: number,
    random?: () => number
): GameEventPayload[] {
    const { opened } = actor.progression.constellations
    if (
        !canReceiveMastery(actor, undefined) ||
        (!completedSource && !opened.has(ARTISAN_STARS.root))
    ) {
        return []
    }
    opened.add(ARTISAN_STARS.root)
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
