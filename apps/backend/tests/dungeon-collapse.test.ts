import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    type CharacterArchetype,
    type ServerMessage,
    type Vector2,
} from '@my-game-ratata/contracts'
import { afterEach, expect, it, vi } from 'vitest'

import { GameCharacter } from '../src/game/character'
import { attemptAttack, resolvePendingAttackHit } from '../src/game/combat'
import { resolveFatZombieMeleeHit } from '../src/game/combatHitDisplacement'
import { DungeonCollapse } from '../src/game/dungeonCollapse'
import { resolveDungeonFloorMovement } from '../src/game/dungeonFloorMovement'
import { createItemInstance } from '../src/game/inventory'
import { GameRoom } from '../src/game/room'
import { resolveRouteDestination } from '../src/game/routeDestination'
import { WorldLocations } from '../src/game/worldLocations'
import { WorldMaps } from '../src/game/worldMaps'
import { joinChestRoom } from './chestTestHelpers'

const now = 10_000
const deep = 'dungeon-debug-deep'
const deepest = 'dungeon-debug-deepest'

function fallSounds(messages: readonly ServerMessage[]) {
    return messages.flatMap((message) =>
        message.type === 'event' &&
        (message.event.kind === 'dungeon_fall' ||
            message.event.kind === 'dungeon_collapse')
            ? [message.event]
            : []
    )
}

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

function fixture(floor = deep) {
    const maps = new WorldMaps({ profile: 'debug', seed: 'dungeon-collapse' })
    const world = new WorldLocations(
        maps.navigation(CENTER_LOCATION_ID),
        undefined,
        maps
    )
    const { collapses, navigation } = world.get(floor)
    const [authoredCollapse] = collapses ?? []
    assert(authoredCollapse !== undefined)
    const collapse = authoredCollapse
    const { position, destination, destinationLocationId } = collapse.definition
    const approach = {
        x: position.x,
        y: position.y + navigation.grid.tileHeight,
    }
    const characters = new Map<string, GameCharacter>()
    function create(
        archetype: CharacterArchetype,
        id = String(characters.size),
        spawnPosition = approach
    ) {
        const actor = new GameCharacter({
            archetype,
            controllerKind:
                archetype === 'human' ? 'network_player' : 'scripted',
            id,
            nickname: id,
            spawnPosition,
            locationId: floor,
        })
        characters.set(id, actor)
        return actor
    }
    function cross(actor: GameCharacter) {
        const from = { ...actor.position }
        const to = { x: position.x, y: position.y - 10 }
        actor.position = { ...to }
        return collapse.resolveMovement(actor, [{ from, to }], false, {
            world,
            characters,
            now,
        })
    }
    function attackContext(actor: GameCharacter, timestamp = now) {
        return {
            actor,
            now: timestamp,
            navigation,
            targets: [],
            respawnDelayMsFor: () => 5000,
            tileSize: navigation.grid.tileWidth,
            hitFragileFloor: (
                geometry: Parameters<typeof collapse.strike>[1]
            ) =>
                collapse.strike(actor, geometry, {
                    world,
                    characters,
                    now: timestamp,
                }),
        }
    }
    return {
        maps,
        world,
        navigation,
        collapse,
        position,
        destination,
        destinationLocationId,
        approach,
        characters,
        create,
        cross,
        attackContext,
    }
}

it('uses the weight threshold before collapse and transfers each occupant only once', () => {
    const high = fixture(deepest)
    expect(high.collapse.definition.minimumWeightKg).toBe(70)
    const skeleton = high.create('skeleton')
    const slime = high.create('slime')
    expect(high.cross(skeleton)).toBeUndefined()
    expect(high.cross(slime)).toBeUndefined()
    expect(high.collapse.reveal).toBeUndefined()
    expect(skeleton.locationId).toBe(deepest)
    slime.position = { ...high.position }

    const human = high.create('human')
    const before = human.hp
    const events = high.cross(human)
    expect(events?.filter(({ kind }) => kind === 'damage')).toMatchObject([
        { targetId: human.id, damageKind: 'physical', amount: 30 },
        { targetId: slime.id, damageKind: 'physical', amount: 18 },
    ])
    expect(human.hp).toBe(before - 30)
    expect(human.position).toEqual(high.destination)
    expect(slime.locationId).toBe(high.destinationLocationId)
    expect(skeleton.locationId).toBe(deepest)
    expect(high.collapse.reveal).toMatchObject({
        id: high.collapse.definition.id,
    })

    const low = fixture()
    expect(low.collapse.definition.minimumWeightKg).toBe(60)
    const lightSkeleton = low.create('skeleton')
    lightSkeleton.hp = 25
    low.cross(lightSkeleton)
    expect(lightSkeleton).toMatchObject({
        locationId: low.destinationLocationId,
        alive: false,
        hp: 0,
    })
    expect(lightSkeleton.position).toEqual(low.destination)
})

it('opens the cell directly ahead only on an ordinary validated targetless hit', () => {
    const f = fixture()
    const actor = f.create('human')
    const slime = f.create('slime', 'Kaplya', f.position)
    actor.facing = 'right'
    expect(attemptAttack(f.attackContext(actor))[0]?.kind).toBe('attack')
    expect(
        resolvePendingAttackHit(f.attackContext(actor, now + 600))
    ).toMatchObject([{ kind: 'miss' }])
    expect(f.collapse.reveal).toBeUndefined()

    actor.facing = 'up'
    const attackAt = now + 2000
    expect(attemptAttack(f.attackContext(actor, attackAt))[0]?.kind).toBe(
        'attack'
    )
    assert(actor.pendingAttack !== undefined)
    const { hitAt } = actor.pendingAttack
    expect(resolvePendingAttackHit(f.attackContext(actor, hitAt - 1))).toEqual(
        []
    )
    expect(f.collapse.reveal).toBeUndefined()
    const events = resolvePendingAttackHit(f.attackContext(actor, hitAt))
    expect(events.filter(({ kind }) => kind === 'damage')).toMatchObject([
        { kind: 'damage', amount: 18, targetId: slime.id },
    ])
    expect(
        events.filter(
            ({ kind, actorId }) =>
                kind === 'dungeon_collapse' && actorId === undefined
        )
    ).toHaveLength(1)
    expect(actor.position).toEqual(f.approach)
    const receipt = f.collapse.reveal
    expect(receipt).toBeDefined()
    expect(resolvePendingAttackHit(f.attackContext(actor, hitAt + 1))).toEqual(
        []
    )
    expect(f.collapse.reveal).toBe(receipt)
})

it('applies armor to voluntary falls and treats a real shove across the hole as forced', () => {
    const f = fixture()
    f.cross(f.create('human'))
    const volunteer = f.create('human')
    volunteer.equipment.body = createItemInstance('chainmail')
    const before = volunteer.hp
    const voluntaryEvents = f.cross(volunteer)
    expect(
        voluntaryEvents?.filter(({ kind }) => kind === 'damage')
    ).toMatchObject([{ kind: 'damage', damageKind: 'physical', amount: 16 }])
    expect(volunteer.hp).toBe(before - 16)

    const target = f.create('human', 'shoved', {
        x: f.position.x,
        y: f.position.y + 10,
    })
    const zombie = f.create('fat_zombie', 'zombie', {
        x: f.position.x,
        y: f.position.y + 22,
    })
    zombie.facing = 'up'
    expect(attemptAttack(f.attackContext(zombie))[0]?.kind).toBe('attack')
    assert(zombie.pendingAttack !== undefined)
    const events = resolveFatZombieMeleeHit(
        {
            ...f.attackContext(zombie),
            onShove: (actor, movement) =>
                f.collapse.resolveMovement(actor, movement, true, {
                    world: f.world,
                    characters: f.characters,
                    now,
                }) ?? [],
        },
        zombie.pendingAttack,
        target
    )
    expect(events.filter(({ kind }) => kind === 'damage')).toMatchObject([
        { kind: 'damage', damageKind: 'physical', amount: 30 },
    ])
    expect(target.position).toEqual(f.destination)
    expect(target.locationId).toBe(f.destinationLocationId)
})

it('routes around an open pit and still accepts a click directly into it', () => {
    const f = fixture()
    const across: Vector2 = { x: f.position.x, y: f.position.y - 16 }
    f.cross(f.create('human'))
    const route = resolveRouteDestination(f.approach, across, f.navigation)
    expect(route?.destination).toEqual(across)
    expect(route?.path).not.toContainEqual(f.position)
    expect(
        resolveRouteDestination(f.approach, f.position, f.navigation)?.path
    ).toEqual([f.position])
})

function secondCollapseDefinition(
    definition: DungeonCollapse['definition']
): DungeonCollapse['definition'] {
    return {
        ...definition,
        id: 'later-collapse',
        cell: definition.cell + 3,
        position: { x: definition.position.x + 48, y: definition.position.y },
        destination: {
            x: definition.destination.x + 48,
            y: definition.destination.y,
        },
    }
}

it('resolves only the first crossed pit and keeps two opened cells independently routable', () => {
    const f = fixture()
    const { definition } = f.collapse
    const second = secondCollapseDefinition(definition)
    const otherPosition = second.position
    const other = new DungeonCollapse(second, f.navigation)
    const from = { x: f.position.x - 32, y: f.position.y }
    const to = { x: otherPosition.x + 32, y: otherPosition.y }
    const actor = f.create('human', 'walker', to)
    const fallThrough = vi.fn(() => [])
    const passage = vi.fn()
    const fell = resolveDungeonFloorMovement(
        { collapses: [other, f.collapse] },
        actor,
        [{ from, to }],
        false,
        {
            characters: f.characters,
            world: { fallThrough },
            onEvents: () => undefined,
            now,
        },
        { order: 0.9, resolve: passage }
    )
    expect(fell).toBe(true)
    expect(fallThrough).toHaveBeenCalledExactlyOnceWith(
        actor,
        definition,
        30,
        now
    )
    expect(passage).not.toHaveBeenCalled()
    expect(f.collapse.reveal?.id).toBe(definition.id)
    expect(other.reveal).toBeUndefined()

    actor.position = otherPosition
    other.resolveMovement(actor, [], false, { ...f, now })
    expect(actor.position).toEqual(other.definition.destination)
    expect(other.reveal?.id).toBe(other.definition.id)
    expect(f.navigation.grid.openDungeonHoles).toEqual(
        new Set([definition.cell, other.definition.cell])
    )

    const across = resolveRouteDestination(from, to, f.navigation)
    expect(across?.destination).toEqual(to)
    expect(across?.path).not.toContainEqual(f.position)
    expect(across?.path).not.toContainEqual(otherPosition)
    const aimed = resolveRouteDestination(to, f.position, f.navigation)
    expect(aimed?.path.at(-1)).toEqual(f.position)
    expect(aimed?.path).not.toContainEqual(otherPosition)
})

it('projects both opened pits on the source floor without sharing room state', () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    vi.stubGlobal('Bun', { env: {} })
    const { maps, collapse } = fixture()
    const first = collapse.definition
    const second = secondCollapseDefinition(first)
    const lookup = maps.collapseDefinitions
    const definitions = vi
        .spyOn(maps, 'collapseDefinitions')
        .mockImplementation((id) =>
            id === deep ? [first, second] : lookup(id)
        )
    const makeRoom = () =>
        new GameRoom(maps.navigation(CENTER_LOCATION_ID), { worldMaps: maps })
    const room = makeRoom()
    const separateRoom = makeRoom()
    try {
        const readers = [first, second].map((definition, index) => {
            const { actor } = joinChestRoom(room, `Pit walker ${String(index)}`)
            actor.locationId = deep
            actor.position = { ...definition.position }
            return actor
        })
        expect(room.snapshot(now, deep).dungeonReveals).toBeUndefined()
        room.start()
        vi.advanceTimersByTime(150)
        expect(readers.map(({ position }) => position)).toEqual([
            first.destination,
            second.destination,
        ])
        const at = room.gameplayNow()
        expect(
            room.snapshot(at, deep).dungeonReveals?.map(({ id }) => id)
        ).toEqual([first.id, second.id])
        expect(
            room.snapshot(at, first.destinationLocationId).dungeonReveals
        ).toBeUndefined()
        expect(separateRoom.snapshot(at, deep).dungeonReveals).toBeUndefined()
    } finally {
        room.stop()
        separateRoom.stop()
        definitions.mockRestore()
    }
})

it('keeps the warning private and plays the fall for the victim and nearby listeners', () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    vi.stubGlobal('Bun', { env: {} })
    const { maps, position, destinationLocationId, collapse } = fixture()
    const room = new GameRoom(maps.navigation(CENTER_LOCATION_ID), {
        worldMaps: maps,
    })
    try {
        const { actor, sent } = joinChestRoom(room, 'Falling listener')
        const nearby = joinChestRoom(room, 'Nearby listener')
        const distant = joinChestRoom(room, 'Distant listener')
        const lower = joinChestRoom(room, 'Other floor listener')
        nearby.actor.locationId = deep
        nearby.actor.position = { x: position.x + 24, y: position.y }
        distant.actor.locationId = deep
        distant.actor.position = { x: position.x + 96, y: position.y }
        lower.actor.locationId = destinationLocationId
        lower.actor.position = { ...collapse.definition.destination }
        actor.locationId = deep
        actor.position = { x: position.x, y: position.y + 38 }
        actor.hp = 25
        const tick = room.gameplayNow()
        expect(room.snapshot(tick, deep, actor.id)).toMatchObject({
            dungeonDraft: true,
            dungeonRubble: true,
        })
        expect(room.snapshot(tick, deep).dungeonDraft).toBeUndefined()
        expect(collapse.rubbleAt({ x: position.x + 48, y: position.y })).toBe(
            true
        )
        expect(collapse.rubbleAt({ x: position.x + 49, y: position.y })).toBe(
            false
        )
        expect(
            collapse.draftAt({ x: position.x + 48, y: position.y })
        ).toBeGreaterThan(0)
        expect(collapse.draftAt({ x: position.x + 64, y: position.y })).toBe(0)
        expect(room.snapshot(tick, deep).dungeonReveals).toBeUndefined()
        actor.setMoveInput({ x: 0, y: -1 })
        room.start()
        vi.advanceTimersByTime(600)
        expect(actor.locationId).toBe(destinationLocationId)
        expect(actor.alive).toBe(false)
        expect(fallSounds(sent)).toMatchObject([
            {
                actorId: actor.id,
                audioCue: {
                    effect: 'dungeonFall',
                    locationId: destinationLocationId,
                },
            },
        ])
        expect(fallSounds(nearby.sent)).toMatchObject([
            {
                locationId: deep,
                audioCue: {
                    effect: 'dungeonCollapse',
                    locationId: deep,
                    position,
                },
            },
        ])
        expect(fallSounds(distant.sent)).toEqual([])
        expect(fallSounds(lower.sent)).toEqual([])
        const reveals = room.snapshot(room.gameplayNow(), deep).dungeonReveals
        expect(reveals).toMatchObject([{ id: collapse.definition.id }])
        expect(
            room.snapshot(room.gameplayNow(), deep, nearby.actor.id)
        ).toMatchObject({
            dungeonDraft: true,
            dungeonRubble: true,
        })
        expect(
            room.snapshot(room.gameplayNow(), destinationLocationId, actor.id)
                .dungeonReveals
        ).toBeUndefined()
    } finally {
        room.stop()
    }
})
