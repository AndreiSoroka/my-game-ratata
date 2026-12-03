import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    DEBUG_PROCEDURAL_CAVE_ID,
    DUNGEON_MASONRY,
    DUNGEON_MASONRY_RAIL_TO_CAP,
    DUNGEON_MASONRY_SOURCE,
    REGION_NAME,
} from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { debugDungeonDefinitions } from '../../../scripts/generate-debug-dungeons.mjs'
import { dungeonProfileBudgets } from '../../../scripts/generate-dungeons.mjs'
import { buildDungeonFloorMaps } from '../src/game/dungeonCollapseData'
import { readTiledMap } from '../src/game/navigationGrid'
import { findPath } from '../src/game/pathfinding'
import { WorldLocations } from '../src/game/worldLocations'
import { WorldMaps } from '../src/game/worldMaps'

it('runs the regular cave features and seed-based loot on the fifth debug cave', () => {
    const seed = 'ratata-debug'
    const cave = debugDungeonDefinitions(CENTER_LOCATION_ID).find(
        ({ id }) => id === DEBUG_PROCEDURAL_CAVE_ID
    )
    assert(cave !== undefined)
    const ordinary = buildDungeonFloorMaps([cave], seed, REGION_NAME, false)
    const debug = buildDungeonFloorMaps(
        debugDungeonDefinitions(CENTER_LOCATION_ID),
        seed,
        REGION_NAME,
        true
    )
    expect(
        debug.floors.filter(
            ({ definition }) => definition.dungeonId === cave.id
        )
    ).toEqual(ordinary.floors)
    expect(ordinary.floors).toHaveLength(5)
    for (const { id } of ordinary.floors) {
        expect(debug.collapseDefinitions(id)).toEqual(
            ordinary.collapseDefinitions(id)
        )
        expect(debug.spikeDefinitions(id)).toEqual(
            ordinary.spikeDefinitions(id)
        )
    }
    expect(debug.collapseDefinitions('dungeon-debug-deep')).toHaveLength(1)
    expect(debug.spikeDefinitions('dungeon-debug-shallow')).toHaveLength(1)
    expect(debug.spikeDefinitions('dungeon-debug-deep')).toHaveLength(0)

    const maps = new WorldMaps({ profile: 'debug', seed })
    const center = maps.navigation(CENTER_LOCATION_ID)
    const world = new WorldLocations(center, undefined, maps)
    const restarted = new WorldLocations(center, undefined, maps)
    const entrance = center.grid.dungeonPassages?.at(-1)
    expect(entrance).toMatchObject({
        destinationLocationId: cave.id,
        position: { x: 584, y: 56 },
    })
    for (const { id } of ordinary.floors) {
        const { inventory, navigation } = world.get(id)
        expect(navigation.grid.dungeonSkeletons?.length).toBeGreaterThan(0)
        expect(navigation.grid.doors?.length).toBeGreaterThan(0)
        const asset = maps.asset(maps.epoch, id)
        expect(asset?.body).toBeDefined()
        expect(asset?.body).not.toContain('generationSeed')
        expect(asset?.body).not.toContain('dungeonProfile')
        const loot =
            inventory.containers.ritualChest('chest_forest_1')?.contents
        const restartedLoot = restarted
            .get(id)
            .inventory.containers.ritualChest('chest_forest_1')?.contents
        assert(loot !== undefined && restartedLoot !== undefined)
        expect(loot.map(({ itemId }) => itemId)).toEqual(
            restartedLoot.map(({ itemId }) => itemId)
        )
    }
})

it.each(['ratata-debug', 'dungeon-9', 'deep-spikes-a'])(
    'fills the profile hazard budget and preserves routes for seed %s',
    (seed) => {
        const maps = new WorldMaps({ profile: 'debug', seed })
        const world = new WorldLocations(
            maps.navigation(CENTER_LOCATION_ID),
            undefined,
            maps
        )
        const floors = maps.dungeons.filter(
            ({ dungeonId }) => dungeonId === DEBUG_PROCEDURAL_CAVE_ID
        )
        expect(
            floors.some(({ id }) => maps.collapseDefinitions(id).length > 1)
        ).toBe(true)
        const deepest = floors.at(-1)
        assert(deepest !== undefined)
        expect(maps.collapseDefinitions(deepest.id)).toHaveLength(0)
        for (const { id, dungeonSize } of floors) {
            const plates = maps.spikeDefinitions(id)
            const collapses = maps.collapseDefinitions(id)
            const profile = maps.dungeonEncounters.profile(id)
            assert(profile !== undefined)
            const budget = dungeonProfileBudgets(profile, dungeonSize)
            expect(collapses.length).toBeLessThanOrEqual(budget.collapses)
            expect(plates).toHaveLength(
                budget.spikes + budget.collapses - collapses.length
            )
            const { navigation, inventory } = world.get(id)
            const { width, dungeonPassages, doors } = navigation.grid
            const reserved = maps.dungeonEncounters.hazardCells(id)
            assert(dungeonPassages !== undefined && reserved !== undefined)
            expect(new Set(plates.map(({ id }) => id)).size).toBe(plates.length)
            const asset = maps.asset(maps.epoch, id)
            assert(asset !== undefined)
            for (const {
                id: collapseId,
                cell,
                destinationLocationId,
                destination,
            } of collapses) {
                expect(asset.body).not.toContain(collapseId)
                expect(reserved.has(cell)).toBe(true)
                const lower = world.get(destinationLocationId).navigation
                const landing = lower.worldToTile(destination)
                expect(
                    lower.grid.dungeonHazardCells?.has(
                        landing.y * lower.grid.width + landing.x
                    )
                ).toBe(true)
            }
            for (const { id: plateId, index, position } of plates) {
                expect(asset.body).not.toContain(plateId)
                expect(
                    navigation.isSolidTile(navigation.worldToTile(position))
                ).toBe(false)
                expect(reserved.has(index)).toBe(true)
            }
            for (const position of [
                ...(navigation.grid.dungeonSkeletons ?? []),
                ...(navigation.grid.dungeonFatZombies ?? []),
            ]) {
                const tile = navigation.worldToTile(position)
                expect(reserved.has(tile.y * width + tile.x)).toBe(false)
            }
            for (const { bounds, position } of inventory.snapshotChests(0)) {
                const cells = navigation.cellsInBounds(
                    bounds ?? { ...position, width: 1, height: 1 }
                )
                expect(cells.every((cell) => !reserved.has(cell))).toBe(true)
            }
            for (const { id: doorId } of doors ?? []) {
                navigation.setDoorState(doorId, 'open')
            }
            const blocked = new Set([
                ...plates.map(({ index }) => index),
                ...collapses.map(({ cell }) => cell),
            ])
            const [entrance] = dungeonPassages
            assert(entrance !== undefined)
            const start = navigation.worldToTile(entrance.arrival)
            for (const passage of dungeonPassages) {
                const path = findPath(
                    navigation.grid,
                    start,
                    navigation.worldToTile(passage.arrival),
                    ({ x, y }) => !blocked.has(y * width + x)
                )
                expect(path.length, `${id}:${passage.id}`).toBeGreaterThan(0)
            }
        }
    }
)

it('gives both sides of the chamber walls the same rails and mirrored joints', () => {
    const maps = new WorldMaps({ profile: 'debug', seed: 'ratata-debug' })
    const asset = maps.asset(maps.epoch, DEBUG_PROCEDURAL_CAVE_ID)
    assert(asset !== undefined)
    const raw = JSON.parse(asset.body) as {
        tilesets: Array<{ source: string; firstgid: number }>
    }
    const wallTiles = raw.tilesets.find(
        ({ source }) => source === DUNGEON_MASONRY_SOURCE
    )
    const map = readTiledMap(raw)
    const chamber = map.layers.find(({ name }) => name === 'Dungeon chambers')
        ?.objects?.[0]
    const walls = map.layers.find(({ name }) => name === 'Dungeon walls')?.data
    const collision = map.layers.find(({ name }) => name === 'Collision')?.data
    assert(
        chamber !== undefined &&
            walls !== undefined &&
            collision !== undefined &&
            wallTiles !== undefined
    )

    const left = chamber.x / map.tilewidth - 1
    const right = (chamber.x + chamber.width) / map.tilewidth
    const top = chamber.y / map.tileheight
    const base = (chamber.y + chamber.height) / map.tileheight - 1
    const {
        horizontal,
        west,
        east,
        southEast,
        southWest,
        northEast,
        northWest,
    } = DUNGEON_MASONRY
    for (const [column, outside, topReturn, lowerReturn] of [
        [left, west, southEast, northEast],
        [right, east, southWest, northWest],
    ] as const) {
        for (let row = top; row <= base; row++) {
            const cell = row * map.width + column
            expect(collision.slice(cell - 1, cell + 2)).toEqual([0, 1, 0])
            expect(walls[cell]).toBe(wallTiles.firstgid + (west | east))
        }
        for (const [row, returnPiece] of [
            [top - 1, topReturn],
            [base + 1, lowerReturn],
        ] as const) {
            const corner = row * map.width + column
            expect(collision[corner]).toBe(1)
            const tile = (walls[corner] ?? 0) - wallTiles.firstgid
            expect(tile & (DUNGEON_MASONRY_RAIL_TO_CAP - 1)).toBe(
                horizontal | outside | returnPiece
            )
        }
    }
})
