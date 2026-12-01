import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    type GameEventPayload,
} from '@my-game-ratata/contracts'
import { afterEach, expect, it, vi } from 'vitest'

import { findBoneSkeletonSpawnTiles } from '../src/game/boneSkeletonSpawns'
import { GameCharacter } from '../src/game/character'
import { creditsDefeat } from '../src/game/damageEvents'
import { resolveDungeonFloorMovement } from '../src/game/dungeonFloorMovement'
import { DungeonSpikes, dungeonSpikesGid } from '../src/game/dungeonSpikes'
import { createItemInstance } from '../src/game/inventory'
import { GameRoom } from '../src/game/room'
import { createWorldChests } from '../src/game/worldChestPlacement'
import { WorldLocations } from '../src/game/worldLocations'
import { WorldMaps } from '../src/game/worldMaps'
import { joinChestRoom } from './chestTestHelpers'

const shallow = 'dungeon-debug-shallow'
const now = 10_000

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

function fixture() {
    const maps = new WorldMaps({ profile: 'debug', seed: 'dungeon-spikes' })
    const world = new WorldLocations(
        maps.navigation(CENTER_LOCATION_ID),
        undefined,
        maps
    )
    const location = world.get(shallow)
    const [definition] = maps.spikeDefinitions(shallow)
    const { navigation } = location
    const [spikes] = location.spikes ?? []
    assert(spikes !== undefined && definition !== undefined)
    const characters = new Map<string, GameCharacter>()
    const actor = (id: string, position = definition.position) => {
        const character = new GameCharacter({
            id,
            nickname: id,
            archetype: 'human',
            controllerKind: 'network_player',
            locationId: shallow,
            spawnPosition: position,
        })
        character.hp = 150
        characters.set(id, character)
        return character
    }
    return {
        maps,
        world,
        location,
        definition,
        spikes,
        navigation,
        characters,
        actor,
    }
}

it('keeps the fixed plate private until its first shared strike and rearms for occupants', () => {
    const f = fixture()
    const { position, id, index } = f.definition
    expect(position).toEqual({ x: 168, y: 296 })
    expect(f.maps.asset(f.maps.epoch, shallow)?.body).not.toContain(id)
    expect(f.navigation.isSolidTile(f.navigation.worldToTile(position))).toBe(
        false
    )
    expect(f.spikes.reveal).toBeUndefined()
    const opener = f.actor('opener')
    const occupant = f.actor('occupant')
    const lateThisTick = f.actor('late', { x: position.x + 16, y: position.y })
    const offline = f.actor('offline')
    offline.tags.add('offline')
    expect(f.spikes.movementContact(opener, [], now)).toMatchObject({
        swept: false,
    })
    const first = f.spikes.strike(opener, f.characters, now)
    expect(first.filter(({ kind }) => kind === 'dungeon_spikes')).toEqual([
        {
            kind: 'dungeon_spikes',
            objectId: id,
            locationId: shallow,
            position,
            activatedAt: now,
        },
    ])
    expect([opener.hp, occupant.hp, offline.hp]).toEqual([100, 100, 150])
    expect(f.spikes.reveal?.cells).toMatchObject([
        { index, floorGid: dungeonSpikesGid, solid: false },
    ])
    expect(f.spikes.strike(occupant, f.characters, now)).toEqual([])
    const across = {
        from: lateThisTick.position,
        to: { x: position.x - 16, y: position.y },
    }
    lateThisTick.position = across.to
    expect(f.spikes.movementContact(lateThisTick, [across], now)?.swept).toBe(
        true
    )
    expect(f.spikes.strike(lateThisTick, f.characters, now)).toMatchObject([
        { kind: 'damage', amount: 50 },
    ])
    expect(f.spikes.movementContact(opener, [], now + 29_999)).toBeUndefined()
    expect(f.spikes.movementContact(opener, [], now + 30_000)).toBeDefined()
    const second = f.spikes.strike(opener, f.characters, now + 30_000)
    expect(second.filter(({ kind }) => kind === 'dungeon_spikes')).toHaveLength(
        1
    )
    expect([opener.hp, occupant.hp, lateThisTick.hp]).toEqual([60, 60, 100])
    expect(f.spikes.movementContact(occupant, [], now + 30_001)).toBeUndefined()
    const farAfter = f.spikes.strike(occupant, f.characters, now + 120_000)
    expect(
        farAfter.filter(({ kind }) => kind === 'dungeon_spikes')
    ).toHaveLength(1)
    expect([opener.hp, occupant.hp]).toEqual([20, 20])
})

it('respects chronological movement, shared physical defenses and death without defeat credit', () => {
    const f = fixture()
    const { x, y } = f.definition.position
    const actor = f.actor('walker', { x, y: y + 20 })
    actor.equipment.body = createItemInstance('chainmail')
    const from = { ...actor.position }
    const to = { x, y: y - 20 }
    actor.position = to
    const events: GameEventPayload[] = []
    const onEvents = (resolved: GameEventPayload[]) => events.push(...resolved)
    const move = [{ from, to }]
    const tryPassage = vi.fn(() => {
        actor.locationId = CENTER_LOCATION_ID
    })
    resolveDungeonFloorMovement(
        f.location,
        actor,
        move,
        false,
        {
            ...f,
            now,
            onEvents,
        },
        { order: 0.1, resolve: tryPassage }
    )
    expect(tryPassage).toHaveBeenCalledOnce()
    expect(events).toEqual([])
    expect(f.spikes.reveal).toBeUndefined()

    actor.locationId = shallow
    resolveDungeonFloorMovement(f.location, actor, move, true, {
        ...f,
        now,
        onEvents,
    })
    expect(events.filter(({ kind }) => kind === 'damage')).toMatchObject([
        { amount: 46, damageKind: 'physical', targetId: actor.id },
    ])
    expect(actor.hp).toBe(104)
    actor.hp = 20
    actor.abilities.barrier = { expiresAt: now + 50_000, practiced: false }
    actor.mana = 1
    events.length = 0
    tryPassage.mockClear()
    resolveDungeonFloorMovement(
        f.location,
        actor,
        move,
        false,
        {
            ...f,
            now: now + 30_000,
            onEvents,
        },
        { order: 0.9, resolve: tryPassage }
    )
    expect(events.some((event) => event.kind === 'absorb')).toBe(true)
    expect(events.filter(({ kind }) => kind === 'death')).toMatchObject([
        { targetId: actor.id },
    ])
    expect(events.some(creditsDefeat)).toBe(false)
    expect(tryPassage).not.toHaveBeenCalled()
    expect(actor.alive).toBe(false)
    expect(actor.locationId).toBe(shallow)
})

it('resolves two independent plates along a single movement in crossing order', () => {
    const f = fixture()
    const { position, bounds, index } = f.definition
    const actor = f.actor('walker', { x: position.x - 24, y: position.y })
    const first = new DungeonSpikes(f.definition, f.navigation)
    const other = {
        ...f.definition,
        id: 'second-plate',
        index: index + 3,
        position: { ...position, x: position.x + 48 },
        bounds: { ...bounds, x: bounds.x + 48 },
    }
    const second = new DungeonSpikes(other, f.navigation)
    const from = actor.position
    const to = { x: other.position.x + 16, y: position.y }
    const location = { ...f.location, spikes: [second, first] }
    const events: GameEventPayload[] = []
    const onEvents = (resolved: GameEventPayload[]) => events.push(...resolved)
    actor.position = to
    resolveDungeonFloorMovement(location, actor, [{ from, to }], false, {
        ...f,
        now,
        onEvents,
    })
    expect(
        events
            .filter(({ kind }) => kind === 'dungeon_spikes')
            .map(({ objectId }) => objectId)
    ).toEqual([f.definition.id, other.id])
    expect(actor.hp).toBe(50)
    expect([first.reveal?.id, second.reveal?.id]).toEqual([
        f.definition.id,
        other.id,
    ])

    events.length = 0
    actor.position = other.position
    resolveDungeonFloorMovement(location, actor, [], false, {
        ...f,
        now: now + 30_000,
        onEvents,
    })
    expect(
        events.filter(({ kind }) => kind === 'dungeon_spikes')
    ).toMatchObject([{ objectId: other.id }])
    expect(actor.hp).toBe(10)
    actor.position = position
    expect(first.movementContact(actor, [], now + 30_000)).toBeDefined()
})

it.each(['walking', 'dash'] as const)(
    'triggers via %s in the room and keeps a revealed plate walkable',
    (movement) => {
        vi.useFakeTimers()
        vi.setSystemTime(now)
        vi.stubGlobal('Bun', { env: {} })
        const f = fixture()
        const room = new GameRoom(f.maps.navigation(CENTER_LOCATION_ID), {
            worldMaps: f.maps,
        })
        try {
            const { actor, sent, socket } = joinChestRoom(room, 'Spike walker')
            actor.locationId = shallow
            actor.position = {
                x: f.definition.position.x,
                y: f.definition.position.y + 16,
            }
            actor.hp = 120
            expect(
                room.snapshot(now, shallow, actor.id).dungeonReveals
            ).toBeUndefined()
            room.start()
            room.handleMessage(
                socket,
                JSON.stringify({ type: 'move_input', axis: { x: 0, y: -1 } })
            )
            if (movement === 'dash') {
                room.handleMessage(socket, JSON.stringify({ type: 'dash' }))
                expect(
                    sent.some(
                        (message) =>
                            message.type === 'event' &&
                            message.event.kind === 'dash'
                    )
                ).toBe(true)
            }
            vi.advanceTimersByTime(600)
            const strike = sent.filter(
                (message) =>
                    message.type === 'event' &&
                    message.event.kind === 'dungeon_spikes'
            )
            expect(strike).toHaveLength(1)
            expect(
                room.snapshot(room.gameplayNow(), shallow, actor.id)
                    .dungeonReveals
            ).toMatchObject([
                {
                    id: f.definition.id,
                    cells: [{ floorGid: dungeonSpikesGid, solid: false }],
                },
            ])
            expect(actor.position.y).toBeLessThan(f.definition.bounds.y)
            expect(actor.locationId).toBe(shallow)
            expect(actor.hp).toBeLessThan(72)
        } finally {
            room.stop()
        }
    }
)

it('excludes the trap footprint from generated chests and both raised skeleton placements', () => {
    const { navigation, definition } = fixture()
    const tiles = findBoneSkeletonSpawnTiles(
        navigation,
        definition.position,
        []
    )
    expect(tiles).toBeDefined()
    expect(tiles).not.toContainEqual(
        navigation.worldToTile(definition.position)
    )
    for (const chest of createWorldChests(
        navigation,
        shallow,
        () => 0.5,
        true
    ).values()) {
        expect(chest.position).not.toEqual(definition.position)
    }
})
