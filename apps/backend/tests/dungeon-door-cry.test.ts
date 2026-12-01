import assert from 'node:assert/strict'

import { CENTER_LOCATION_ID } from '@my-game-ratata/contracts'
import { expect, it, vi } from 'vitest'

import { selectDungeonCryDoor } from '../src/game/dungeonDoorCry'
import { GameRoom } from '../src/game/room'
import { WorldMaps } from '../src/game/worldMaps'
import { joinChestRoom } from './chestTestHelpers'

it('projects a third-floor cry only on the approach and only to a solo player', () => {
    vi.stubGlobal('Bun', { env: {} })
    const maps = new WorldMaps({ seed: 'dungeon-832' })
    const room = new GameRoom(maps.navigation(CENTER_LOCATION_ID), {
        worldMaps: maps,
    })
    try {
        const { actor } = joinChestRoom(room, 'Solo explorer')
        const description = maps.dungeons.find(
            ({ floor, id }) =>
                selectDungeonCryDoor(maps.navigation(id), maps.seed, floor) !==
                undefined
        )
        assert(description !== undefined)
        actor.locationId = description.id
        const navigation = room.navigationFor(actor)
        const cryDoorId = selectDungeonCryDoor(
            navigation,
            maps.seed,
            description.floor
        )
        assert(cryDoorId !== undefined)
        const door = navigation.door(cryDoorId)
        assert(door !== undefined)
        expect(description.floor).toBe(3)
        const { bounds } = door
        const approach = { ...bounds, y: bounds.y + bounds.height }
        const front = { x: bounds.x + 8, y: approach.y + 8 }
        const hear = () =>
            room.snapshot(room.gameplayNow(), description.id, actor.id)
                .dungeonDoorCry
        actor.position = { ...front, y: front.y + navigation.grid.tileHeight }
        expect(hear()).toEqual({})
        actor.position = { ...front, y: bounds.y - 8 }
        expect(hear()).toEqual({})
        actor.position = front
        expect(hear()).toEqual({ trigger: { doorId: cryDoorId, approach } })
        expect(
            room.snapshot(room.gameplayNow(), description.id).dungeonDoorCry
        ).toBeUndefined()

        const { actor: other } = joinChestRoom(room, 'Other cave visitor')
        expect(hear()).toEqual({ trigger: { doorId: cryDoorId, approach } })
        other.locationId = description.dungeonId
        expect(hear()).toBeUndefined()
        other.alive = false
        expect(hear()?.trigger?.doorId).toBe(cryDoorId)

        const companion = room.getCharacter('npc_veteran_1')
        assert(companion !== undefined)
        companion.locationId = description.dungeonId
        expect(hear()?.trigger?.doorId).toBe(cryDoorId)
        companion.soul.companion = {
            leaderId: actor.id,
            order: 'follow',
            canFight: false,
            lastReply: null,
        }
        expect(hear()).toBeUndefined()
        companion.locationId = CENTER_LOCATION_ID
        expect(hear()?.trigger?.doorId).toBe(cryDoorId)

        expect(navigation.setDoorState(cryDoorId, 'open')).toBe(true)
        expect(hear()).toEqual({})
        expect(navigation.setDoorState(cryDoorId, 'closed')).toBe(true)
        expect(hear()).toEqual({})
    } finally {
        room.stop()
        vi.unstubAllGlobals()
    }
})
