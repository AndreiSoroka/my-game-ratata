import {
    FARM_GROW_MS,
    FARM_HARVEST_GRAIN,
    FARM_SOW_ENERGY,
    FARM_SOW_MS,
    FARMING_RULES,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { hasStar } from './constellationActivity'
import { FARMING_STARS } from './constellationFarming'
import { effectiveWorkEnergy } from './effectiveParameters'

export function farmSowEnergy(actor: GameCharacter): number {
    return effectiveWorkEnergy(
        actor,
        hasStar(actor, FARMING_STARS.thriftySowing)
            ? FARMING_RULES.sowEnergy
            : FARM_SOW_ENERGY
    )
}

export function farmSowDuration(actor: GameCharacter): number {
    return hasStar(actor, FARMING_STARS.measuredSowing)
        ? FARMING_RULES.sowMs
        : FARM_SOW_MS
}

export function farmGrowthDuration(actor: GameCharacter): number {
    return hasStar(actor, FARMING_STARS.quickSprout)
        ? FARMING_RULES.growMs
        : FARM_GROW_MS
}

export function farmHarvestGrain(actor: GameCharacter): number {
    return hasStar(actor, FARMING_STARS.fullSheaf)
        ? FARMING_RULES.harvestGrain
        : FARM_HARVEST_GRAIN
}
