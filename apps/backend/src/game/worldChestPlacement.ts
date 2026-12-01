import {
    type AuthoredContainerDefinition,
    containerBounds,
    FARM_SUPPLY_CHESTS,
} from '@my-game-ratata/contracts'

import { createItemInstance } from './inventory'
import type { NavigationService } from './navigation'
import { overlaps } from './resourcePlacement'
import { travelZoneBounds } from './travelZone'
import { initialCartStorage } from './worldCart'
import type { WorldChest } from './worldChest'
import {
    generateChestContents,
    generateFarmSupplyContents,
} from './worldInventoryHelpers'

export function createWorldChests(
    navigation: NavigationService,
    locationId = navigation.grid.id,
    random: () => number = Math.random,
    dungeon = false
): Map<string, WorldChest> {
    const authoredContainers = navigation.grid.containers ?? []
    const farmChests = FARM_SUPPLY_CHESTS.filter(
        (chest) => chest.locationId === locationId
    )
    const occupied = [
        ...authoredContainers.map((container) => container.bounds),
        ...farmChests.map((chest) => containerBounds(chest.position)),
    ]
    const { chests, cartAreas } = initialCartStorage(
        navigation,
        locationId,
        occupied
    )
    occupied.push(...cartAreas)
    const passageClearance = chestPassageClearanceCells(navigation)
    const isCellClear = (cell: number) =>
        navigation.grid.solid[cell] !== true &&
        navigation.grid.dungeonSpikesCells?.has(cell) !== true &&
        !passageClearance.has(cell)
    const large = navigation.grid.width >= 64 && navigation.grid.height >= 64
    const tiles = large
        ? [
              { x: 50, y: 43 },
              { x: 20, y: 20 },
              { x: 74, y: 20 },
              { x: 20, y: 60 },
              { x: 74, y: 60 },
          ]
        : [{ x: 6, y: 4 }]
    for (const [index, preferred] of tiles.entries()) {
        const tile = navigation.findWalkableTileNear(preferred, (candidate) => {
            const bounds = containerBounds(navigation.tileToWorld(candidate))
            return (
                navigation.cellsInBounds(bounds).every(isCellClear) &&
                !occupied.some((area) => overlaps(area, bounds)) &&
                navigation.walkableNeighbors(candidate).length > 0
            )
        })
        if (tile === undefined) {
            continue
        }
        const id = `chest_forest_${String(index + 1)}`
        const position = navigation.tileToWorld(tile)
        occupied.push(containerBounds(position))
        chests.set(id, {
            contents: generateChestContents(
                large && index === 0,
                random,
                dungeon
            ),
            id,
            opened: false,
            position,
        })
    }
    for (const definition of farmChests) {
        chests.set(definition.id, {
            contents: generateFarmSupplyContents(random),
            id: definition.id,
            position: { ...definition.position },
            opened: false,
        })
    }
    addAuthoredChests(chests, authoredContainers)
    return chests
}

export function addAuthoredChests(
    chests: Map<string, WorldChest>,
    containers: readonly AuthoredContainerDefinition[]
): void {
    for (const definition of containers) {
        const { bounds, contents, ...metadata } = definition
        if (chests.has(definition.id)) {
            throw new Error(`Duplicate container: ${definition.id}`)
        }
        chests.set(definition.id, {
            ...metadata,
            bounds: { ...bounds },
            position: {
                x: bounds.x + bounds.width / 2,
                y: bounds.y + bounds.height / 2,
            },
            contents: contents.flatMap(({ itemId, quantity }) =>
                Array.from({ length: quantity }, () =>
                    createItemInstance(itemId)
                )
            ),
            opened: false,
        })
    }
}

function chestPassageClearanceCells(
    navigation: NavigationService
): Set<number> {
    const { dungeonPassages = [], tileWidth, tileHeight } = navigation.grid
    const marginX = 3 * tileWidth
    const marginY = 3 * tileHeight
    return new Set(
        dungeonPassages.flatMap((passage) => {
            const trigger = travelZoneBounds(passage)
            const landing = navigation.worldToTile(passage.arrival)
            const landingX = landing.x * tileWidth
            const landingY = landing.y * tileHeight
            const left = Math.min(trigger.x, landingX) - marginX
            const right =
                Math.max(trigger.x + trigger.width, landingX + tileWidth) +
                marginX
            const top = Math.min(trigger.y, landingY) - marginY
            const bottom =
                Math.max(trigger.y + trigger.height, landingY + tileHeight) +
                marginY
            return navigation.cellsInBounds({
                x: left,
                y: top,
                width: right - left,
                height: bottom - top,
            })
        })
    )
}
