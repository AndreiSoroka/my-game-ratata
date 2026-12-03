import { GENERATED_NPC_NAMES } from '../contracts/src/npcNames.ts'
import {
    fatZombieRoll,
    readDungeonFloorPointPlan,
    seededRoll,
    tiledProperty,
} from './generate-dungeon-encounters.mjs'
import {
    dungeonSpawnClearance,
    separated,
    skeletonSpawnPoints,
} from './generate-dungeon-spawns.mjs'
import { fatZombieSpawnPoints } from './generate-dungeons-zombies.mjs'

/** Place the entrance population or reserve one deeper spawn before hazards. */
export function reserveDungeonFloorMobs(map, seed) {
    const plan = readDungeonFloorPointPlan(map, seed)
    const floor = tiledProperty(map, 'dungeonFloor')
    const sites = spawnSites(map)
    const skeletons = addSkeletons(
        map,
        seed,
        sites,
        floor === 1 ? plan.skeletons : Math.min(1, plan.skeletons)
    )
    if (skeletons === 0 && plan.fatZombies > 0) {
        addFatZombies(map, seed, sites, 1)
    }
}

/** Search the finalized geometry again once stairs and hazards have been placed. */
export function completeDungeonFloorMobs(map, seed, plan, hazardCells) {
    const spawns = objects(map, 'Dungeon spawns')
    if (tiledProperty(map, 'dungeonFloor') > 1) {
        const sites = spawnSites(map, hazardCells)
        const zombies = spawns.filter(
            ({ type }) => type === 'fat_zombie'
        ).length
        const skeletons = spawns.length - zombies
        addFatZombies(map, seed, sites, plan.fatZombies - zombies)
        addSkeletons(map, seed, sites, plan.skeletons - skeletons)
    }
    return spawns.length
}

const layer = (map, name) => map.layers.find((entry) => entry.name === name)
const objects = (map, name) => layer(map, name)?.objects ?? []

function spawnSites(map, hazardCells = []) {
    const { width, tilewidth: tileSize } = map
    const cell = (x, y) => y * width + x
    const rooms = objects(map, 'Dungeon rooms').map((room) => ({
        x: room.x / tileSize,
        y: room.y / tileSize,
        width: room.width / tileSize,
        height: room.height / tileSize,
    }))
    const passages = objects(map, 'Dungeon passages')
    const reserved = new Set(hazardCells)
    const entrances = []
    for (const passage of passages) {
        const arrival = {
            x: tiledProperty(passage, 'arrivalX'),
            y: tiledProperty(passage, 'arrivalY'),
        }
        if (tiledProperty(passage, 'alternate') !== true) {
            entrances.push(arrival)
            continue
        }
        for (const point of [passage, arrival]) {
            const x = Math.floor(point.x / tileSize)
            const y = Math.floor(point.y / tileSize)
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++)
                    reserved.add(cell(x + dx, y + dy))
        }
    }
    const clear = dungeonSpawnClearance({
        entrances,
        secretEntry: objects(map, 'Dungeon secrets')[0],
        grid: { at: cell, solid: layer(map, 'Collision').data },
        floor: layer(map, 'Stone floor').data,
        furnishings: layer(map, 'Exit arch and wall torches').data,
        columns: objects(map, 'Depth props'),
        doors: objects(map, 'World interactions').filter(
            ({ type }) => type === 'door'
        ),
        tileSize,
    })
    return {
        rooms,
        tileSize,
        clear: (point) =>
            !reserved.has(
                cell(
                    Math.floor(point.x / tileSize),
                    Math.floor(point.y / tileSize)
                )
            ) && clear(point),
    }
}

function addSkeletons(map, seed, { rooms, tileSize, clear }, count) {
    if (count === 0) return 0
    const existing = objects(map, 'Dungeon spawns')
    const dungeonId = tiledProperty(map, 'dungeonId')
    const floor = tiledProperty(map, 'dungeonFloor')
    const positions = skeletonSpawnPoints({
        rooms,
        tileSize,
        count,
        clear: (point) =>
            clear(point) && separated(point, existing, tileSize * 2),
        roll: seededRoll(`${seed}:${dungeonId}:${floor}:skeleton-spawns`),
    })
    return addSpawnObjects(
        map,
        positions,
        'skeleton',
        GENERATED_NPC_NAMES.skeleton[0]
    )
}

function addFatZombies(map, seed, { rooms, tileSize, clear }, count) {
    if (count === 0) return 0
    const existing = objects(map, 'Dungeon spawns')
    const zombies = existing.filter(({ type }) => type === 'fat_zombie')
    const positions = fatZombieSpawnPoints({
        rooms,
        tileSize,
        count,
        clear,
        existing,
        zombies,
        roll: fatZombieRoll(map, seed).roll,
    })
    return addSpawnObjects(
        map,
        positions,
        'fat_zombie',
        GENERATED_NPC_NAMES.fatZombie[0]
    )
}

function addSpawnObjects(map, positions, type, name) {
    const spawns = objects(map, 'Dungeon spawns')
    for (const { x, y } of positions) {
        spawns.push({
            id: map.nextobjectid++,
            name,
            type,
            x,
            y,
            width: 0,
            height: 0,
            rotation: 0,
            visible: true,
            point: true,
            properties: [],
        })
    }
    return positions.length
}
