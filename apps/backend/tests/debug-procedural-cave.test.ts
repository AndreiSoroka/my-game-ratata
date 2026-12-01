import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    DEBUG_PROCEDURAL_CAVE_ID,
    REGION_NAME,
} from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { debugDungeonDefinitions } from '../../../scripts/generate-debug-dungeons.mjs'
import { buildDungeonFloorMaps } from '../src/game/dungeonCollapseData'
import { readTiledMap } from '../src/game/navigationGrid'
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
        expect(debug.spikeDefinition(id)).toEqual(ordinary.spikeDefinition(id))
    }
    expect(debug.collapseDefinitions('dungeon-debug-deep')).toHaveLength(1)
    expect(debug.spikeDefinition('dungeon-debug-shallow')).toBeDefined()
    expect(debug.spikeDefinition('dungeon-debug-deep')).toBeUndefined()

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

it('draws both sides of the chamber walls and joins them to the south cap', () => {
    const maps = new WorldMaps({ profile: 'debug', seed: 'ratata-debug' })
    const asset = maps.asset(maps.epoch, DEBUG_PROCEDURAL_CAVE_ID)
    assert(asset !== undefined)
    const map = readTiledMap(JSON.parse(asset.body))
    const chamber = map.layers.find(({ name }) => name === 'Dungeon chambers')
        ?.objects?.[0]
    const walls = map.layers.find(({ name }) => name === 'Dungeon walls')?.data
    const collision = map.layers.find(({ name }) => name === 'Collision')?.data
    assert(
        chamber !== undefined && walls !== undefined && collision !== undefined
    )

    const left = chamber.x / map.tilewidth - 1
    const right = (chamber.x + chamber.width) / map.tilewidth
    const top = chamber.y / map.tileheight
    const base = (chamber.y + chamber.height) / map.tileheight - 1
    for (let row = top; row <= base; row++) {
        for (const column of [left, right]) {
            const cell = row * map.width + column
            expect(collision.slice(cell - 1, cell + 2)).toEqual([0, 1, 0])
            expect(walls[cell]).toBe(row === base ? 3176 : 3175)
        }
    }
})
