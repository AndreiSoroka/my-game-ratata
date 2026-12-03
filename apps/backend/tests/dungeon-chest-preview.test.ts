import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    DEBUG_PROCEDURAL_CAVE_ID,
    REGION_NAME,
    WORLD_LOCATION_DEFINITIONS,
} from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { debugDungeonDefinitions } from '../../../scripts/generate-debug-dungeons.mjs'
import { dungeonChestSpawns } from '../../../scripts/generate-dungeon-chests.mjs'
import { generateDungeonFloorFeatures } from '../../../scripts/generate-dungeon-features.mjs'
import {
    generateDungeonFloors,
    generateDungeonMap,
    generateDungeonRegion,
} from '../../../scripts/generate-dungeons.mjs'
import { WorldLocations } from '../src/game/worldLocations'
import { WorldMaps } from '../src/game/worldMaps'

it.each([
    { seed: 'dungeon-9', profile: 'standard', caveId: 'dungeon-small' },
    { seed: 'dungeon-832', profile: 'standard', caveId: 'dungeon-small' },
    { seed: 'dungeon-832', profile: 'standard', caveId: 'dungeon-medium-1' },
    {
        seed: 'ratata-debug',
        profile: 'debug',
        caveId: DEBUG_PROCEDURAL_CAVE_ID,
    },
] as const)(
    'matches the live initial chests on every $caveId floor for $seed',
    ({ seed, profile, caveId }) => {
        const dungeons =
            profile === 'debug'
                ? debugDungeonDefinitions(CENTER_LOCATION_ID)
                : generateDungeonRegion(seed, WORLD_LOCATION_DEFINITIONS)
        const definition = dungeons.find(({ id }) => id === caveId)
        assert(definition !== undefined)
        const maps = new WorldMaps({ profile, seed })
        const world = new WorldLocations(
            maps.navigation(CENTER_LOCATION_ID),
            undefined,
            maps
        )
        const floors = generateDungeonFloors(definition, { seed }).map(
            (floor) => ({
                id: floor.id,
                map: generateDungeonMap(floor, seed, REGION_NAME),
            })
        )
        const features = generateDungeonFloorFeatures(floors, seed)

        for (const { id, map } of floors) {
            const { inventory, navigation } = world.get(id)
            const live = inventory
                .snapshotChests(0)
                .map(({ id: chestId, position }) => ({ id: chestId, position }))
            const preview = dungeonChestSpawns(id, map, features)
            expect(preview, id).toEqual(live)
            expect(preview.length, id).toBeGreaterThan(0)
            const fixed = (maps.secretDefinitions(id) ?? []).flatMap(
                ({ reward }) => (reward === undefined ? [] : [reward.chest])
            )
            for (const [index, chest] of live.entries()) {
                const tile = navigation.worldToTile(chest.position)
                for (const position of [
                    ...fixed,
                    ...live.slice(index + 1).map((other) => other.position),
                ]) {
                    const other = navigation.worldToTile(position)
                    expect(
                        Math.max(
                            Math.abs(tile.x - other.x),
                            Math.abs(tile.y - other.y)
                        ),
                        `${id}:${chest.id}`
                    ).toBeGreaterThan(3)
                }
            }
        }
    }
)
