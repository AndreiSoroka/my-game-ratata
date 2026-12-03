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
import {
    dungeonProfileBudgets,
    readDungeonFloorSize,
} from '../../../scripts/generate-dungeons.mjs'
import type { GameCharacter } from '../src/game/character'
import { CompanionService } from '../src/game/companions'
import { buildDungeonFloorMaps } from '../src/game/dungeonCollapseData'
import { readTiledMap } from '../src/game/navigationGrid'
import { findPath } from '../src/game/pathfinding'
import { bindDungeonSecretGuards } from '../src/game/roomDungeonSecrets'
import { spawnRoomCharacters } from '../src/game/roomSpawns'
import { WorldLocations } from '../src/game/worldLocations'
import { WorldMaps } from '../src/game/worldMaps'
import { createLocationEnemies } from '../src/game/worldSpawns'
import { chestHero } from './chestTestHelpers'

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
        expect(debug.dungeonEncounters.pointReport(id)).toEqual(
            ordinary.dungeonEncounters.pointReport(id)
        )
    }
    expect(debug.collapseDefinitions('dungeon-debug-deep')).toHaveLength(1)
    expect(debug.spikeDefinitions('dungeon-debug-shallow')).toHaveLength(1)
    expect(debug.spikeDefinitions('dungeon-debug-deep')).toHaveLength(0)
    expect(
        debug.dungeonEncounters.pointReport('dungeon-debug-deep')
    ).toBeUndefined()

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
        const { inventory, navigation, dungeonPointReport } = world.get(id)
        expect(navigation.grid.dungeonSkeletons?.length).toBeGreaterThan(0)
        expect(navigation.grid.doors?.length).toBeGreaterThan(0)
        const asset = maps.asset(maps.epoch, id)
        expect(asset?.body).toBeDefined()
        expect(asset?.body).not.toContain('generationSeed')
        expect(asset?.body).not.toContain('dungeonProfile')
        expect(asset?.body).not.toContain('bonusPoints')
        const report = maps.dungeonEncounters.pointReport(id)
        assert(report !== undefined)
        expect(dungeonPointReport).toEqual({
            ...report,
            unassignedBonusPoints: report.bonusPoints,
        })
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

it('uses actual floor capacity for encounters while preserving the cave tier for its skeletons', () => {
    const seed = 'ratata-debug'
    const maps = new WorldMaps({ profile: 'debug', seed })
    const world = new WorldLocations(
        maps.navigation(CENTER_LOCATION_ID),
        undefined,
        maps
    )
    const skeletonBonus = [0, 0, 1, 1, 2]
    const zombieLimits = { small: 1, medium: 2, large: 3 }
    let smallerFloors = 0
    for (const { id, floor, dungeonSize } of maps.dungeons) {
        const { description, navigation, dungeonPointReport } = world.get(id)
        if (description.dungeonId !== DEBUG_PROCEDURAL_CAVE_ID) {
            continue
        }
        const size = floorSize(maps, id)
        assert(size !== undefined && dungeonPointReport !== undefined)
        const profile = maps.dungeonEncounters.profile(id)
        assert(profile !== undefined)
        const budgets = dungeonProfileBudgets(profile, size)
        const skeletons = budgets.skeletons + (skeletonBonus[floor - 1] ?? 0)
        const extraZombies = profile === 'mixed' && floor >= 2
        expect(dungeonPointReport.trapPoints).toBe(
            budgets.spikes + budgets.collapses
        )
        expect(dungeonPointReport.mobPoints).toBeGreaterThanOrEqual(
            skeletons + Number(extraZombies)
        )
        expect(dungeonPointReport.mobPoints).toBeLessThanOrEqual(
            skeletons + (extraZombies ? zombieLimits[size] : 0)
        )
        expect(dungeonSize).toBe('large')
        expect(description.dungeonSize).toBe('large')
        if (size === dungeonSize) {
            continue
        }
        smallerFloors++
        const enemies = createLocationEnemies(navigation, description, seed)
        const ordinarySkeletons = enemies
            .map(({ character }) => character)
            .filter(({ archetype }) => archetype === 'skeleton')
        expect(ordinarySkeletons.length).toBeGreaterThan(0)
        for (const skeleton of ordinarySkeletons) {
            expectLargeCaveSkeleton(skeleton)
        }
    }
    expect(smallerFloors).toBeGreaterThan(0)
})

it('releases all authored guards at the base cave tier on a smaller floor', () => {
    const maps = new WorldMaps({ profile: 'debug', seed: 'alternate-test' })
    const world = new WorldLocations(
        maps.navigation(CENTER_LOCATION_ID),
        undefined,
        maps
    )
    const guarded = maps.dungeons.find(
        ({ id, dungeonId, dungeonSize }) =>
            dungeonId === DEBUG_PROCEDURAL_CAVE_ID &&
            floorSize(maps, id) !== dungeonSize &&
            maps
                .secretDefinitions(id)
                ?.some(({ reward }) => reward !== undefined) === true
    )
    assert(
        guarded !== undefined,
        'The fixture includes a smaller guarded floor'
    )
    const { secrets } = world.get(guarded.id)
    assert(secrets !== undefined)
    const characters = new Map<string, GameCharacter>()
    bindDungeonSecretGuards(world, {
        characters,
        controllers: new Map(),
        companions: new CompanionService(),
        now: () => 10_000,
        onRegistered: () => undefined,
    })
    while (secrets.closedWall !== undefined) {
        expect(secrets.damage(secrets.closedWall.id, 1)).toBe(true)
    }
    expect(characters.size).toBe(2)
    for (const guard of characters.values()) {
        expect(guard.locationId).toBe(guarded.id)
        expectLargeCaveSkeleton(guard)
    }
})

it('resolves a collapse into the local coordinates of a differently sized floor', () => {
    const maps = new WorldMaps({ profile: 'debug', seed: 'deep-spikes-a' })
    const world = new WorldLocations(
        maps.navigation(CENTER_LOCATION_ID),
        undefined,
        maps
    )
    const collapse = maps.dungeons
        .filter(({ dungeonId }) => dungeonId === DEBUG_PROCEDURAL_CAVE_ID)
        .flatMap(({ id }) => world.get(id).collapses ?? [])
        .find(
            ({ definition: { locationId, destinationLocationId } }) =>
                floorSize(maps, locationId) !==
                floorSize(maps, destinationLocationId)
        )
    assert(collapse !== undefined, 'The fixture includes a mixed-size collapse')
    const { position, locationId, destination, destinationLocationId } =
        collapse.definition
    const traveler = chestHero('Mixed-size fall', position)
    traveler.locationId = locationId
    const events = collapse.resolveMovement(traveler, [], false, {
        world,
        characters: new Map([[traveler.id, traveler]]),
        now: 10_000,
    })
    expect(events?.some(({ kind }) => kind === 'dungeon_fall')).toBe(true)
    expect(traveler).toMatchObject({
        alive: true,
        locationId: destinationLocationId,
        position: destination,
    })
    const lower = world.get(destinationLocationId).navigation
    const landing = lower.worldToTile(destination)
    expect(lower.isSolidTile(landing)).toBe(false)
    expect(
        lower.grid.dungeonHazardCells?.has(
            landing.y * lower.grid.width + landing.x
        )
    ).toBe(true)
})

function floorSize(maps: WorldMaps, id: string) {
    const asset = maps.asset(maps.epoch, id)
    assert(asset !== undefined)
    return readDungeonFloorSize(readTiledMap(JSON.parse(asset.body)))
}

function expectLargeCaveSkeleton(actor: GameCharacter) {
    expect(actor.progression.masteries).toMatchObject({
        undead: { level: 28 },
        blade: { level: 22 },
    })
    expect(actor.progression.constellations.opened).toContain(
        'undead.shatter_guard'
    )
}

it.each(['ratata-debug', 'dungeon-9', 'deep-spikes-a'])(
    'reports actual encounter spending and preserves routes for seed %s',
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
        for (const { id, floor } of floors) {
            const plates = maps.spikeDefinitions(id)
            const collapses = maps.collapseDefinitions(id)
            const report = maps.dungeonEncounters.pointReport(id)
            assert(report !== undefined)
            expect(report.trapYieldPercent).toBe(100 + (floor - 1) * 15)
            expect(report.placedTraps).toBe(plates.length + collapses.length)
            expect(report.placedTraps).toBeLessThanOrEqual(report.targetTraps)
            expect(report.spentTrapPoints + report.unusedTrapPoints).toBe(
                report.trapPoints
            )
            expect(report.bonusPoints).toBe(
                report.unusedMobPoints + report.unusedTrapPoints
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
            const enemies = [
                ...(navigation.grid.dungeonSkeletons ?? []),
                ...(navigation.grid.dungeonFatZombies ?? []),
            ]
            expect(enemies).toHaveLength(report.spentMobPoints)
            for (const position of enemies) {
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

it('spends the cramped floor’s unused points when spawning its only skeleton', () => {
    const seed = 'wall-stairs-100'
    const id = 'dungeon-small-floor-2'
    const maps = new WorldMaps({ seed })
    const center = maps.navigation(CENTER_LOCATION_ID)
    const world = new WorldLocations(center, undefined, maps)
    const floor = world.get(id)
    const report = floor.dungeonPointReport
    assert(report !== undefined)
    const { bonusPoints, unusedTrapPoints } = report
    expect(unusedTrapPoints).toBeGreaterThan(0)
    expect(bonusPoints).toBe(unusedTrapPoints)
    expect(report).toMatchObject({
        mobPoints: 1,
        spentMobPoints: 1,
        unassignedBonusPoints: bonusPoints,
    })
    const [baseline] = createLocationEnemies(
        floor.navigation,
        floor.description,
        seed
    )
    assert(baseline !== undefined)
    const characters = new Map<string, GameCharacter>()
    spawnRoomCharacters(
        world,
        center,
        characters,
        new Map(),
        new CompanionService(),
        undefined,
        undefined,
        undefined,
        seed
    )
    const enemy = characters.get(baseline.character.id)
    assert(enemy !== undefined)
    expect(enemy.progression.constellations.opened.size).toBe(
        baseline.character.progression.constellations.opened.size + bonusPoints
    )
    expect(report.unassignedBonusPoints).toBe(0)
    expect(maps.dungeonEncounters.pointReport(id)).not.toHaveProperty(
        'unassignedBonusPoints'
    )
})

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
