import { DEBUG_COMBAT_CAVE_ID, type Vector2 } from '@my-game-ratata/contracts'

import type { EncounterMapObject } from './encounterData'
import type { TiledMap } from './navigationGrid'
import type { WorldObjectDefinition } from './worldObjectData'

export interface DebugCombatSpawns {
    skeleton: Vector2
    fatZombie: Vector2
    slime: Vector2
    unarmedSkeleton: Vector2
}

export interface DungeonSpawnData {
    debugCombatSpawns?: DebugCombatSpawns
    dungeonSkeletons?: readonly Vector2[]
    dungeonFatZombies?: readonly Vector2[]
    dungeonSprings?: ReadonlyArray<Pick<WorldObjectDefinition, 'id' | 'bounds'>>
}

export function readDungeonSpawns(
    spawns: readonly EncounterMapObject[],
    map: TiledMap,
    mapId: string,
    dungeon: boolean
): DungeonSpawnData {
    if (mapId === DEBUG_COMBAT_CAVE_ID) {
        return {
            debugCombatSpawns: readDebugCombatSpawns(
                spawns,
                map,
                mapId,
                dungeon
            ),
        }
    }
    const skeletons: Vector2[] = []
    const fatZombies: Vector2[] = []
    const spawnTiles = new Set<number>()
    const deepDungeon = dungeon && allowsFatZombies(map)
    for (const object of spawns) {
        const group =
            object.type === 'skeleton'
                ? skeletons
                : object.type === 'fat_zombie' && deepDungeon
                  ? fatZombies
                  : undefined
        if (group === undefined) {
            throw new Error(`Invalid dungeon enemy on ${mapId}`)
        }
        group.push(readDungeonSpawnPosition(object, map, mapId, spawnTiles))
    }
    return {
        ...(skeletons.length === 0 ? {} : { dungeonSkeletons: skeletons }),
        ...(fatZombies.length === 0 ? {} : { dungeonFatZombies: fatZombies }),
    }
}

function readDebugCombatSpawns(
    spawns: readonly EncounterMapObject[],
    map: TiledMap,
    mapId: string,
    dungeon: boolean
): DebugCombatSpawns {
    const [skeleton, fatZombie, slime, unarmedSkeleton] = spawns
    if (
        !dungeon ||
        spawns.length !== 4 ||
        skeleton?.type !== 'skeleton' ||
        fatZombie?.type !== 'fat_zombie' ||
        slime?.type !== 'slime' ||
        unarmedSkeleton?.type !== 'unarmed_skeleton'
    ) {
        throw new Error(`Invalid dungeon enemy on ${mapId}`)
    }
    const tiles = new Set<number>()
    const read = (object: EncounterMapObject) => {
        const position = readDungeonSpawnPosition(object, map, mapId, tiles)
        if (
            position.x % map.tilewidth !== map.tilewidth / 2 ||
            position.y % map.tileheight !== map.tileheight / 2
        ) {
            throw new Error(`Invalid dungeon spawn tile center on ${mapId}`)
        }
        return position
    }
    return {
        skeleton: read(skeleton),
        fatZombie: read(fatZombie),
        slime: read(slime),
        unarmedSkeleton: read(unarmedSkeleton),
    }
}

function readDungeonSpawnPosition(
    { x, y }: EncounterMapObject,
    map: TiledMap,
    mapId: string,
    spawnTiles: Set<number>
): Vector2 {
    const position = { x, y }
    if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        x < 0 ||
        y < 0 ||
        x >= map.width * map.tilewidth ||
        y >= map.height * map.tileheight
    ) {
        throw new Error(`Invalid dungeon enemy on ${mapId}`)
    }
    const tile =
        Math.floor(x / map.tilewidth) +
        Math.floor(y / map.tileheight) * map.width
    if (spawnTiles.has(tile)) {
        throw new Error(`Duplicate dungeon spawn tile on ${mapId}`)
    }
    spawnTiles.add(tile)
    return position
}

function allowsFatZombies(map: TiledMap): boolean {
    const floor = map.properties?.find(
        ({ name }) => name === 'dungeonFloor'
    )?.value
    return (
        typeof floor === 'number' &&
        Number.isInteger(floor) &&
        floor >= 2 &&
        floor <= 5
    )
}
