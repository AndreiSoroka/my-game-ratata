import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    CHEST_CAPACITY,
    DEBUG_MERCHANT_ID,
    formatAuthoredText,
    HERB_KINDS,
    HERBALIST_MERCHANT_ID,
    storageCapacities,
} from '@my-game-ratata/contracts'
import { afterEach, expect, it, vi } from 'vitest'

import { resolveCharacterDamage } from '../src/game/abilityDamage'
import { AdventureService } from '../src/game/adventure'
import { GameCharacter } from '../src/game/character'
import { resolveRespawnDelayMs } from '../src/game/characterDamage'
import { tickCharacterTimedState } from '../src/game/characterRecovery'
import { debugSurfaceSkeletonTiles } from '../src/game/debugWorldData'
import { GameRoom } from '../src/game/room'
import { SAVVA_ID } from '../src/game/savvaTerritory'
import { playerSpawn } from '../src/game/spawns'
import { WorldLocations } from '../src/game/worldLocations'
import { WorldMaps } from '../src/game/worldMaps'

afterEach(() => vi.unstubAllGlobals())

function fixture(seed = 'surface-setup') {
    const maps = new WorldMaps({ profile: 'debug', seed })
    const navigation = maps.navigation(CENTER_LOCATION_ID)
    return {
        maps,
        navigation,
        world: new WorldLocations(navigation, undefined, maps),
    }
}

it('serves a single 50 by 50 surface with three reachable cave entrances', () => {
    const { maps, navigation, world } = fixture()
    expect(world.locations.size).toBe(7)
    expect(world.get().description).toMatchObject({
        column: 0,
        row: 0,
        columns: 1,
        rows: 1,
        nameMessage: { key: 'authored.map.debugOrientation.name' },
        map: { width: 50, height: 50 },
    })
    const start = playerSpawn(navigation, 1)
    const entrances = navigation.grid.dungeonPassages ?? []
    expect(entrances).toHaveLength(3)
    for (const entrance of entrances) {
        expect(navigation.findPathWorld(start, entrance.position)).not.toEqual(
            []
        )
        expect(
            world.nextLocationToward(
                CENTER_LOCATION_ID,
                entrance.destinationLocationId
            )
        ).toBe(entrance.destinationLocationId)
    }
    expect(
        world.nextLocationToward(CENTER_LOCATION_ID, 'map-2-1')
    ).toBeUndefined()
    expect(maps.asset(maps.epoch, 'map-2-1')).toBeUndefined()
})

it('keeps the perimeter walkable and stops movement at the map bounds', () => {
    const { navigation } = fixture()
    const { width, height, solid } = navigation.grid
    for (const [index, blocked] of solid.entries()) {
        const x = index % width
        const y = Math.floor(index / width)
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
            expect(blocked).toBe(false)
        }
    }

    const start = playerSpawn(navigation, 1)
    for (const [tile, outward] of [
        [
            { x: 0, y: 25 },
            { x: -32, y: 0 },
        ],
        [
            { x: width - 1, y: 25 },
            { x: 32, y: 0 },
        ],
        [
            { x: 25, y: 0 },
            { x: 0, y: -32 },
        ],
        [
            { x: 25, y: height - 1 },
            { x: 0, y: 32 },
        ],
    ] as const) {
        const edge = navigation.tileToWorld(tile)
        expect(navigation.findPathWorld(start, edge).at(-1)).toEqual(edge)
        expect(navigation.moveWithCollision(edge, outward)).toEqual(edge)
    }
})

it('provides a reachable test grove with forest trees, apple trees and small pines', () => {
    const { maps, navigation } = fixture()
    const trees = (maps.adventureData().resourceNodes ?? []).filter(
        ({ source }) => source === 'tree'
    )
    expect(trees).toHaveLength(6)
    expect(trees.map(({ treeProfile }) => treeProfile)).toEqual([
        'forest',
        'forest',
        'apple',
        'apple',
        'pine',
        'pine',
    ])
    const start = playerSpawn(navigation, 1)
    for (const tree of trees) {
        const bounds = tree.collisionBounds
        assert(bounds !== undefined)
        expect(tree.remaining).toBe(tree.treeSize === 'small' ? 2 : 8)
        expect(
            navigation.isSolidTile(navigation.worldToTile(tree.position))
        ).toBe(true)
        expect(
            navigation.findPathWorld(start, {
                x: tree.position.x,
                y: bounds.y + bounds.height + 8,
            })
        ).not.toEqual([])
    }
})

it('names the debug hub when leaving a cave even though it shares the city identity', () => {
    const { maps, world } = fixture()
    const cave = maps.dungeons.find(({ floor }) => floor === 1)
    assert(cave !== undefined)
    const exit = world
        .get(cave.id)
        .navigation.grid.dungeonPassages?.find(
            ({ destinationLocationId }) =>
                destinationLocationId === CENTER_LOCATION_ID
        )
    assert(exit !== undefined)
    const player = new GameCharacter({
        id: 'tester',
        nickname: 'Tester',
        archetype: 'human',
        controllerKind: 'network_player',
        locationId: cave.id,
        spawnPosition: exit.position,
    })
    const notice = world.travel(player, { x: 0, y: -1 }, 10_000, exit.arrival)
    assert(notice !== undefined)
    expect(player.locationId).toBe(CENTER_LOCATION_ID)
    expect(notice.text).toBe('Локация: Полигон')
    expect(formatAuthoredText(notice.textMessage, 'en')).toBe(
        'Location: Proving Grounds'
    )
})

it('keeps combat behind an operable gate and makes every herb and service reachable', () => {
    const { maps, navigation } = fixture()
    const data = maps.adventureData()
    const start = playerSpawn(navigation, 1)
    const skeletons = debugSurfaceSkeletonTiles.map((tile) =>
        navigation.tileToWorld(tile)
    )
    const approach = navigation.tileToWorld({ x: 8, y: 16 })
    expect(navigation.findPathWorld(start, approach).at(-1)).toEqual(approach)
    const actor = new GameCharacter({
        id: 'tester',
        nickname: 'Tester',
        archetype: 'human',
        controllerKind: 'network_player',
        spawnPosition: approach,
    })
    const adventure = new AdventureService(data)
    for (const position of skeletons) {
        expect(navigation.findPathWorld(start, position)).toEqual([])
    }
    expect(
        adventure.handleResult(
            actor,
            {
                type: 'world_interact',
                objectId: 'debug:combat-gate',
                doorAction: 'open',
            },
            [],
            navigation,
            10_000
        ).events
    ).toMatchObject([{ kind: 'door_interact', objectId: 'debug:combat-gate' }])
    for (const position of skeletons) {
        expect(navigation.findPathWorld(start, position)).toContainEqual({
            x: 136,
            y: 248,
        })
    }

    const herbs = (data.resourceNodes ?? []).filter(
        ({ kind }) => kind === 'herbs'
    )
    expect(herbs).toHaveLength(32)
    for (const kind of HERB_KINDS) {
        expect(herbs.filter(({ herbKind }) => herbKind === kind)).toHaveLength(
            8
        )
    }
    const bell = data.worldObjects?.find(({ kind }) => kind === 'bell')
    assert(bell !== undefined)
    const positions = [
        ...Object.values(navigation.grid.cityAnchors ?? {}),
        ...herbs.map(({ position }) => position),
        {
            x: bell.bounds.x + bell.bounds.width / 2,
            y: bell.bounds.y + bell.bounds.height / 2,
        },
    ]
    for (const position of positions) {
        expect(navigation.findPathWorld(start, position).at(-1)).toEqual(
            position
        )
    }
})

it('spawns the test NPCs and returns the two regular skeletons at the standard respawn deadline', () => {
    vi.stubGlobal('Bun', { env: {} })
    const now = 10_000
    const maps = new WorldMaps({ profile: 'debug', seed: 'surface-setup' })
    const navigation = maps.navigation(CENTER_LOCATION_ID)
    const room = new GameRoom(navigation, {
        worldMaps: maps,
        worldClock: () => now,
    })
    try {
        for (const id of [
            DEBUG_MERCHANT_ID,
            HERBALIST_MERCHANT_ID,
            SAVVA_ID,
            'npc_merchant_1',
        ]) {
            expect(room.getCharacter(id)).toMatchObject({
                locationId: CENTER_LOCATION_ID,
                controllerKind: 'scripted',
            })
        }
        const { characters } = room.snapshot(now)
        expect(
            characters.find(({ id }) => id === 'npc_friendly_girl_1')
        ).toMatchObject({
            interactions: { aiDialogue: false, whisper: true },
        })
        const skeletons = characters
            .filter(({ archetype }) => archetype === 'skeleton')
            .flatMap(({ id }) => {
                const character = room.getCharacter(id)
                return character?.respawnPolicy === 'automatic'
                    ? [character]
                    : []
            })
        expect(skeletons.map(({ id }) => id)).toEqual([
            'mob_skeleton_1_debug_1',
            'mob_skeleton_1_debug_2',
        ])
        const actor = new GameCharacter({
            id: 'tester',
            nickname: 'Tester',
            archetype: 'human',
            controllerKind: 'network_player',
            spawnPosition: playerSpawn(navigation, 1),
        })
        for (const skeleton of skeletons) {
            const delay = resolveRespawnDelayMs(skeleton)
            resolveCharacterDamage({
                actor,
                target: skeleton,
                amount: skeleton.maxHp * 10,
                damageKind: 'physical',
                respawnDelayMs: delay,
                now,
                random: () => 0.5,
            })
            expect(skeleton.respawnAt).toBe(now + delay)
            tickCharacterTimedState(skeleton, now + delay - 1)
            expect(skeleton.alive).toBe(false)
            tickCharacterTimedState(skeleton, now + delay)
            expect(skeleton.alive).toBe(true)
            expect(skeleton.position).toEqual(skeleton.spawnPosition)
        }
    } finally {
        room.stop()
    }
})

it('keeps surface contents and all placements fixed while the world seed changes cave loot', () => {
    const first = fixture()
    const replay = fixture()
    const different = fixture('second')
    expect(different.maps.adventureData()).toEqual(first.maps.adventureData())
    for (const id of first.world.locations.keys()) {
        expect(first.maps.asset(first.maps.epoch, id)).toEqual(
            different.maps.asset(different.maps.epoch, id)
        )
    }
    const chest = (world: WorldLocations) =>
        world.get().inventory.containers.ritualChest('debug:ash-chest')
    const contents = (world: WorldLocations) =>
        chest(world)?.contents.map(({ itemId }) => itemId)
    expect(chest(first.world)?.position).toEqual(
        chest(different.world)?.position
    )
    expect(contents(first.world)).toEqual(contents(replay.world))
    expect(contents(first.world)).toEqual(contents(different.world))
    const caveLoot = (maps: WorldMaps) =>
        maps.dungeons.flatMap(({ id }) =>
            (maps.secretDefinitions(id) ?? []).map(
                ({ reward }) => reward?.chest.items
            )
        )
    expect(caveLoot(first.maps)).toEqual(caveLoot(replay.maps))
    expect(caveLoot(first.maps)).not.toEqual(caveLoot(different.maps))
    expect(first.world.get().inventory.snapshotChests()).toEqual(
        different.world.get().inventory.snapshotChests()
    )
    for (const { id } of first.maps.dungeons) {
        expect(first.world.get(id).inventory.snapshotChests()).toEqual([])
    }
})

it('provides six reachable shared storage fixtures with distinct capacities and finite contents', () => {
    const { maps, navigation, world } = fixture()
    const { inventory } = world.get()
    const chests = inventory.snapshotChests()
    expect(chests).toHaveLength(7)
    expect(chests.some(({ id }) => id === 'debug:ash-chest')).toBe(true)
    expect(maps.adventureData().worldObjects).toEqual(
        expect.arrayContaining([
            expect.objectContaining({ id: 'debug:sign:storage', kind: 'sign' }),
        ])
    )
    const start = playerSpawn(navigation, 1)
    for (const [kind, capacity, count] of [
        ['chest', CHEST_CAPACITY, 3],
        ['jar', storageCapacities.jar, 3],
        ['tub', storageCapacities.tub, 3],
        ['dresser', storageCapacities.dresser, 3],
        ['barrel', storageCapacities.barrel, 2],
        ['crate', storageCapacities.crate, 0],
    ] as const) {
        const id = `debug:storage:${kind}`
        const chest = chests.find((entry) => entry.id === id)
        assert(chest !== undefined)
        expect(chest).toMatchObject({ kind, itemCount: count, state: 'closed' })
        const tile = navigation.worldToTile(chest.position)
        expect(navigation.isSolidTile(tile)).toBe(kind !== 'chest')
        const approach = navigation.tileToWorld({
            x: tile.x,
            y: tile.y < 30 ? tile.y + 1 : tile.y - 1,
        })
        expect(navigation.findPathWorld(start, approach).at(-1)).toEqual(
            approach
        )
        const actor = new GameCharacter({
            id: 'storage-tester',
            nickname: 'Tester',
            archetype: 'human',
            controllerKind: 'network_player',
            spawnPosition: approach,
        })
        inventory.openChestById(actor, id, 1000)
        const open = inventory.containers.snapshot(actor, 1000)
        expect(open).toMatchObject({ kind, chestId: id, capacity })
        expect(open?.items).toHaveLength(count)
    }
})

it('publishes the debug hint sign but keeps the collapse definition server-only', () => {
    const { maps } = fixture()
    const id = 'dungeon-debug-deep'
    const [collapse] = maps.collapseDefinitions(id)
    const map = maps.asset(maps.epoch, id)
    assert(collapse !== undefined && map !== undefined)
    expect(collapse).toMatchObject({
        minimumWeightKg: 60,
        position: { x: 136, y: 296 },
        destinationLocationId: 'dungeon-debug-deep-floor-2',
        destination: { x: 136, y: 168 },
    })
    expect(maps.navigation(id).grid.solid[collapse.cell]).toBe(false)
    expect(map.body).toContain(`"${id}:collapse-sign"`)
    expect(map.body).not.toContain(`"${collapse.id}"`)
    expect(map.body).not.toContain('"minimumWeightKg"')
})
