import {
    ARTISAN_MINING_STARS,
    ARTISAN_STARS,
    CENTER_LOCATION_ID,
    getWorldLocationDefinition,
    INVENTORY_CAPACITY,
    ironMineLocation,
    MASTERY_XP_SCALE,
} from '@my-game-ratata/contracts'
import { expect, it, vi } from 'vitest'

import { STONE_REGROW_MS } from '../src/game/harvestWork'
import { countInventoryItem, createItemInstance } from '../src/game/inventory'
import { resourceReachable } from '../src/game/resourcePlacement'
import { WorldMaps } from '../src/game/worldMaps'
import { required } from './containerTestHelpers'
import { fixture, weapon } from './harvestTestHelpers'

function finishPortion(f: ReturnType<typeof fixture>) {
    f.actor.energy = 100
    for (let hit = 0; hit < 3; hit += 1) {
        expect(f.gather()).toContainEqual(
            expect.objectContaining({ kind: 'stone_mine', amount: 0 })
        )
        f.clock.now += 2_000
    }
    const events = f.gather()
    f.clock.now += 2_000
    return events
}

it.each([
    [0.59, 0.79, 1, 1],
    [0.59, 0.8, 1, 0],
    [0.6, 0.79, 0, 1],
    [0.6, 0.8, 0, 0],
])(
    'uses independent ore and stone rolls (%f, %f) to yield %i ore and %i stone',
    (ore, stone, oreCount, stoneCount) => {
        const random = vi
            .fn()
            .mockReturnValueOnce(ore)
            .mockReturnValueOnce(stone)
        const f = fixture('stone', 1, {
            kind: 'iron_ore',
            drops: { random, drop: vi.fn() },
        })
        const events = finishPortion(f)
        const empty = oreCount + stoneCount === 0
        expect(random).toHaveBeenCalledTimes(2)
        expect(countInventoryItem(f.actor.inventory, 'iron_ore')).toBe(oreCount)
        expect(countInventoryItem(f.actor.inventory, 'stone')).toBe(stoneCount)
        expect(f.resources.snapshot()[0]).toMatchObject({
            phase: 'depleted',
            remaining: 0,
        })
        expect(f.actor.progression.artisanPractice?.stone ?? 0n).toBe(
            empty ? 0n : 25n * MASTERY_XP_SCALE
        )
        expect(
            f.actor.progression.constellations.opened.has(ARTISAN_STARS.root)
        ).toBe(!empty)
        expect(
            events.find(({ kind }) => kind === 'stone_mine')?.stoneMine
        ).toEqual(empty ? { empty: true } : {})
        if (empty) {
            expect(f.state.notice).toBe('Пустая порода.')
        }
        expect(weapon(f.actor).durability).toBe(996)
        const depletedAt = f.clock.now - 2_000
        f.clock.now = depletedAt + STONE_REGROW_MS - 1
        f.update()
        expect(f.resources.snapshot()[0]?.phase).toBe('depleted')
        f.clock.now += 1
        f.update()
        expect(f.resources.snapshot()[0]).toMatchObject({
            phase: 'ready',
            remaining: 8,
        })
    }
)

it('reserves space for both mine outputs before any strike', () => {
    const random = vi.fn(() => 0)
    const f = fixture('stone', 1, {
        kind: 'iron_ore',
        drops: { random, drop: vi.fn() },
    })
    f.actor.inventory = Array.from({ length: INVENTORY_CAPACITY - 1 }, () =>
        createItemInstance('food')
    )
    const energy = f.actor.energy
    expect(f.gather()).toEqual([])
    expect(f.actor.energy).toBe(energy)
    expect(weapon(f.actor).durability).toBe(1000)
    expect(random).not.toHaveBeenCalled()
    f.actor.inventory.pop()
    finishPortion(f)
    expect(countInventoryItem(f.actor.inventory, 'stone')).toBe(1)
    expect(countInventoryItem(f.actor.inventory, 'iron_ore')).toBe(1)
})

it('keeps working after an empty portion and records practice before opening the root', () => {
    const random = vi
        .fn(() => 0)
        .mockReturnValueOnce(0.9)
        .mockReturnValueOnce(0.9)
    const f = fixture('stone', 8, {
        kind: 'iron_ore',
        drops: { random, drop: vi.fn() },
    })
    finishPortion(f)
    expect(f.resources.snapshot()[0]?.remaining).toBe(7)
    expect(f.actor.progression.artisanPractice?.stone ?? 0n).toBe(0n)
    for (let index = 0; index < 6; index += 1) {
        finishPortion(f)
    }
    expect(f.resources.snapshot()[0]?.remaining).toBe(1)
    expect(f.actor.progression.artisanPractice?.stone).toBe(
        150n * MASTERY_XP_SCALE
    )
    expect(
        f.actor.progression.constellations.opened.has(ARTISAN_STARS.root)
    ).toBe(false)
    expect(
        f.actor.progression.constellations.opened.has(ARTISAN_MINING_STARS.hand)
    ).toBe(false)
    finishPortion(f)
    expect(f.actor.progression.artisanPractice?.stone).toBe(
        175n * MASTERY_XP_SCALE
    )
    expect(
        f.actor.progression.constellations.opened.has(ARTISAN_STARS.root)
    ).toBe(true)
    expect(
        f.actor.progression.constellations.opened.has(ARTISAN_MINING_STARS.hand)
    ).toBe(true)
})

it.each([
    [false, 0.099, true],
    [false, 0.1, false],
    [true, 0.199, true],
    [true, 0.2, false],
] as const)(
    'drops bonus ore on the ground with Ore Sight %s at roll %f',
    (sight, roll, dropsOre) => {
        const random = vi.fn(() => roll)
        const drop = vi.fn()
        const f = fixture('stone', 1, { drops: { random, drop } })
        if (sight) {
            f.actor.progression.constellations.opened.add(ARTISAN_STARS.root)
            f.actor.progression.constellations.opened.add(
                ARTISAN_MINING_STARS.oreSight
            )
        }
        finishPortion(f)
        expect(countInventoryItem(f.actor.inventory, 'stone')).toBe(1)
        expect(countInventoryItem(f.actor.inventory, 'iron_ore')).toBe(0)
        expect(random).toHaveBeenCalledTimes(1)
        expect(drop).toHaveBeenCalledTimes(dropsOre ? 1 : 0)
        if (dropsOre) {
            expect(drop).toHaveBeenCalledWith(
                f.actor,
                expect.objectContaining({ itemId: 'iron_ore' }),
                expect.objectContaining({ id: f.node.id })
            )
        }
    }
)

it('Ore Sight increases only the mine ore roll', () => {
    const random = vi.fn().mockReturnValueOnce(0.65).mockReturnValueOnce(0.85)
    const f = fixture('stone', 1, {
        kind: 'iron_ore',
        drops: { random, drop: vi.fn() },
    })
    f.actor.progression.constellations.opened.add(ARTISAN_STARS.root)
    f.actor.progression.constellations.opened.add(ARTISAN_MINING_STARS.oreSight)
    finishPortion(f)
    expect(countInventoryItem(f.actor.inventory, 'iron_ore')).toBe(1)
    expect(countInventoryItem(f.actor.inventory, 'stone')).toBe(0)
})

it('places exactly one durable exterior mine in each possible direction across four world seeds', () => {
    const directions = new Set<string>()
    const city = required(getWorldLocationDefinition(CENTER_LOCATION_ID))
    for (const seed of ['mine-0', 'mine-1', 'mine-2', 'mine-3']) {
        const locationId = ironMineLocation(seed)
        const map = new WorldMaps({ seed })
        const nodes = map.adventureData().resourceNodes ?? []
        expect(nodes.some(({ kind }) => kind === 'scrap')).toBe(false)
        const ore = nodes.filter(({ kind }) => kind === 'iron_ore')
        expect(ore).toHaveLength(1)
        const mine = required(ore[0])
        expect(mine).toMatchObject({
            id: `${locationId}:mine:iron`,
            locationId,
            source: 'stone',
            remaining: 8,
        })
        const location = required(getWorldLocationDefinition(locationId))
        const dx = location.column - city.column
        const dy = location.row - city.row
        expect(Math.abs(dx) + Math.abs(dy)).toBe(2)
        expect(dx === 0 || dy === 0).toBe(true)
        directions.add(location.id)
        const navigation = map.navigation(locationId)
        const face = navigation.worldToTile(mine.position)
        const facade = { x: face.x, y: face.y - 1 }
        const outside = { x: face.x, y: face.y + 1 }
        expect(
            navigation.grid.baseSolid?.[
                facade.y * navigation.grid.width + facade.x
            ]
        ).toBe(true)
        expect(
            navigation.grid.baseSolid?.[face.y * navigation.grid.width + face.x]
        ).toBe(false)
        expect(navigation.isSolidTile(face)).toBe(true)
        expect(navigation.isSolidTile(outside)).toBe(false)
        expect(
            resourceReachable(
                { position: navigation.tileToWorld(outside) },
                required(mine.bounds),
                navigation
            )
        ).toBe(true)
        const { width, height } = navigation.grid
        const middleX = Math.floor(width / 2)
        const middleY = Math.floor(height / 2)
        for (const [x, y] of [
            [middleX, 3],
            [middleX, height - 4],
            [3, middleY],
            [width - 4, middleY],
        ] as const) {
            expect(
                navigation.findPathWorld(
                    navigation.tileToWorld({ x, y }),
                    navigation.tileToWorld(outside)
                )
            ).not.toHaveLength(0)
        }
    }
    expect(directions.size).toBe(4)
})
