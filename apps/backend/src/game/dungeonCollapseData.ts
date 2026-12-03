import {
    DEBUG_PROCEDURAL_CAVE_ID,
    type Vector2,
} from '@my-game-ratata/contracts'

import { generateDebugDungeonMap } from '../../../../scripts/generate-debug-dungeons.mjs'
import {
    type DungeonCollapsePlacement,
    dungeonHoleGid,
} from '../../../../scripts/generate-dungeon-collapses.mjs'
import {
    type DungeonFloorPointReport,
    type DungeonSpikesDefinition,
    generateDungeonFloorFeatures,
} from '../../../../scripts/generate-dungeon-features.mjs'
import {
    type DungeonDefinition,
    type DungeonEncounterProfile,
    type DungeonFloorDefinition,
    generateDungeonFloors,
    generateDungeonMap,
    readDungeonProfile,
} from '../../../../scripts/generate-dungeons.mjs'
import { readTiledMap, type TiledMap } from './navigationGrid'

export type DungeonCollapseDefinition = DungeonCollapsePlacement

export type DungeonCollapseLookup = (
    locationId: string
) => readonly DungeonCollapseDefinition[]

export interface DungeonEncounterLookup {
    profile: (locationId: string) => DungeonEncounterProfile | undefined
    hazardCells: (locationId: string) => ReadonlySet<number> | undefined
    pointReport: (locationId: string) => DungeonFloorPointReport | undefined
}

interface DungeonFloor {
    id: string
    definition: DungeonFloorDefinition
    map: TiledMap
}

export function buildDungeonFloorMaps(
    dungeons: readonly DungeonDefinition[],
    seed: string,
    regionName: string,
    debug: boolean
) {
    const generateFloor = debug ? generateDebugDungeonMap : generateDungeonMap
    const floors = dungeons
        .flatMap((dungeon) =>
            generateDungeonFloors(
                dungeon,
                debug && dungeon.id !== DEBUG_PROCEDURAL_CAVE_ID
                    ? undefined
                    : { seed }
            )
        )
        .map((definition) => ({
            id: definition.id,
            definition,
            map: readTiledMap(generateFloor(definition, seed, regionName)),
        }))
    const fixed = debug
        ? floors.filter(
              ({ definition }) =>
                  definition.dungeonId !== DEBUG_PROCEDURAL_CAVE_ID
          )
        : []
    const generated = debug
        ? floors.filter(
              ({ definition }) =>
                  definition.dungeonId === DEBUG_PROCEDURAL_CAVE_ID
          )
        : floors
    const proceduralFeatures = generateDungeonFloorFeatures(generated, seed)
    const fixedFeatures = debug
        ? generateDungeonFloorFeatures(fixed, seed, true)
        : undefined
    const byId = new Map(floors.map((floor) => [floor.id, floor]))
    const collapseList = [
        ...proceduralFeatures.collapses,
        ...(fixedFeatures?.collapses ?? []),
    ]
    const collapses = collapsesByLocation(collapseList)
    const spikes = new Map([
        ...proceduralFeatures.spikes,
        ...(fixedFeatures?.spikes ?? []),
    ])
    const hazards = reserveDungeonHazards(byId, collapseList, spikes)
    const dungeonEncounters: DungeonEncounterLookup = {
        profile: (id) => {
            const floor = byId.get(id)
            return floor === undefined
                ? undefined
                : readDungeonProfile(floor.map)
        },
        hazardCells: (id) => hazards.get(id),
        pointReport: (id) => proceduralFeatures.pointReports.get(id),
    }
    return {
        floors,
        collapseDefinitions: (
            id: string
        ): readonly DungeonCollapseDefinition[] => collapses.get(id) ?? [],
        spikeDefinitions: (id: string) => spikes.get(id) ?? [],
        dungeonEncounters,
    }
}

function collapsesByLocation(collapses: readonly DungeonCollapseDefinition[]) {
    const byLocation = new Map<string, DungeonCollapseDefinition[]>()
    for (const collapse of collapses) {
        const group = byLocation.get(collapse.locationId)
        if (group === undefined) {
            byLocation.set(collapse.locationId, [collapse])
        } else {
            group.push(collapse)
        }
    }
    return byLocation
}

function reserveDungeonHazards(
    floors: ReadonlyMap<string, DungeonFloor>,
    collapses: readonly DungeonCollapseDefinition[],
    spikes: ReadonlyMap<string, readonly DungeonSpikesDefinition[]>
): ReadonlyMap<string, ReadonlySet<number>> {
    const hazardCells = new Map<string, Set<number>>()
    const reserve = (id: string, cell: number) => {
        let cells = hazardCells.get(id)
        if (cells === undefined) {
            cells = new Set<number>()
            hazardCells.set(id, cells)
        }
        if (cells.has(cell)) {
            throw new Error(`Overlapping dungeon hazards on ${id}`)
        }
        cells.add(cell)
    }
    for (const collapse of collapses) {
        const { locationId, destinationLocationId, cell } = collapse
        const landing = validateCollapse(
            collapse,
            floors.get(locationId),
            floors.get(destinationLocationId)
        )
        reserve(locationId, cell)
        reserve(destinationLocationId, landing)
    }
    for (const [locationId, plates] of spikes) {
        const map = floors.get(locationId)?.map
        for (const plate of plates) {
            if (map === undefined || !validSpike(plate, locationId, map)) {
                throw new Error(
                    `Invalid dungeon spike placement on ${locationId}`
                )
            }
            reserve(locationId, plate.index)
        }
    }
    return hazardCells
}

function validateCollapse(
    collapse: DungeonCollapseDefinition,
    floor: DungeonFloor | undefined,
    lower: DungeonFloor | undefined
): number {
    const { id, locationId, cell, position, destination } = collapse
    const landing =
        lower === undefined ? undefined : floorCell(destination, lower.map)
    if (
        floor === undefined ||
        lower === undefined ||
        landing === undefined ||
        id !== hazardId(floor.map, locationId, 'collapse', cell) ||
        floor.definition.dungeonId !== lower.definition.dungeonId ||
        floor.definition.floor + 1 !== lower.definition.floor ||
        floorCell(position, floor.map) !== cell ||
        !isInteger(collapse.minimumWeightKg, 55, 75) ||
        collapse.holeGid !== dungeonHoleGid ||
        surfaceAt(floor.map, cell) !== collapse.surfaceGid
    ) {
        throw new Error(`Invalid collapsing floor placement on ${locationId}`)
    }
    return landing
}

function validSpike(
    plate: DungeonSpikesDefinition,
    locationId: string,
    map: TiledMap
): boolean {
    const { id, index, position, bounds, surfaceGid } = plate
    return (
        plate.locationId === locationId &&
        id === hazardId(map, locationId, 'spikes', index) &&
        floorCell(position, map) === index &&
        surfaceAt(map, index) === surfaceGid &&
        bounds.width === map.tilewidth &&
        bounds.height === map.tileheight &&
        bounds.x === position.x - bounds.width / 2 &&
        bounds.y === position.y - bounds.height / 2
    )
}

function hazardId(
    map: TiledMap,
    locationId: string,
    kind: 'collapse' | 'spikes',
    cell: number
): string {
    const prefix = `${locationId}:${kind}`
    return readDungeonProfile(map) === undefined
        ? prefix
        : `${prefix}:${String(cell)}`
}

function surfaceAt(map: TiledMap, index: number): number | undefined {
    const gid = map.layers.find(({ name }) => name === 'Footstep surfaces')
        ?.data?.[index]
    return gid !== undefined && gid > 0 ? gid : undefined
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

function isInteger(value: number, min: number, max: number): boolean {
    return Number.isSafeInteger(value) && value >= min && value <= max
}
