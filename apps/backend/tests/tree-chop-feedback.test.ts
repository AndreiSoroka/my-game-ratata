import type { GameEventPayload, ServerMessage } from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { AdventureService } from '../src/game/adventure'
import { GameCharacter } from '../src/game/character'
import { PartyService } from '../src/game/parties'
import { publishRoomEvents } from '../src/game/roomEvents'
import type { RoomSocket } from '../src/game/roomMessaging'
import { WorldLocations } from '../src/game/worldLocations'
import { fixture } from './harvestTestHelpers'

function socketEvents() {
    const events: GameEventPayload[] = []
    const socket = {
        send(text: string) {
            const message = JSON.parse(text) as ServerMessage
            if (message.type === 'event') {
                events.push(message.event)
            }
        },
    } as RoomSocket
    return { events, socket }
}

it('projects one private tree caption per accepted strike and one ordinary chop sound per listener', () => {
    const f = fixture('tree', 1)
    const owner = socketEvents()
    const neighbor = socketEvents()
    const observer = new GameCharacter({
        id: 'observer',
        nickname: 'Observer',
        archetype: 'human',
        controllerKind: 'network_player',
        spawnPosition: { x: 200, y: 224 },
    })
    f.actor.connected = observer.connected = true
    const characters = new Map([
        [f.actor.id, f.actor],
        [observer.id, observer],
    ])
    const connections = new Map([
        [owner.socket, f.actor.id],
        [neighbor.socket, observer.id],
    ])
    const adventure = new AdventureService()
    const parties = new PartyService()
    const world = new WorldLocations(f.navigation)
    for (const now of [0, 1, 2_000, 4_000, 6_000]) {
        f.clock.now = now
        publishRoomEvents(
            f.gather(),
            characters,
            adventure,
            parties,
            () => connections.keys(),
            connections,
            world,
            undefined,
            [],
            undefined,
            now
        )
    }

    const captions = owner.events.filter(({ kind }) => kind === 'tree_chop')
    expect(captions.map(({ amount }) => amount)).toEqual([0, 0, 1])
    for (const caption of captions) {
        expect(caption).toMatchObject({
            actorId: f.actor.id,
            objectId: f.node.id,
            locationId: f.node.locationId,
            position: f.node.position,
            treeChop: { profile: 'forest' },
        })
        expect(caption).not.toHaveProperty('audienceIds')
    }
    expect(neighbor.events.some(({ kind }) => kind === 'tree_chop')).toBe(false)
    for (const { events } of [owner, neighbor]) {
        expect(
            events.filter(({ audioCue }) => audioCue?.effect === 'chop')
        ).toHaveLength(3)
    }
    expect(f.resources.snapshot()[0]?.phase).toBe('stump')
})
