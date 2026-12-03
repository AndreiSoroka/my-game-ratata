import {
    containerBounds,
    isStorageKind,
} from '../contracts/src/mapContainers.ts'
import {
    cellsInBounds,
    findWalkableTileNear,
    overlaps,
    tileToWorld,
    walkableNeighbors,
    worldToTile,
} from '../contracts/src/mapTilePlacement.ts'
import { tiledProperty } from './generate-dungeon-encounters.mjs'
import { passageBounds } from './generate-dungeon-features.mjs'

const dungeonChestClearance = 3

/** Place the ordinary loot chests. Starting contents are generated separately. */
export function generateChestSpawns(
    grid,
    occupied,
    passages,
    hazardCells,
    dungeon = false
) {
    const large = grid.width >= 64 && grid.height >= 64
    const tiles = large
        ? [
              { x: 50, y: 43 },
              { x: 20, y: 20 },
              { x: 74, y: 20 },
              { x: 20, y: 60 },
              { x: 74, y: 60 },
          ]
        : [{ x: 6, y: 4 }]
    const passageClearance = reservePassageApproaches(grid, passages)
    const reserved = [...occupied]
    const chestTiles = dungeon ? [] : undefined
    const spawns = []
    const isCellClear = (cell) =>
        grid.solid[cell] !== true &&
        hazardCells?.has(cell) !== true &&
        !passageClearance.has(cell)

    for (const [index, preferred] of tiles.entries()) {
        const tile = findWalkableTileNear(grid, preferred, (candidate) => {
            const bounds = containerBounds(tileToWorld(grid, candidate))
            return (
                cellsInBounds(grid, bounds).every(isCellClear) &&
                !chestTiles?.some(
                    ({ x, y }) =>
                        Math.abs(x - candidate.x) <= dungeonChestClearance &&
                        Math.abs(y - candidate.y) <= dungeonChestClearance
                ) &&
                !reserved.some((area) => overlaps(area, bounds)) &&
                walkableNeighbors(grid, candidate).length > 0
            )
        })
        if (tile === undefined) continue
        const position = tileToWorld(grid, tile)
        chestTiles?.push(tile)
        reserved.push(containerBounds(position))
        spawns.push({
            id: `chest_forest_${index + 1}`,
            position,
            rich: large && index === 0,
        })
    }
    return spawns
}

function reservePassageApproaches(grid, passages) {
    const { tileWidth, tileHeight } = grid
    const marginX = 3 * tileWidth
    const marginY = 3 * tileHeight
    return new Set(
        passages.flatMap(({ trigger, arrival }) => {
            const landing = worldToTile(grid, arrival)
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
            return cellsInBounds(grid, {
                x: left,
                y: top,
                width: right - left,
                height: bottom - top,
            })
        })
    )
}

/** Resolve the same ordinary chest positions from the generated Tiled map. */
export function dungeonChestSpawns(id, map, { collapses, spikes }) {
    const { width, height, tilewidth: tileWidth, tileheight: tileHeight } = map
    const layers = new Map(map.layers.map((layer) => [layer.name, layer]))
    const objects = (name) => layers.get(name)?.objects ?? []
    const interactions = objects('World interactions')
    const grid = {
        width,
        height,
        tileWidth,
        tileHeight,
        solid: Array(width * height).fill(false),
    }
    for (const layer of map.layers) {
        if (
            layer.type === 'tilelayer' &&
            (layer.name === 'Fence' || tiledProperty(layer, 'solid') === true)
        ) {
            layer.data.forEach((gid, index) => {
                if (gid !== 0) grid.solid[index] = true
            })
        }
    }
    for (const object of interactions) {
        if (
            object.type === 'door' &&
            tiledProperty(object, 'doorState') !== 'open'
        ) {
            for (const cell of cellsInBounds(grid, object)) {
                grid.solid[cell] = true
            }
        }
    }
    const occupied = interactions.filter(({ type }) => isStorageKind(type))
    const passages = objects('Dungeon passages').map((passage) => ({
        trigger: passageBounds(passage),
        arrival: {
            x: tiledProperty(passage, 'arrivalX'),
            y: tiledProperty(passage, 'arrivalY'),
        },
    }))
    const hazardCells = new Set(
        (spikes.get(id) ?? []).map(({ index }) => index)
    )
    for (const collapse of collapses) {
        if (collapse.locationId === id) hazardCells.add(collapse.cell)
        if (collapse.destinationLocationId === id) {
            const { x, y } = worldToTile(grid, collapse.destination)
            hazardCells.add(y * width + x)
        }
    }
    return generateChestSpawns(grid, occupied, passages, hazardCells, true).map(
        ({ id, position }) => ({ id, position })
    )
}
