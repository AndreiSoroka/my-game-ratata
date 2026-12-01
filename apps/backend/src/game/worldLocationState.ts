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
import { loadNavigationService, NavigationService } from './navigation'
import { WorldInventory } from './worldInventory'
import type { WorldMaps } from './worldMaps'

export interface LocationState {
    description: WorldLocation
    inventory: WorldInventory
    navigation: NavigationService
    secrets?: DungeonSecrets
    collapse?: DungeonCollapse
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
    const collapse = createDungeonCollapse(maps, id, navigation)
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
        ...(collapse === undefined ? {} : { collapse }),
        navigation,
    }
}

function createDungeonCollapse(
    maps: WorldMaps | undefined,
    id: string,
    navigation: NavigationService
): DungeonCollapse | undefined {
    const definition = maps?.collapseDefinitions(id)[0]
    return definition === undefined
        ? undefined
        : new DungeonCollapse(definition, navigation)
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
        const navigation = maps.navigation(id)
        return biome === 'dungeon' ? dungeonNavigation(navigation) : navigation
    }
    return center.grid.id === 'map1' || center.grid.id === CENTER_LOCATION_ID
        ? loadNavigationService(id)
        : new NavigationService({ ...center.grid, id })
}

function dungeonNavigation(source: NavigationService): NavigationService {
    const { solid, baseSolid, surfaces, ...grid } = source.grid
    return new NavigationService({
        ...grid,
        solid: solid.slice(),
        ...(baseSolid === undefined ? {} : { baseSolid: baseSolid.slice() }),
        ...(surfaces === undefined ? {} : { surfaces: surfaces.slice() }),
    })
}
