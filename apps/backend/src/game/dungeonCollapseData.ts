import type { Vector2 } from '@my-game-ratata/contracts'

import {
    debugDungeonCollapses,
    generateDebugDungeonMap,
} from '../../../../scripts/generate-debug-dungeons.mjs'
import {
    addAlternateDungeonStairs,
    type DebugDungeonCollapseFixture,
    dungeonHoleGid,
    generateDungeonCollapses,
} from '../../../../scripts/generate-dungeon-collapses.mjs'
import {
    type DungeonDefinition,
    generateDungeonFloors,
    generateDungeonMap,
} from '../../../../scripts/generate-dungeons.mjs'
import { generateDungeonSpikes } from './dungeonSpikesData'
import { readTiledMap, type TiledMap } from './navigationGrid'

export interface DungeonCollapseDefinition {
    id: string
    locationId: string
    cell: number
    position: Vector2
    destinationLocationId: string
    destination: Vector2
    minimumWeightKg: number
    holeGid: number
    surfaceGid: number
}

export type DungeonCollapseLookup = (
    locationId: string
) => readonly DungeonCollapseDefinition[]

export function buildDungeonFloorMaps(
    dungeons: readonly DungeonDefinition[],
    seed: string,
    regionName: string,
    debug: boolean
) {
    const generateFloor = debug ? generateDebugDungeonMap : generateDungeonMap
    const floors = dungeons
        .flatMap(generateDungeonFloors)
        .map((definition) => ({
            id: definition.id,
            definition,
            map: readTiledMap(generateFloor(definition, seed, regionName)),
        }))
    const collapses = readDungeonCollapseDefinitions(
        floors,
        seed,
        debug ? debugDungeonCollapses : undefined
    )
    const collapseList = [...collapses.values()].flat()
    if (!debug) {
        addAlternateDungeonStairs(floors, seed, collapseList)
    }
    const spikes = generateDungeonSpikes(floors, collapseList, seed, debug)
    return {
        floors,
        collapseDefinitions: (locationId: string) =>
            collapses.get(locationId) ?? [],
        spikeDefinition: (locationId: string) => spikes.get(locationId),
    }
}

function readDungeonCollapseDefinitions(
    floors: ReadonlyArray<{ id: string; map: TiledMap }>,
    seed: string,
    fixtures?: Readonly<Record<string, DebugDungeonCollapseFixture>>
): ReadonlyMap<string, readonly DungeonCollapseDefinition[]> {
    const result = new Map<string, readonly DungeonCollapseDefinition[]>()
    const byId = new Map(floors.map(({ id, map }) => [id, map]))
    for (const value of generateDungeonCollapses(floors, seed, fixtures)) {
        if (!isDefinition(value) || result.has(value.locationId)) {
            throw new Error('Invalid dungeon collapse definition')
        }
        const map = byId.get(value.locationId)
        const lower = byId.get(value.destinationLocationId)
        if (
            map === undefined ||
            lower === undefined ||
            floorCell(value.position, map) !== value.cell ||
            floorCell(value.destination, lower) === undefined ||
            map.layers.find(({ name }) => name === 'Footstep surfaces')?.data?.[
                value.cell
            ] !== value.surfaceGid
        ) {
            throw new Error(
                `Invalid collapsing floor placement on ${value.locationId}`
            )
        }
        result.set(value.locationId, [value])
    }
    return result
}

function isDefinition(value: unknown): value is DungeonCollapseDefinition {
    return (
        isRecord(value) &&
        typeof value['locationId'] === 'string' &&
        value['id'] === `${value['locationId']}:collapse` &&
        typeof value['destinationLocationId'] === 'string' &&
        value['locationId'] !== value['destinationLocationId'] &&
        isInteger(value['cell'], 0) &&
        isMapPoint(value['position']) &&
        isMapPoint(value['destination']) &&
        isInteger(value['minimumWeightKg'], 55, 75) &&
        value['holeGid'] === dungeonHoleGid &&
        isInteger(value['surfaceGid'], 1)
    )
}

function floorCell(point: Vector2, map: TiledMap): number | undefined {
    const x = point.x / map.tilewidth - 0.5
    const y = point.y / map.tileheight - 0.5
    if (!isInteger(x, 0, map.width - 1) || !isInteger(y, 0, map.height - 1)) {
        return undefined
    }
    const index = y * map.width + x
    const collision = map.layers.find(({ name }) => name === 'Collision')?.data
    const floor = map.layers.find(({ name }) => name === 'Stone floor')?.data
    return collision?.[index] === 0 && (floor?.[index] ?? 0) > 0
        ? index
        : undefined
}

function isMapPoint(value: unknown): value is Vector2 {
    return (
        isRecord(value) && isInteger(value['x'], 0) && isInteger(value['y'], 0)
    )
}

function isInteger(
    value: unknown,
    min: number,
    max = Number.MAX_SAFE_INTEGER
): value is number {
    return (
        typeof value === 'number' &&
        Number.isSafeInteger(value) &&
        value >= min &&
        value <= max
    )
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
}
