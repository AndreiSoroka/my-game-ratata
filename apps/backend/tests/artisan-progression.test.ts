import {
    ARTISAN_LUMBER_RULES,
    ARTISAN_MINING_STARS,
    ARTISAN_STARS,
    MASTERY_REWARDS,
    masteryTotalExperience,
    parseMasteryExperience,
} from '@my-game-ratata/contracts'
import { describe, expect, it } from 'vitest'

import { awardArtisanPractice } from '../src/game/artisanPractice'
import {
    recordStoneHarvest,
    recordWoodHarvest,
} from '../src/game/artisanProgression'
import { curseWithAshExhaustion } from '../src/game/ashExhaustion'
import { constellationWireId } from '../src/game/constellationNodes'
import { hasStar } from '../src/game/constellations'
import { effectiveMaxEnergy } from '../src/game/effectiveResources'
import { retainMasteryExperience } from '../src/game/masteryLoss'
import { oreDiscoveryChance } from '../src/game/oreSight'
import { prepareConstellationLayout } from '../src/game/personalConstellationSky'
import { snapshotProgression } from '../src/game/progressionObservation'
import { abilityHero } from './abilityTestHelpers'

const { root, hand, economy, oneStrike, endurance } = ARTISAN_STARS

describe('Artisan lumberjack progression', () => {
    it('discovers the root on the finish of a standing tree and then counts logs', () => {
        const actor = abilityHero('vanguard')
        const mastery = actor.progression.masteries.artisan
        prepareConstellationLayout(actor)
        const before = snapshotProgression(actor, 100)
        expect(before.masteries.some(({ id }) => id === 'artisan')).toBe(false)
        expect(
            before.constellations?.paths.find(({ id }) => id === 'artisan')
        ).toMatchObject({ unlocked: false })

        recordWoodHarvest(actor, false, 200)
        expect(hasStar(actor, root)).toBe(false)
        expect(mastery.experience).toBe(0n)

        recordWoodHarvest(actor, true, 300)
        const after = snapshotProgression(actor, 300)
        const reward = parseMasteryExperience(
            String(MASTERY_REWARDS.woodHarvest)
        )
        expect(hasStar(actor, root)).toBe(true)
        expect(mastery.experience).toBe(reward)
        expect(
            after.masteries.find(({ id }) => id === 'artisan')
        ).toMatchObject({
            level: 0,
            name: 'Ремесленник',
        })
        expect(
            after.constellations?.nodes.find(
                ({ id }) => id === constellationWireId(root)
            )
        ).toMatchObject({
            unlocked: true,
            nameMessage: { params: { text: 'Artisan' } },
        })
        expect(
            after.constellations?.nodes.find(
                ({ id }) => id === constellationWireId(hand)
            )
        ).toMatchObject({ unlocked: false, levelLocked: true })
        expect(
            after.constellations?.nodes.some(
                ({ id }) => id === constellationWireId(economy)
            )
        ).toBe(false)

        recordWoodHarvest(actor, false, 400)
        expect(mastery.experience).toBe(reward * 2n)
    })

    it('opens one perk at each level in sequence and adds a flat max energy bonus', () => {
        const actor = abilityHero('vanguard')
        actor.progression.constellations.opened.add('life.endurance')
        const beforeCap = effectiveMaxEnergy(actor)
        const beforeEnergy = actor.energy
        const perks = [hand, economy, oneStrike, endurance]
        for (let index = 0; index < 28; index += 1) {
            recordWoodHarvest(actor, index === 0, index, () => 0)
            const level = actor.progression.masteries.artisan.level
            expect(perks.filter((id) => hasStar(actor, id))).toEqual(
                perks.slice(0, level)
            )
            expect(actor.progression.constellations.credits.artisan).toBe(0)
        }
        expect(actor.progression.masteries.artisan.level).toBe(4)
        expect(effectiveMaxEnergy(actor)).toBe(
            beforeCap + ARTISAN_LUMBER_RULES.energyBonus
        )
        expect(actor.energy).toBe(beforeEnergy)

        const withoutArtisan = abilityHero('vanguard')
        withoutArtisan.progression.constellations.opened.add('life.endurance')
        curseWithAshExhaustion(withoutArtisan, 1, 100)
        curseWithAshExhaustion(actor, 1, 100)
        expect(effectiveMaxEnergy(actor)).toBeCloseTo(
            effectiveMaxEnergy(withoutArtisan) *
                (1 + ARTISAN_LUMBER_RULES.energyBonus / beforeCap)
        )
    })
})

describe('independent Artisan mining practice', () => {
    const miner = ARTISAN_MINING_STARS

    it('opens Artisan on an exhausted deposit and records just the last stone at discovery', () => {
        const actor = abilityHero('vanguard')
        expect(recordStoneHarvest(actor, false, 100)).toEqual([])
        expect(hasStar(actor, root)).toBe(false)
        expect(actor.progression.artisanPractice).toBeUndefined()

        recordStoneHarvest(actor, true, 200)
        const reward = parseMasteryExperience(
            String(MASTERY_REWARDS.stoneHarvest)
        )
        expect(hasStar(actor, root)).toBe(true)
        expect(actor.progression.masteries.artisan.experience).toBe(reward)
        expect(actor.progression.artisanPractice).toEqual({
            wood: 0n,
            stone: reward,
        })
    })

    it('credits the corresponding branch with the same conflict-adjusted experience', () => {
        const actor = abilityHero('vanguard')
        actor.progression.masteries.blade.level = 4
        recordStoneHarvest(actor, true, 0)
        const experience = actor.progression.masteries.artisan.experience
        expect(experience).toBeGreaterThan(0n)
        expect(experience).toBeLessThan(parseMasteryExperience('25'))
        expect(actor.progression.artisanPractice).toEqual({
            wood: 0n,
            stone: experience,
        })
    })

    it('counts both rewards in the visible level and opens stars only from the matching practice', () => {
        const actor = abilityHero('vanguard')
        recordStoneHarvest(actor, true, 0)
        recordStoneHarvest(actor, false, 100)
        recordWoodHarvest(actor, false, 200)
        recordWoodHarvest(actor, false, 300)
        expect(actor.progression.masteries.artisan.level).toBe(1)
        expect(hasStar(actor, miner.hand)).toBe(false)
        expect(hasStar(actor, hand)).toBe(false)
        prepareConstellationLayout(actor)
        const snapshot = snapshotProgression(actor, 300)
        expect(
            snapshot.masteries.find(({ id }) => id === 'artisan')
        ).toMatchObject({
            level: 1,
            totalExperience: '100',
            pendingOpenings: 0,
        })
        for (const id of [hand, miner.hand]) {
            expect(
                snapshot.constellations?.nodes.find(
                    ({ id: wire }) => wire === constellationWireId(id)
                )
            ).toMatchObject({ unlocked: false, levelLocked: true })
        }

        recordStoneHarvest(actor, false, 400)
        recordStoneHarvest(actor, false, 500)
        expect(hasStar(actor, miner.hand)).toBe(true)
        expect(hasStar(actor, hand)).toBe(false)
        recordWoodHarvest(actor, false, 600)
        recordWoodHarvest(actor, false, 700)
        expect(hasStar(actor, hand)).toBe(true)
        expect(hasStar(actor, miner.economy)).toBe(false)
    })

    it('keeps legacy wood XP, starts mining at zero, and stacks both energy bonuses', () => {
        const actor = abilityHero('vanguard')
        const energy = effectiveMaxEnergy(actor)
        actor.progression.masteries.artisan = { level: 4, experience: 0n }
        for (const id of [root, hand, economy, oneStrike, endurance]) {
            actor.progression.constellations.opened.add(id)
        }
        for (let index = 0; index < 28; index++) {
            recordStoneHarvest(actor, false, index, () => 0)
            expect(hasStar(actor, miner.endurance)).toBe(index === 27)
        }
        const practice = parseMasteryExperience('700')
        expect(actor.progression.artisanPractice).toEqual({
            wood: practice,
            stone: practice,
        })
        expect(effectiveMaxEnergy(actor)).toBe(energy + 40)
        expect(actor.energy).toBe(energy)

        retainMasteryExperience(actor, 1n, 2n)
        expect(hasStar(actor, endurance)).toBe(false)
        expect(hasStar(actor, miner.endurance)).toBe(false)
        expect(effectiveMaxEnergy(actor)).toBe(energy)
    })

    it.each([0, 0.85])(
        'chooses one of the two final stars from the opening roll %s',
        (roll) => {
            const actor = abilityHero('vanguard')
            const energy = effectiveMaxEnergy(actor)
            actor.progression.constellations.opened.add(root)
            actor.progression.masteries.artisan.level = 5
            const rankFour = masteryTotalExperience(4)
            const rankFive = masteryTotalExperience(5)
            awardArtisanPractice(actor, 'stone', rankFour, () => roll)
            expect(hasStar(actor, miner.endurance)).toBe(roll < 0.5)
            expect(effectiveMaxEnergy(actor)).toBe(
                energy + (roll < 0.5 ? 20 : 0)
            )
            expect(hasStar(actor, miner.oreSight)).toBe(roll >= 0.5)
            expect(oreDiscoveryChance(actor, 0.1)).toBeCloseTo(
                roll >= 0.5 ? 0.2 : 0.1
            )
            expect(oreDiscoveryChance(actor, 0.6)).toBeCloseTo(
                roll >= 0.5 ? 0.7 : 0.6
            )
            awardArtisanPractice(
                actor,
                'stone',
                rankFive - rankFour,
                () => roll
            )
            expect(hasStar(actor, miner.endurance)).toBe(true)
            expect(hasStar(actor, miner.oreSight)).toBe(true)
        }
    )
})
