import {
    type AdventureResourceNode,
    ARTISAN_STARS,
    CENTER_LOCATION_ID,
    HERB_ITEM_IDS,
} from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { AdventureResources } from '../src/game/adventureResources'
import { createAdventureState } from '../src/game/adventureState'
import {
    HEALING_PAIR_STAR,
    HERBALIST_STAR,
} from '../src/game/constellationHerbalism'
import { herbRank, knowsHerbalism } from '../src/game/herbalism'
import { NavigationService } from '../src/game/navigation'
import { createEconomyWorkers } from '../src/game/workerSpawns'
import { required } from './containerTestHelpers'

function spawnWorkers() {
    const navigation = new NavigationService({
        id: CENTER_LOCATION_ID,
        width: 80,
        height: 80,
        tileWidth: 16,
        tileHeight: 16,
        solidLayerNames: [],
        solid: Array<boolean>(80 * 80).fill(false),
    })
    const workers = createEconomyWorkers(navigation).map(
        ({ character }) => character
    )
    const danila = required(workers.find(({ id }) => id === 'npc_lumberjack_1'))
    return { danila, navigation, workers }
}

it('starts Danila with the first healing star and no fabricated harvests', () => {
    const { danila, workers } = spawnWorkers()
    expect(
        [...danila.progression.constellations.opened].filter((id) =>
            id.startsWith('artisan.')
        )
    ).toEqual([ARTISAN_STARS.root, HERBALIST_STAR, HEALING_PAIR_STAR])
    expect(danila.progression.masteries.artisan).toEqual({
        level: 0,
        experience: 0n,
    })
    expect(danila.progression.herbPractice).toEqual({ healing: 4 })
    expect(danila.progression.gatheredHerbs.size).toBe(0)
    expect(workers.filter(knowsHerbalism)).toEqual([danila])
})

it('stacks ordinary yields and opens Danila’s second star after four healing harvests', () => {
    const { danila, navigation } = spawnWorkers()
    const nodes = Array.from(
        { length: 5 },
        (_, index): AdventureResourceNode => ({
            id: `medicinal-${String(index)}`,
            kind: 'herbs',
            herbKind: 'healing',
            phase: 'ready',
            locationId: danila.locationId,
            position: danila.position,
            remaining: 1,
        })
    )
    const resources = new AdventureResources(nodes, undefined, {
        random: () => 0.2,
        drop: () => undefined,
    })
    const state = createAdventureState()
    for (const [index, node] of nodes.entries()) {
        resources.gather(danila, state, node.id, (index + 1) * 1000, navigation)
        expect(herbRank(danila, 'healing')).toBe(index < 3 ? 1 : 2)
    }
    expect(
        danila.inventory.map(({ itemId, quantity }) => ({ itemId, quantity }))
    ).toEqual([
        { itemId: HERB_ITEM_IDS.healing, quantity: 9 },
        { itemId: HERB_ITEM_IDS.healing, quantity: 2 },
    ])
    expect(danila.progression.herbPractice).toEqual({ healing: 9 })
})
