import type { Vector2, WorldObjectBounds } from '@my-game-ratata/contracts'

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
    floors: ReadonlyArray<{ id: string; map: TiledMap }>,
    collapses: readonly DungeonCollapseDefinition[],
    seed: string,
    debug: boolean
): ReadonlyMap<string, DungeonSpikesDefinition> {
    const result = new Map<string, DungeonSpikesDefinition>()
    for (const { id, map } of floors) {
        if (debug && id !== 'dungeon-debug-shallow') {
            continue
        }
        const choices = spikeCells(id, map, collapses)
        const choice = debug
            ? choices.find(({ index }) => index === 18 * map.width + 10)
            : choices[seededRoll(`${seed}:${id}:spikes`)(choices.length)]
        if (choice !== undefined) {
            result.set(id, choice)
        } else if (debug) {
            throw new Error('Invalid debug dungeon spikes placement')
        }
    }
    return result
}

function spikeCells(
    id: string,
    map: TiledMap,
    collapses: readonly DungeonCollapseDefinition[]
): DungeonSpikesDefinition[] {
    const { width, tilewidth, tileheight } = map
    const layers = new Map(map.layers.map((layer) => [layer.name, layer]))
    const rooms = layers.get('Dungeon rooms')?.objects ?? []
    const stone = layers.get('Stone floor')?.data ?? []
    const footsteps = layers.get('Footstep surfaces')?.data ?? []
    const reserved = reservedSpikeCells(id, map, layers, collapses)
    return stone.flatMap((floorGid, index) => {
        const surfaceGid = footsteps[index]
        if (
            floorGid <= 0 ||
            surfaceGid === undefined ||
            surfaceGid <= 0 ||
            reserved.has(index) ||
            !ordinaryFloor(layers, index)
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
                id: `${id}:spikes`,
                locationId: id,
                index,
                position,
                bounds: { x, y, width: tilewidth, height: tileheight },
                surfaceGid,
            },
        ]
    })
}

function ordinaryFloor(layers: LayersByName, index: number): boolean {
    return (
        layers.get('Collision')?.data?.[index] === 0 &&
        layers.get('Dungeon walls')?.data?.[index] === 0 &&
        layers.get('Exit arch and wall torches')?.data?.[index] === 0
    )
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
