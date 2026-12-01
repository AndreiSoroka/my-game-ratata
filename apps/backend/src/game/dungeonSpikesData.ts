import type { Vector2, WorldObjectBounds } from '@my-game-ratata/contracts'

import { debugDungeonSpike } from '../../../../scripts/generate-debug-dungeons.mjs'
import { seededRoll } from '../../../../scripts/generate-dungeons.mjs'
import type { DungeonCollapseDefinition } from './dungeonCollapseData'
import { readDungeonMapData } from './dungeonMapData'
import { readDungeonSecrets } from './dungeonSecretData'
import type { TiledMap } from './navigationGrid'
import { cellsInBounds } from './navigationVisibility'
import { isInsideTravelZone, travelZoneBounds } from './travelZone'

export interface DungeonSpikesDefinition {
    id: string
    locationId: string
    index: number
    position: Vector2
    bounds: WorldObjectBounds
    surfaceGid: number
}

type LayersByName = ReadonlyMap<string, TiledMap['layers'][number]>

export function generateDungeonSpikes(
    floors: ReadonlyArray<{
        id: string
        map: TiledMap
        definition: { floor: number }
    }>,
    collapses: readonly DungeonCollapseDefinition[],
    seed: string,
    debug: boolean
): ReadonlyMap<string, readonly DungeonSpikesDefinition[]> {
    const result = new Map<string, readonly DungeonSpikesDefinition[]>()
    for (const { id, map, definition } of floors) {
        if (debug && id !== debugDungeonSpike.locationId) {
            continue
        }
        const choices = spikeCells(id, map, collapses, !debug)
        if (!debug) {
            const plates = selectSpikePlates(
                map,
                choices,
                definition.floor,
                seededRoll(`${seed}:${id}:spikes`)
            )
            result.set(id, plates)
            continue
        }
        const fixed =
            debugDungeonSpike.tileY * map.width + debugDungeonSpike.tileX
        const choice = choices.find(({ index }) => index === fixed)
        if (choice === undefined) {
            throw new Error('Invalid debug dungeon spikes placement')
        }
        result.set(id, [{ ...choice, id: `${id}:spikes` }])
    }
    return result
}

function selectSpikePlates(
    { tilewidth, tileheight }: TiledMap,
    choices: DungeonSpikesDefinition[],
    count: number,
    roll: (limit: number) => number
): DungeonSpikesDefinition[] {
    const plates: DungeonSpikesDefinition[] = []
    let remaining = choices
    while (plates.length < count && remaining.length > 0) {
        const plate = remaining[roll(remaining.length)]
        if (plate === undefined) {
            break
        }
        plates.push(plate)
        // Keep the walkable ring around each plate free of other plates.
        remaining = remaining.filter(
            ({ position }) =>
                Math.abs(position.x - plate.position.x) >= 3 * tilewidth ||
                Math.abs(position.y - plate.position.y) >= 3 * tileheight
        )
    }
    return plates
}

function spikeCells(
    id: string,
    map: TiledMap,
    collapses: readonly DungeonCollapseDefinition[],
    requireClearRing: boolean
): DungeonSpikesDefinition[] {
    const { width, tilewidth, tileheight } = map
    const layers = new Map(map.layers.map((layer) => [layer.name, layer]))
    const rooms = layers.get('Dungeon rooms')?.objects ?? []
    const tiles = (layer: string) => layers.get(layer)?.data ?? []
    const stone = tiles('Stone floor')
    const footsteps = tiles('Footstep surfaces')
    const solid = tiles('Collision')
    const walls = tiles('Dungeon walls')
    const furnishings = tiles('Exit arch and wall torches')
    const reserved = reservedSpikeCells(id, map, layers, collapses)
    const ordinaryFloor = (index: number) =>
        solid[index] === 0 &&
        walls[index] === 0 &&
        furnishings[index] === 0 &&
        !reserved.has(index)
    const ring = [
        -width - 1,
        -width,
        -width + 1,
        -1,
        1,
        width - 1,
        width,
        width + 1,
    ]
    const clearRing = (index: number) =>
        ring.every((offset) => ordinaryFloor(index + offset))
    return stone.flatMap((floorGid, index) => {
        const surfaceGid = footsteps[index]
        if (
            floorGid <= 0 ||
            surfaceGid === undefined ||
            surfaceGid <= 0 ||
            !ordinaryFloor(index) ||
            (requireClearRing && !clearRing(index))
        ) {
            return []
        }
        const x = (index % width) * tilewidth
        const y = Math.floor(index / width) * tileheight
        const position = { x: x + tilewidth / 2, y: y + tileheight / 2 }
        if (
            !rooms.some((room) =>
                isInsideTravelZone(position, {
                    position: room,
                    triggerBounds: room,
                })
            )
        ) {
            return []
        }
        return [
            {
                id: `${id}:spikes:${String(index)}`,
                locationId: id,
                index,
                position,
                bounds: { x, y, width: tilewidth, height: tileheight },
                surfaceGid,
            },
        ]
    })
}

function reservedSpikeCells(
    id: string,
    map: TiledMap,
    layers: LayersByName,
    collapses: readonly DungeonCollapseDefinition[]
): Set<number> {
    const { width, height, tilewidth: tileWidth, tileheight: tileHeight } = map
    const dimensions = { width, height, tileWidth, tileHeight }
    const reserved = new Set<number>()
    const reserve = (bounds: WorldObjectBounds) => {
        for (const index of cellsInBounds(dimensions, bounds)) {
            reserved.add(index)
        }
    }
    const reserveNear = ({ x, y }: Vector2) =>
        reserve({
            x: x - tileWidth,
            y: y - tileHeight,
            width: 2 * tileWidth,
            height: 2 * tileHeight,
        })
    for (const passage of readDungeonMapData(map, id).dungeonPassages ?? []) {
        reserve(travelZoneBounds(passage))
        reserveNear(passage.arrival)
    }
    for (const collapse of collapses) {
        if (collapse.locationId === id) {
            reserveNear(collapse.position)
        }
        if (collapse.destinationLocationId === id) {
            reserveNear(collapse.destination)
        }
    }
    for (const secret of readDungeonSecrets(map, id)) {
        reserveNear(secret.position)
        for (const patch of secret.cells) {
            reserved.add(patch.index)
        }
        if (secret.reward !== undefined) {
            reserveNear(secret.reward.chest)
            for (const guard of secret.reward.guards) {
                reserveNear(guard)
            }
        }
    }
    addFixtureReservations(layers, tileHeight, reserve, reserveNear)
    return reserved
}

function addFixtureReservations(
    layers: LayersByName,
    tileHeight: number,
    reserve: (bounds: WorldObjectBounds) => void,
    reserveNear: (position: Vector2) => void
): void {
    const objects = (name: string) => layers.get(name)?.objects ?? []
    for (const obstacle of objects('Depth props')) {
        reserve(obstacle)
    }
    for (const object of objects('World interactions')) {
        reserve({ ...object, height: object.height + tileHeight })
        if (object.type === 'door') {
            reserve({ ...object, y: object.y - tileHeight, height: tileHeight })
        }
    }
    for (const spawn of objects('Dungeon spawns')) {
        reserveNear(spawn)
    }
    for (const light of objects('Dungeon lights')) {
        reserve({ ...light, width: 1, height: 1 })
    }
}
