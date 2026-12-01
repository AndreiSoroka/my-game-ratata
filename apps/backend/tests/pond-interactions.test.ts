import {
    CENTER_LOCATION_ID,
    distanceToInteractionAreas,
    interactionApproachPoints,
    interactionBoundary,
    type Vector2,
} from '@my-game-ratata/contracts'
import { describe, expect, it } from 'vitest'

import { AdventureService } from '../src/game/adventure'
import { GameCharacter } from '../src/game/character'
import { creditsDefeat } from '../src/game/damageEvents'
import { NavigationService } from '../src/game/navigation'
import { practiceResourceMissing } from '../src/game/resourcePractice'
import { advanceCharacterPoison } from '../src/game/slimePoison'
import {
    readWorldObjects,
    type WorldObjectDefinition,
} from '../src/game/worldObjectData'
import { readInteractionAreas } from '../src/game/worldObjectGeometry'

const areas = [
    { x: 64, y: 64, width: 16, height: 96 },
    { x: 80, y: 144, width: 80, height: 16 },
]
const bounds = { x: 64, y: 64, width: 96, height: 96 }
function fixture(
    position: Vector2,
    source: 'plain' | 'living' | 'well' = 'plain',
    waterRandom: () => number = () => 1
) {
    const clock = { now: 1000 }
    const pond: WorldObjectDefinition = {
        id: 'one-pond',
        kind: 'water',
        name: 'Пруд',
        text: 'Берег',
        locationId: CENTER_LOCATION_ID,
        bounds,
        ...(source === 'well' ? {} : { interactionAreas: areas }),
        ...(source === 'living' ? { pondLife: true } : {}),
    }
    const navigation = new NavigationService({
        id: 'pond',
        width: 16,
        height: 16,
        tileWidth: 16,
        tileHeight: 16,
        solidLayerNames: ['solid'],
        solid: Array<boolean>(256).fill(false),
    })
    for (const area of areas) {
        for (let y = area.y / 16; y < (area.y + area.height) / 16; y++) {
            for (let x = area.x / 16; x < (area.x + area.width) / 16; x++) {
                navigation.grid.solid[y * 16 + x] = true
            }
        }
    }
    const actor = new GameCharacter({
        id: 'hero',
        nickname: 'Первый',
        archetype: 'human',
        controllerKind: 'network_player',
        spawnPosition: position,
    })
    actor.energy = 20
    const service = new AdventureService({
        now: () => clock.now,
        waterRandom,
        worldObjects: [pond],
    })
    const drink = () =>
        service.handle(
            actor,
            { type: 'world_interact', objectId: pond.id },
            [],
            navigation
        )
    return { clock, actor, service, drink, navigation }
}

describe('exact pond reach', () => {
    it('does not remove Angelic excess energy or create recovery credit when drinking', () => {
        const { actor, drink, clock } = fixture({ x: 40, y: 88 })
        actor.energy = actor.config.resources.maxEnergy * 1.5
        const before = actor.energy
        expect(drink()).toMatchObject([{ kind: 'water_drink' }])
        expect(actor.energy).toBe(before)
        expect(practiceResourceMissing(actor, 'energy')).toBe(0)
        clock.now += 5000
        actor.energy -= actor.config.resources.maxEnergy * 0.6
        expect(drink()).toMatchObject([{ kind: 'water_drink' }])
        expect(actor.energy).toBe(actor.config.resources.maxEnergy)
        expect(practiceResourceMissing(actor, 'energy')).toBe(0)
    })
    it.each([
        { x: 40, y: 88 },
        { x: 184, y: 152 },
        { x: 120, y: 184 },
        { x: 104, y: 104 },
    ])(
        'drinks from the same object at shore $x/$y, including its concave bay',
        (position) => {
            const { actor, drink } = fixture(position)
            expect(drink()).toMatchObject([{ kind: 'water_drink' }])
            expect(actor.energy).toBe(
                Math.min(60, actor.config.resources.maxEnergy)
            )
        }
    )
    it('rejects a dry envelope corner and an intervening wall', () => {
        const { actor, drink, navigation } = fixture({ x: 152, y: 72 })
        expect(distanceToInteractionAreas(actor.position, areas)).toBe(72)
        expect(drink()).toEqual([])
        actor.position = { x: 40, y: 88 }
        for (let y = 0; y < 16; y++) {
            navigation.grid.solid[y * 16 + 3] = true
        }
        expect(drink()).toEqual([])
        expect(actor.energy).toBe(20)
    })
    it('keeps one actor cooldown while changing shore and returns detached footprint snapshots', () => {
        const { actor, drink, service, clock } = fixture({ x: 40, y: 88 })
        drink()
        actor.position = { x: 184, y: 152 }
        expect(drink()).toEqual([])
        clock.now += 5000
        expect(drink()).toHaveLength(1)
        const snapshot = service.snapshot(actor.id, actor.locationId, actor)
        const area = snapshot.worldObjects?.[0]?.interactionAreas?.[0]
        if (area === undefined) {
            throw new Error('Missing compound geometry')
        }
        area.x = -100
        expect(
            service.snapshot(actor.id, actor.locationId, actor)
                .worldObjects?.[0]?.interactionAreas?.[0]?.x
        ).toBe(64)
    })
})

describe('pond poisoning', () => {
    it.each([
        ['living', 0.9499, true],
        ['living', 0.95, false],
        ['plain', 0.0999, true],
        ['plain', 0.1, false],
        ['well', 0, false],
    ] as const)(
        'rolls only for pond water (%s at %s)',
        (source, roll, poisoned) => {
            let rolls = 0
            const { actor, clock, drink, service } = fixture(
                { x: 40, y: 88 },
                source,
                () => {
                    rolls += 1
                    return roll
                }
            )
            actor.energy = actor.config.resources.maxEnergy
            const events = drink()
            expect(events).toMatchObject([{ kind: 'water_drink' }])
            expect(events[0]?.text).not.toContain('отравление')
            expect(rolls).toBe(source === 'well' ? 0 : 1)
            expect(actor.snapshot(clock.now).pondPoisonUntil).toBe(
                poisoned ? clock.now + 300_000 : undefined
            )
            expect(
                actor.snapshot(clock.now, false).pondPoisonUntil
            ).toBeUndefined()
            const snapshot = service.snapshot(actor.id, actor.locationId, actor)
            expect(snapshot.notice?.includes('отравление')).toBe(poisoned)
        }
    )

    it('never rolls on rejected commands, and repeated accepted drinks preserve the first deadline', () => {
        let rolls = 0
        const { actor, clock, drink } = fixture(
            { x: 152, y: 72 },
            'living',
            () => {
                rolls += 1
                return 0
            }
        )
        expect(drink()).toEqual([])
        expect(rolls).toBe(0)
        actor.position = { x: 40, y: 88 }
        expect(drink()[0]?.kind).toBe('water_drink')
        expect(actor.energy).toBe(
            Math.min(50, actor.config.resources.maxEnergy)
        )
        const expiresAt = actor.snapshot(clock.now).pondPoisonUntil
        expect(drink()).toEqual([])
        clock.now += 5_000
        expect(drink()[0]?.kind).toBe('water_drink')
        expect(actor.energy).toBe(
            Math.min(80, actor.config.resources.maxEnergy)
        )
        expect(rolls).toBe(1)
        expect(actor.snapshot(clock.now).pondPoisonUntil).toBe(expiresAt)
    })

    it('deals one untrainable health every fifteen seconds and expires after exactly five minutes', () => {
        const { actor, clock, drink } = fixture(
            { x: 40, y: 88 },
            'living',
            () => 0
        )
        drink()
        const start = clock.now
        const hp = actor.hp
        advanceCharacterPoison(actor, start + 14_999, 14_999)
        expect(actor.hp).toBe(hp)
        advanceCharacterPoison(actor, start + 15_000, 1)
        expect(actor.hp).toBe(hp - 1)
        advanceCharacterPoison(actor, start + 300_000, 285_000)
        expect(actor.hp).toBe(hp - 20)
        expect(actor.abilities.untrainableHpDamage).toBe(20)
        expect(actor.snapshot(start + 300_000).pondPoisonUntil).toBeUndefined()
        advanceCharacterPoison(actor, start + 315_000, 15_000)
        expect(actor.hp).toBe(hp - 20)
    })

    it('can kill a wounded character once without combat credit', () => {
        const { actor, clock, drink } = fixture(
            { x: 40, y: 88 },
            'living',
            () => 0
        )
        actor.hp = 0.5
        drink()
        const events = advanceCharacterPoison(actor, clock.now + 15_000, 15_000)
        expect(actor.alive).toBe(false)
        expect(events).toEqual([
            expect.objectContaining({ kind: 'death', targetId: actor.id }),
        ])
        expect(events.some(creditsDefeat)).toBe(false)
        expect(
            actor.snapshot(clock.now + 15_000).pondPoisonUntil
        ).toBeUndefined()
        expect(
            advanceCharacterPoison(actor, clock.now + 30_000, 15_000)
        ).toEqual([])
    })
})

describe('compound geometry authoring', () => {
    it('accepts living-pond metadata only for exact, compound water footprints', () => {
        const region = (footprint: boolean) => ({
            layers: [
                {
                    name: 'World interactions',
                    type: 'objectgroup',
                    objects: [
                        {
                            ...bounds,
                            type: 'water',
                            properties: [
                                { name: 'interactionId', value: 'one-pond' },
                                { name: 'text', value: 'Пруд' },
                                { name: 'pondLife', value: true },
                                ...(footprint
                                    ? [
                                          {
                                              name: 'interactionAreas',
                                              value: JSON.stringify(areas),
                                          },
                                      ]
                                    : []),
                            ],
                        },
                    ],
                },
            ],
        })
        expect(
            readWorldObjects(region(true), CENTER_LOCATION_ID)[0]?.pondLife
        ).toBe(true)
        expect(() =>
            readWorldObjects(region(false), CENTER_LOCATION_ID)
        ).toThrow('Invalid pond life metadata')
    })
    it('removes internal seams without filling the dry envelope corner', () => {
        const edges = interactionBoundary(areas)
        expect(
            edges.reduce(
                (sum, edge) =>
                    sum +
                    Math.hypot(
                        edge.to.x - edge.from.x,
                        edge.to.y - edge.from.y
                    ),
                0
            )
        ).toBe(384)
        expect(edges).not.toContainEqual({
            from: { x: 80, y: 144 },
            to: { x: 80, y: 160 },
            normal: { x: 1, y: 0 },
        })
        expect(interactionApproachPoints({ x: 104, y: 104 }, areas)[0]).toEqual(
            { x: 81, y: 104 }
        )
        expect(
            readInteractionAreas(JSON.stringify(areas), bounds, 'water')
        ).toEqual(areas)
    })
    it.each([
        null,
        '[]',
        '[{}]',
        '[{"x":64,"y":64,"width":0,"height":16}]',
        '[{"x":0,"y":64,"width":16,"height":16}]',
        '[{"x":64,"y":64,"width":144,"height":144}]',
    ])('rejects malformed or excessive geometry %s', (value) => {
        expect(() => readInteractionAreas(value, bounds, 'water')).toThrow()
    })
    it('limits compound footprints to ponds and at most 64 water tiles', () => {
        expect(() =>
            readInteractionAreas(JSON.stringify(areas), bounds, 'barrel')
        ).toThrow()
        const large = { x: 0, y: 0, width: 144, height: 128 }
        expect(() =>
            readInteractionAreas(JSON.stringify([large]), large, 'water')
        ).toThrow()
        expect(readInteractionAreas(undefined, bounds, 'water')).toBeUndefined()
    })
})
