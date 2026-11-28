import { ARTISAN_STARS } from '@my-game-ratata/contracts'

import type { GameCharacter } from '../src/game/character'
import { HERBALIST_STAR } from '../src/game/constellationHerbalism'
import { compactHerbInventory } from '../src/game/inventory'

/** For tests that start with an already trained character. */
export function enableHerbalism(actor: GameCharacter): void {
    actor.progression.constellations.opened.add(ARTISAN_STARS.root)
    actor.progression.constellations.opened.add(HERBALIST_STAR)
    compactHerbInventory(actor.inventory)
}
