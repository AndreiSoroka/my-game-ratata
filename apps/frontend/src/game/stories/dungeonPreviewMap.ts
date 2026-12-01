import {
    CENTER_LOCATION_ID,
    DEBUG_PROCEDURAL_CAVE_ID,
    type DungeonRevealSnapshot,
    REGION_NAME,
    type Vector2,
    type WorldObjectSnapshot,
} from '@my-game-ratata/contracts'

import {
    addAlternateDungeonStairs,
    addDungeonShortcutStairs,
    generateDungeonCollapses,
} from '../../../../../scripts/generate-dungeon-collapses.mjs'
import {
    type DungeonDefinition,
    generateDungeonFloors,
    generateDungeonMap,
    maximumDungeonFloorCount,
} from '../../../../../scripts/generate-dungeons.mjs'
import type { TiledLandmark } from '../runtime/mapLandmarks'
import { loadRenderedTiledMap, type RenderedTiledMap, type TiledMap } from '../runtime/tiledMap'

export interface DungeonPreviewParameters {
    seed: string
    size: DungeonDefinition['size']
    depth: number
    floor: number
    maximumRooms: boolean
    revealSecrets: boolean
    doorsOpen: boolean
}

export interface DungeonPreviewMap {
    map: RenderedTiledMap
    doors: WorldObjectSnapshot[]
    reveals: DungeonRevealSnapshot[]
    entry: Vector2
    roomCount: number
    floor: number
    depth: number
}

export async function loadDungeonPreview(
    options: DungeonPreviewParameters
): Promise<DungeonPreviewMap> {
    const depth = floorNumber(options.depth, maximumDungeonFloorCount)
    const floor = floorNumber(options.floor, depth)
    const definition: DungeonDefinition = {
        id: DEBUG_PROCEDURAL_CAVE_ID,
        name: 'Сгенерированное подземелье',
        size: options.size,
        surfaceLocationId: CENTER_LOCATION_ID,
        dangerLevel: 0,
        towerVariant: 0,
        floorCount: depth,
        ...(options.maximumRooms ? { useMaximumRooms: true } : {}),
    }
    const floors = generateDungeonFloors(definition).map((definition) => ({
        id: definition.id,
        map: generateDungeonMap(definition, options.seed, REGION_NAME) as TiledMap,
    }))
    const collapses = generateDungeonCollapses(floors, options.seed) as Parameters<
        typeof addAlternateDungeonStairs
    >[2]
    addAlternateDungeonStairs(floors, options.seed, collapses)
    addDungeonShortcutStairs(floors, options.seed, collapses)

    const { id, map: source } = floors[floor - 1]!
    const asset = URL.createObjectURL(
        new Blob([JSON.stringify(source)], { type: 'application/json' })
    )
    try {
        const map = await loadRenderedTiledMap('/game/map', `${id}.json`, asset)
        const rooms = objects(source, 'Dungeon rooms')
        return {
            map,
            floor,
            depth,
            roomCount: rooms.length,
            entry: previewStart(source, rooms[0]!),
            doors: objects(source, 'World interactions').flatMap((door) =>
                readDoor(door, options.doorsOpen)
            ),
            reveals: options.revealSecrets ? secretPatches(source) : [],
        }
    } finally {
        URL.revokeObjectURL(asset)
    }
}

function floorNumber(value: number, maximum: number): number {
    return Number.isFinite(value) ? Math.min(maximum, Math.max(1, Math.trunc(value))) : 1
}

function objects(map: TiledMap, name: string): TiledLandmark[] {
    return map.layers.find((layer) => layer.name === name)?.objects ?? []
}

function property(object: TiledLandmark | undefined, name: string): unknown {
    return object?.properties?.find((property) => property.name === name)?.value
}

function previewStart(map: TiledMap, room: TiledLandmark): Vector2 {
    // Start the lighting preview inside a room, with several usable approaches.
    const column =
        Math.floor(room.x / map.tilewidth) +
        Math.min(2, Math.floor((room.width ?? 0) / (map.tilewidth * 2)))
    const row =
        Math.floor(room.y / map.tileheight) +
        Math.min(2, Math.floor((room.height ?? 0) / (map.tileheight * 2)))
    const collision = map.layers.find(({ name }) => name === 'Collision')?.data
    if (collision?.[row * map.width + column] === 0)
        return { x: (column + 0.5) * map.tilewidth, y: (row + 0.5) * map.tileheight }

    const entry = objects(map, 'Dungeon passages')[0]
    const x = property(entry, 'arrivalX')
    const y = property(entry, 'arrivalY')
    if (typeof x === 'number' && typeof y === 'number') return { x, y }
    throw new Error('В подземелье отсутствует точка входа')
}

function readDoor(door: TiledLandmark, open: boolean): WorldObjectSnapshot[] {
    const id = property(door, 'interactionId')
    const state = property(door, 'doorState')
    if (
        door.type !== 'door' ||
        typeof id !== 'string' ||
        (state !== 'open' && state !== 'closed' && state !== 'locked')
    )
        return []
    const { x, y, width = 16, height = 16 } = door
    return [
        {
            id,
            kind: 'door',
            door: { state: open ? 'open' : state },
            bounds: { x, y, width, height },
            position: { x, y },
            depleted: false,
        },
    ]
}

function secretPatches(map: TiledMap): DungeonRevealSnapshot[] {
    return objects(map, 'Dungeon secrets').flatMap((secret) => {
        const id = property(secret, 'id')
        const tiles = property(secret, 'tiles')
        if (typeof id !== 'string' || typeof tiles !== 'string') return []
        return [{ id, cells: JSON.parse(tiles) as DungeonRevealSnapshot['cells'] }]
    })
}
