import {
    CENTER_LOCATION_ID,
    GRID_SIZE,
    REGION_NAME,
    type WorldLocation,
    type WorldLocationDefinition,
} from '@my-game-ratata/contracts'

import type { CorpseWallet } from './corpseWallet'
import { debugChests } from './debugWorldData'
import { DungeonCollapse } from './dungeonCollapse'
import { DungeonSecrets } from './dungeonSecrets'
import { DungeonSpikes } from './dungeonSpikes'
import { loadNavigationService, NavigationService } from './navigation'
import { WorldInventory } from './worldInventory'
import type { WorldMaps } from './worldMaps'

export interface LocationState {
    description: WorldLocation
    inventory: WorldInventory
    navigation: NavigationService
    secrets?: DungeonSecrets
    collapse?: DungeonCollapse
    spikes?: DungeonSpikes
}

export function createLocationState(
    definition: WorldLocationDefinition,
    center: NavigationService,
    wallet: CorpseWallet | undefined,
    maps: WorldMaps | undefined
): LocationState {
    const { id, biome } = definition
    const navigation = navigationForLocation(definition, center, maps)
    const definitions = maps?.secretDefinitions(id)
    const hazards = createDungeonHazards(maps, id, navigation)
    const inventory = new WorldInventory(
        navigation,
        id,
        wallet,
        undefined,
        biome === 'dungeon',
        maps?.profile === 'debug' ? debugChests(navigation) : undefined
    )
    return {
        description: {
            ...definition,
            columns: maps?.surfaceGridSize ?? GRID_SIZE,
            rows: maps?.surfaceGridSize ?? GRID_SIZE,
            regionName: maps?.regionName ?? REGION_NAME,
            map: { ...navigation.summary, id },
        },
        inventory,
        ...(definitions === undefined
            ? {}
            : {
                  secrets: new DungeonSecrets(
                      definitions,
                      navigation,
                      inventory
                  ),
              }),
        ...hazards,
        navigation,
    }
}

function createDungeonHazards(
    maps: WorldMaps | undefined,
    id: string,
    navigation: NavigationService
): Pick<LocationState, 'collapse' | 'spikes'> {
    const collapse = maps?.collapseDefinitions(id)[0]
    const spikes = maps?.spikeDefinition(id)
    if (spikes !== undefined) {
        navigation.grid.dungeonSpikesCell = spikes.index
    }
    return {
        ...(collapse === undefined
            ? {}
            : { collapse: new DungeonCollapse(collapse, navigation) }),
        ...(spikes === undefined
            ? {}
            : { spikes: new DungeonSpikes(spikes, navigation) }),
    }
}

function navigationForLocation(
    { id, biome }: WorldLocationDefinition,
    center: NavigationService,
    maps: WorldMaps | undefined
): NavigationService {
    if (id === CENTER_LOCATION_ID) {
        return center
    }
    if (maps !== undefined) {
        return maps.navigation(id, { fresh: biome === 'dungeon' })
    }
    return center.grid.id === 'map1' || center.grid.id === CENTER_LOCATION_ID
        ? loadNavigationService(id)
        : new NavigationService({ ...center.grid, id })
}
