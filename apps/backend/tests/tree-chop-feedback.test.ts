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

it.each([
    {
        source: 'tree',
        strikes: 3,
        feedback: 'tree_chop',
        sound: 'chop',
        phase: 'stump',
        artwork: { treeChop: { profile: 'forest' } },
    },
    {
        source: 'stone',
        strikes: 4,
        feedback: 'stone_mine',
        sound: 'mine',
        phase: 'depleted',
        artwork: { stoneMine: {} },
    },
] as const)(
    'projects one private $feedback caption and one $sound sound per accepted strike',
    ({ source, strikes, feedback, sound, phase, artwork }) => {
        const f = fixture(source, 1)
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
        const acceptedTimes = Array.from(
            { length: strikes },
            (_, index) => index * 2_000
        )
        for (const now of [0, 1, ...acceptedTimes.slice(1), strikes * 2_000]) {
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

        const captions = owner.events.filter(({ kind }) => kind === feedback)
        expect(captions.map(({ amount }) => amount)).toEqual([
            ...Array<number>(strikes - 1).fill(0),
            1,
        ])
        for (const caption of captions) {
            expect(caption).toMatchObject({
                actorId: f.actor.id,
                objectId: f.node.id,
                locationId: f.node.locationId,
                position: f.node.position,
                ...artwork,
            })
            expect(caption).not.toHaveProperty('audienceIds')
        }
        expect(neighbor.events.some(({ kind }) => kind === feedback)).toBe(
            false
        )
        for (const { events } of [owner, neighbor]) {
            expect(
                events.filter(({ audioCue }) => audioCue?.effect === sound)
            ).toHaveLength(strikes)
        }
        expect(f.resources.snapshot()[0]?.phase).toBe(phase)
    }
)
