import type { Vector2 } from '@my-game-ratata/contracts'

import { type DungeonSpawnData, readDungeonSpawns } from './dungeonSpawnData'
import type { EncounterMapObject } from './encounterData'
import type { TiledMap } from './navigationGrid'
import { isInsideTravelZone, type TravelZone } from './travelZone'

export type DungeonPassage = TravelZone & {
    id: string
    destinationLocationId: string
    destinationPassageId: string
    direction: 'up' | 'down'
    arrival: Vector2
    alternate?: true
    skipsFloor?: true
}

export function readDungeonMapData(
    map: TiledMap,
    mapId: string
): DungeonSpawnData & { dungeonPassages?: readonly DungeonPassage[] } {
    const passages = objects(map, 'Dungeon passages').map((object) =>
        readDungeonPassage(object, map, mapId)
    )
    const dungeon = isDungeonMap(map)
    if (!validPassageSet(passages, dungeon)) {
        throw new Error(`Invalid dungeon passage set on ${mapId}`)
    }
    return {
        ...readDungeonSpawns(
            objects(map, 'Dungeon spawns'),
            map,
            mapId,
            dungeon
        ),
        ...(passages.length === 0 ? {} : { dungeonPassages: passages }),
    }
}

function validPassageSet(
    passages: readonly DungeonPassage[],
    dungeon: boolean
): boolean {
    if (new Set(passages.map(({ id }) => id)).size !== passages.length) {
        return false
    }
    if (!dungeon) {
        return passages.every(({ direction }) => direction === 'down')
    }
    const regular = passages.filter(({ alternate }) => alternate !== true)
    const extra = passages.filter(({ alternate }) => alternate === true)
    return (
        uniqueDirections(regular) &&
        uniqueDirections(
            extra.filter(({ skipsFloor }) => skipsFloor !== true)
        ) &&
        uniqueDirections(
            extra.filter(({ skipsFloor }) => skipsFloor === true)
        ) &&
        extra.every((stair) =>
            regular.some((passage) => {
                const sameDestination =
                    passage.destinationLocationId ===
                    stair.destinationLocationId
                return (
                    passage.direction === stair.direction &&
                    (stair.skipsFloor === true
                        ? !sameDestination
                        : sameDestination) &&
                    passage.destinationPassageId !== stair.destinationPassageId
                )
            })
        )
    )
}

function uniqueDirections(passages: readonly DungeonPassage[]): boolean {
    return (
        new Set(passages.map(({ direction }) => direction)).size ===
        passages.length
    )
}

export function isDungeonMap(map: TiledMap): boolean {
    return (
        map.properties?.find(({ name }) => name === 'dungeon')?.value === true
    )
}

function readDungeonPassage(
    object: EncounterMapObject,
    map: TiledMap,
    mapId: string
): DungeonPassage {
    const id = property(object, 'id')
    const destinationLocationId = property(object, 'destinationLocationId')
    const destinationPassageId = property(object, 'destinationPassageId')
    const direction = property(object, 'direction')
    const arrival = {
        x: property(object, 'arrivalX'),
        y: property(object, 'arrivalY'),
    }
    const position = { x: object.x, y: object.y }
    if (
        !isId(id) ||
        !isId(destinationLocationId) ||
        destinationLocationId === mapId ||
        !isId(destinationPassageId) ||
        (direction !== 'up' && direction !== 'down') ||
        !inside(position, map) ||
        !inside(arrival, map)
    ) {
        throw new Error(`Invalid dungeon passage on ${mapId}`)
    }
    const zone = readTravelZone(object, map, mapId, position)
    return {
        id,
        destinationLocationId,
        destinationPassageId,
        direction,
        arrival,
        ...zone,
        ...readAlternate(object, map, mapId, zone),
    }
}

function readAlternate(
    object: EncounterMapObject,
    map: TiledMap,
    mapId: string,
    { triggerBounds, position }: TravelZone
): Pick<DungeonPassage, 'alternate' | 'skipsFloor'> {
    const value = property(object, 'alternate')
    const skipsFloor = property(object, 'skipsFloor')
    if (value === undefined && skipsFloor === undefined) {
        return {}
    }
    if (
        value !== true ||
        (skipsFloor !== undefined && skipsFloor !== true) ||
        !isDungeonMap(map) ||
        triggerBounds === undefined ||
        !matchesTileOpening(map, position, triggerBounds)
    ) {
        throw new Error(`Invalid alternate staircase on ${mapId}`)
    }
    return { alternate: true, ...(skipsFloor === true ? { skipsFloor } : {}) }
}

function isId(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0
}

function objects(map: TiledMap, name: string): readonly EncounterMapObject[] {
    return (
        map.layers.find(
            (layer) => layer.type === 'objectgroup' && layer.name === name
        )?.objects ?? []
    )
}

function property(object: EncounterMapObject, name: string): unknown {
    return object.properties?.find((entry) => entry.name === name)?.value
}

function readTravelZone(
    object: EncounterMapObject,
    map: TiledMap,
    mapId: string,
    position: Vector2
): TravelZone {
    const origin = {
        x: property(object, 'triggerX'),
        y: property(object, 'triggerY'),
    }
    const width = property(object, 'triggerWidth')
    const height = property(object, 'triggerHeight')
    if (
        [origin.x, origin.y, width, height].every(
            (value) => value === undefined
        )
    ) {
        return { position, triggerRadius: readTriggerRadius(object, mapId) }
    }
    if (
        property(object, 'triggerRadius') !== undefined ||
        !inside(origin, map) ||
        !positiveDimension(width) ||
        !positiveDimension(height) ||
        origin.x + width > map.width * map.tilewidth ||
        origin.y + height > map.height * map.tileheight
    ) {
        throw new Error(`Invalid dungeon passage bounds on ${mapId}`)
    }
    const zone = { position, triggerBounds: { ...origin, width, height } }
    if (
        !isInsideTravelZone(position, zone) ||
        (!isDungeonMap(map) &&
            !matchesTileOpening(map, position, zone.triggerBounds))
    ) {
        throw new Error(`Invalid dungeon passage bounds on ${mapId}`)
    }
    return zone
}

function matchesTileOpening(
    map: TiledMap,
    position: Vector2,
    bounds: { x: number; y: number; width: number; height: number }
): boolean {
    return (
        bounds.width === map.tilewidth &&
        bounds.height === map.tileheight &&
        bounds.x % map.tilewidth === 0 &&
        bounds.y % map.tileheight === 0 &&
        position.x === bounds.x + bounds.width / 2 &&
        position.y === bounds.y + bounds.height / 2
    )
}

function positiveDimension(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function readTriggerRadius(object: EncounterMapObject, mapId: string): number {
    const radius = property(object, 'triggerRadius')
    if (radius === undefined) {
        return 7
    }
    if (
        typeof radius !== 'number' ||
        !Number.isInteger(radius) ||
        radius <= 0
    ) {
        throw new Error(`Invalid dungeon passage radius on ${mapId}`)
    }
    return radius
}

function inside(
    point: { x: unknown; y: unknown },
    map: TiledMap
): point is Vector2 {
    return (
        typeof point.x === 'number' &&
        typeof point.y === 'number' &&
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        point.x >= 0 &&
        point.y >= 0 &&
        point.x < map.width * map.tilewidth &&
        point.y < map.height * map.tileheight
    )
}
