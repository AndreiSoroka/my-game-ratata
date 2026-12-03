import assert from 'node:assert/strict'

import { expect, it } from 'vitest'

import type { GameCharacter } from '../src/game/character'
import { fullConstellationCatalog } from '../src/game/constellationNodes'
import {
    constellationRequirementsSatisfied,
    minimumConstellationLevel,
} from '../src/game/constellationRequirements'
import { activeConstellationStars } from '../src/game/constellations'
import { grantDungeonEnemyStartingStars } from '../src/game/dungeonEnemyBonuses'
import { createDungeonFatZombie } from '../src/game/dungeonFatZombies'
import { createDungeonSkeletons } from '../src/game/dungeonSkeletons'
import {
    effectiveMaxEnergy,
    effectiveMaxMana,
} from '../src/game/effectiveResources'
import { fatZombieStars } from '../src/game/fatZombieStars'
import { captureMasteryLevels } from '../src/game/skillProgression'
import { createSlimeAt } from '../src/game/spawns'
import { chestNavigation } from './chestTestHelpers'

const seed = 'dungeon-starting-stars'

function fixture() {
    const navigation = chestNavigation('dungeon-test-floor-2')
    const skeletons = createDungeonSkeletons(navigation, 'small', [
        { x: 72, y: 40 },
        { x: 104, y: 40 },
    ])
    const zombie = createDungeonFatZombie(
        navigation,
        { x: 152, y: 88 },
        2,
        seed,
        1
    )
    const slime = createSlimeAt(navigation, { x: 200, y: 88 }, '_spring')
    return { navigation, skeletons, zombie, slime }
}

function addedStars(actor: GameCharacter, before: ReadonlySet<string>) {
    return [...actor.progression.constellations.opened].filter(
        (id) => !before.has(id)
    )
}

it('spends points in reproducible rounds independent of enemy list order', () => {
    function allocate(inputOrder: 'forward' | 'reverse', worldSeed: string) {
        const { navigation, skeletons, zombie, slime } = fixture()
        const actors = [...skeletons, zombie, slime]
        const baseline = actors.map(
            ({ character }) =>
                new Set(character.progression.constellations.opened)
        )
        const enemies =
            inputOrder === 'forward' ? actors : actors.slice().reverse()
        expect(
            grantDungeonEnemyStartingStars(enemies, navigation, 5, worldSeed)
        ).toBe(0)
        return actors.map(({ character }, index) => {
            const start = baseline[index]
            assert(start !== undefined)
            return addedStars(character, start)
        })
    }

    const result = allocate('forward', seed)
    expect(result).toEqual(allocate('reverse', seed))
    expect(result).not.toEqual(allocate('forward', `${seed}:different`))
    expect(result.map((stars) => stars.length).sort()).toEqual([0, 1, 2, 2])
})

it('spends through the native frontiers, raises mastery to the selected thresholds and returns the remainder', () => {
    const { navigation, skeletons, zombie } = fixture()
    const [skeleton] = skeletons
    assert(skeleton !== undefined)
    const enemies = [skeleton, zombie]
    const baseline = enemies.map(({ character }) => ({
        levels: captureMasteryLevels(character),
        stars: new Set(character.progression.constellations.opened),
    }))
    const budget = 500
    const remaining = grantDungeonEnemyStartingStars(
        enemies,
        navigation,
        budget,
        seed
    )
    expect(remaining).toBeGreaterThan(0)
    let spent = 0
    for (const [index, { character }] of enemies.entries()) {
        const start = baseline[index]
        assert(start !== undefined)
        const added = addedStars(character, start.stars)
        spent += added.length
        const levels = { ...start.levels }
        for (const id of added) {
            const star = fullConstellationCatalog.find((node) => node.id === id)
            assert(star !== undefined)
            const path = star.constellationId
            if (character.archetype === 'skeleton') {
                expect(['blade', 'undead']).toContain(path)
                expect(star.acquisition).toBe('random')
            } else {
                expect(path).toBe('fat_zombie')
            }
            levels[path] = Math.max(levels[path], minimumConstellationLevel(id))
            expect(
                constellationRequirementsSatisfied(star, {
                    opened: activeConstellationStars(character),
                    levels: captureMasteryLevels(character),
                    knownAbilities: character.abilities.known,
                })
            ).toBe(true)
        }
        expect(captureMasteryLevels(character)).toEqual(levels)
        expect(character.hp).toBe(character.maxHp)
        expect(character.energy).toBe(effectiveMaxEnergy(character))
        expect(character.mana).toBe(effectiveMaxMana(character))
        const credits = Object.values(
            character.progression.constellations.credits
        )
        expect(credits.every((value) => value === 0)).toBe(true)
    }
    expect(spent + remaining).toBe(budget)
    const [initialSkeleton] = baseline
    assert(initialSkeleton !== undefined)
    expect(
        skeleton.character.progression.masteries.undead.level
    ).toBeGreaterThan(initialSkeleton.levels.undead)
    expect(
        fatZombieStars.every(({ id }) =>
            zombie.character.progression.constellations.opened.has(id)
        )
    ).toBe(true)
})

it('skips an exhausted zombie without using points or changing other species', () => {
    const { navigation, skeletons, zombie, slime } = fixture()
    const [skeleton] = skeletons
    assert(skeleton !== undefined)
    const baseline = new Set(
        skeleton.character.progression.constellations.opened
    )
    for (const { id } of fatZombieStars) {
        zombie.character.progression.constellations.opened.add(id)
    }
    expect(
        grantDungeonEnemyStartingStars([zombie, slime], navigation, 4, seed)
    ).toBe(4)
    expect(
        grantDungeonEnemyStartingStars(
            [zombie, slime, skeleton],
            navigation,
            4,
            seed
        )
    ).toBe(0)
    expect(addedStars(skeleton.character, baseline)).toHaveLength(4)
})
