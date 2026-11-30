import type {
    CharacterArchetype,
    GameEventPayload,
    Vector2,
} from '@my-game-ratata/contracts'
import { describe, expect, it } from 'vitest'

import { GameCharacter } from '../src/game/character'
import { attemptAttack, resolvePendingAttackHit } from '../src/game/combat'
import { companionSoul } from '../src/game/companionProfiles'
import { CompanionService } from '../src/game/companions'
import { Mob1Controller } from '../src/game/controllers'
import { advanceCharacter } from '../src/game/movement'
import { NavigationService } from '../src/game/navigation'
import type { GameRoom } from '../src/game/room'

interface TimedEvent {
    event: GameEventPayload
    now: number
}

const archetypes: CharacterArchetype[] = ['human', 'skeleton', 'slime']
const approaches = [
    { name: 'right at 22px', offset: { x: 22, y: 0 } },
    { name: 'left at 22px', offset: { x: -22, y: 0 } },
    { name: 'down at 22px', offset: { x: 0, y: 22 } },
    { name: 'up at 22px', offset: { x: 0, y: -22 } },
    { name: 'diagonally down-right', offset: { x: 16.5, y: 16.5 } },
    { name: 'diagonally up-left', offset: { x: -16.5, y: -16.5 } },
]

it.each([
    { start: 0, end: 0, solid: false, outcome: 'damage' },
    { start: 2, end: -2, solid: false, outcome: 'damage' },
    { start: 5, end: -2, solid: false, outcome: 'miss' },
    { start: 2, end: -5, solid: false, outcome: 'miss' },
    { start: 2, end: -2, solid: true, outcome: 'miss' },
])(
    'resolves a skeleton swing starting at $start and ending at $end (solid: $solid)',
    ({ start, end, solid, outcome }) => {
        const origin = { x: 80, y: 80 }
        const skeleton = createCharacter(
            'skeleton',
            'skeleton',
            origin,
            'monsters'
        )
        const target = createCharacter(
            'target',
            'human',
            { ...origin, x: origin.x + start },
            'peaceful'
        )
        const navigation = openNavigation()
        const context = {
            ...attackContext(skeleton, target, navigation, 5_000),
            targetId: target.id,
        }
        expect(attemptAttack(context)).toContainEqual(
            expect.objectContaining({ kind: 'attack', targetId: target.id })
        )
        target.position.x = origin.x + end
        if (solid) {
            const tile = navigation.worldToTile(target.position)
            navigation.grid.solid[tile.y * navigation.grid.width + tile.x] =
                true
        }
        expect(
            resolvePendingAttackHit({ ...context, now: 6_000 })
        ).toContainEqual(
            expect.objectContaining({ kind: outcome, targetId: target.id })
        )
    }
)

it('lets Bran strike a skeleton that crosses his position in a narrow lane', () => {
    const service = new CompanionService()
    const bran = new GameCharacter({
        archetype: 'human',
        controllerKind: 'scripted',
        faction: 'peaceful',
        id: 'npc_veteran_1',
        nickname: 'Bran',
        soul: companionSoul('npc_veteran_1'),
        spawnPosition: { x: 90, y: 88 },
    })
    const leader = new GameCharacter({
        archetype: 'human',
        controllerKind: 'network_player',
        id: 'hero',
        nickname: 'Hero',
        spawnPosition: { x: 80, y: 88 },
    })
    const enemy = createCharacter(
        'enemy',
        'skeleton',
        { x: 92, y: 88 },
        'monsters'
    )
    service.handle(
        leader,
        { type: 'companion_request', request: 'help', targetId: bran.id },
        [leader, bran],
        5_000
    )
    const navigation = openNavigation()
    navigation.grid.solid.fill(true)
    for (let x = 1; x < navigation.grid.width - 1; x++) {
        navigation.grid.solid[5 * navigation.grid.width + x] = false
    }

    service.update(
        bran,
        {
            findVisibleTarget: () => enemy,
            getCharacter: (id) =>
                [leader, bran, enemy].find((actor) => actor.id === id),
            navigationFor: () => navigation,
            requestAttack: (actor, now = 5_000, targetId) => {
                attemptAttack({
                    ...attackContext(actor, enemy, navigation, now),
                    targetId,
                })
            },
        },
        5_000
    )
    expect(bran.hasPath()).toBe(false)
    expect(bran.pendingAttack).toMatchObject({ targetId: enemy.id })
    enemy.position.x = 88
    expect(
        resolvePendingAttackHit(attackContext(bran, enemy, navigation, 5_050))
    ).toContainEqual(
        expect.objectContaining({ kind: 'damage', targetId: enemy.id })
    )
})

describe.each(archetypes)('%s controller attack reach', (archetype) => {
    it.each(approaches)(
        'approaches from $name and damages after windup',
        ({ offset }) => {
            const actor = createCharacter(
                'actor',
                archetype,
                { x: 80, y: 80 },
                'peaceful'
            )
            const target = createCharacter(
                'target',
                'skeleton',
                {
                    x: actor.position.x + offset.x,
                    y: actor.position.y + offset.y,
                },
                'monsters'
            )
            const initialPosition = { ...actor.position }
            const events = simulateApproach(actor, target)
            const attack = events.find(({ event }) => event.kind === 'attack')
            const damage = events.find(({ event }) => event.kind === 'damage')

            expect(damage?.event).toMatchObject({
                actorId: actor.id,
                kind: 'damage',
                targetId: target.id,
            })
            expect(actor.position).not.toEqual(initialPosition)
            expect(target.hp).toBeLessThan(target.maxHp)
            expect(attack).toBeDefined()
            expect(damage).toBeDefined()

            if (attack !== undefined && damage !== undefined) {
                expect(damage.now - attack.now).toBeGreaterThanOrEqual(
                    actor.config.combat.attackWindupMs
                )
            }
        }
    )
})

function simulateApproach(
    actor: GameCharacter,
    target: GameCharacter
): TimedEvent[] {
    const navigation = openNavigation()
    const events: TimedEvent[] = []
    const controller = new Mob1Controller(1, { fleeWhenThreatened: false })
    const context = (now: number) =>
        attackContext(actor, target, navigation, now)
    const record = (nextEvents: GameEventPayload[], now: number) => {
        events.push(...nextEvents.map((event) => ({ event, now })))
    }
    const room = {
        charactersFor: () => [actor, target],
        getCharacter: (id: string) =>
            [actor, target].find((character) => character.id === id),
        findVisibleTarget: () => target,
        navigationFor: () => navigation,
        requestAttack: (
            _character: GameCharacter,
            now: number,
            targetId?: string
        ) => {
            record(attemptAttack({ ...context(now), targetId }), now)
        },
    } as unknown as GameRoom

    for (let now = 5_000; now <= 6_500; now += 50) {
        controller.update(actor, room, now)
        advanceCharacter({ character: actor, deltaMs: 50, navigation, now })
        record(resolvePendingAttackHit(context(now)), now)

        if (events.some(({ event }) => event.kind === 'damage')) {
            break
        }
    }

    return events
}

function attackContext(
    actor: GameCharacter,
    target: GameCharacter,
    navigation: NavigationService,
    now: number
) {
    return {
        actor,
        now,
        random: () => 0.5,
        respawnDelayMsFor: () => 1_000,
        targets: [actor, target],
        navigation,
        tileSize: navigation.grid.tileWidth,
    }
}

function openNavigation(): NavigationService {
    return new NavigationService({
        height: 20,
        id: 'open-arena',
        solid: Array<boolean>(400).fill(false),
        solidLayerNames: [],
        tileHeight: 16,
        tileWidth: 16,
        width: 20,
    })
}

function createCharacter(
    id: string,
    archetype: CharacterArchetype,
    spawnPosition: Vector2,
    faction: GameCharacter['faction']
): GameCharacter {
    return new GameCharacter({
        archetype,
        controllerKind: 'mob1',
        faction,
        id,
        nickname: id,
        spawnPosition,
    })
}
