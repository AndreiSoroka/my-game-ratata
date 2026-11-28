import {
    ARTISAN_MINING_RULES,
    ARTISAN_MINING_STARS,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { hasStar } from './constellations'

export function oreDiscoveryChance(
    actor: GameCharacter,
    baseProbability: number
): number {
    return hasStar(actor, ARTISAN_MINING_STARS.oreSight)
        ? Math.min(1, baseProbability + ARTISAN_MINING_RULES.oreChanceBonus)
        : baseProbability
}
