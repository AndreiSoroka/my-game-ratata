import {
    type CharacterArchetype,
    MASTERY_XP_SCALE,
    masteryTotalExperience,
} from '@my-game-ratata/contracts'
import { describe, expect, it } from 'vitest'

import { GameCharacter } from '../src/game/character'
import { restoreCharacter } from '../src/game/characterRecovery'
import { constellationWireId } from '../src/game/constellationNodes'
import { reconcileConstellationLevels } from '../src/game/constellations'
import { prepareConstellationLayout } from '../src/game/personalConstellationSky'
import {
    publicProgression,
    snapshotProgression,
} from '../src/game/progressionObservation'
import {
    awardMasteries,
    awardMasteryExperience,
} from '../src/game/skillProgression'
import {
    creditSlimeCorpse,
    creditSlimeHerb,
    creditSlimeHit,
    creditSlimeVictory,
    initializeSlimeStars,
    slimeBonuses,
    slimeHerbNeeds,
} from '../src/game/slimeProgression'

function actor(archetype: CharacterArchetype = 'slime') {
    return new GameCharacter({
        id: `test-${archetype}`,
        archetype,
        controllerKind: 'mob1',
        nickname: archetype,
        spawnPosition: { x: 16, y: 16 },
    })
}

it('does not grant species mastery to a human through general experience awards', () => {
    const human = actor('human')
    const options = { now: 1, receiptId: 'mixed' }
    expect(
        awardMasteryExperience(human, 'slime', 100n * MASTERY_XP_SCALE, options)
    ).toEqual([])
    expect(human.progression.rewardReceipts.has('mixed')).toBe(false)
    awardMasteries(
        human,
        [
            { constellationId: 'slime', experience: 100 },
            { constellationId: 'life', experience: 10 },
        ],
        options
    )
    expect(human.progression.masteries.slime.level).toBe(0)
    expect(human.progression.masteries.slime.experience).toBe(0n)
    expect(human.progression.masteries.life.experience).toBeGreaterThan(0n)
})

describe('Slime constellation', () => {
    it.each([
        [0, 1, 0, 0],
        [1, 1.2, 0, 0],
        [2, 1.2, 0.1, 0],
        [3, 1.2, 0.1, 0.2],
        [4, 1.5, 0.1, 0.2],
    ])(
        'danger %i unlocks the correct combat stars without granting experience or HP',
        (danger, damageMultiplier, slowFraction, recoveryPerSecond) => {
            const slime = actor()
            initializeSlimeStars(slime, danger)
            reconcileConstellationLevels(slime)

            expect(slime.progression.masteries.slime.level).toBe(0)
            expect(slime.progression.constellations.opened.size).toBe(
                danger + 1
            )
            expect(slime.maxHp).toBe(50)
            expect(slimeBonuses(slime)).toMatchObject({
                damageMultiplier,
                slowFraction,
                recoveryPerSecond,
                magicResistance: 0,
                poisonDamage: 0,
            })
        }
    )

    it('awards exact experience per receipt and opens the combat stars without herb ranks', () => {
        const slime = actor()
        for (let attempt = 0; attempt < 2; attempt += 1) {
            creditSlimeHit(slime, 'attack', 5)
            creditSlimeVictory(slime, 'defeat', 6)
            creditSlimeHerb(slime, 'common', 'grass', 7)
            creditSlimeCorpse(
                slime,
                masteryTotalExperience(12) + 540_120n,
                'corpse',
                8
            )
        }

        expect(slime.progression.masteries.slime).toEqual({
            level: 12,
            experience: 300n * MASTERY_XP_SCALE + 540_120n,
        })
        expect(slime.progression.constellations.credits.slime).toBe(0)
        expect(slimeBonuses(slime)).toEqual({
            damageMultiplier: 1.75,
            recoveryPerSecond: 0.5,
            slowFraction: 0.3,
            slowMs: 2_500,
            poisonDamage: 0,
            magicResistance: 0,
            maxHpMultiplier: 1,
        })
    })

    it('tracks meals independently, preserves missing HP and keeps ranks across respawn', () => {
        const slime = actor()
        slime.hp = 41

        for (let index = 1; index <= 16; index += 1) {
            const cycle = String(index)
            creditSlimeHerb(slime, 'healing', `healing-${cycle}`, index)
            creditSlimeHerb(slime, 'healing', `healing-${cycle}`, index)
            creditSlimeHerb(slime, 'poisonous', `poison-${cycle}`, index)
            creditSlimeHerb(slime, 'magical', `magic-${cycle}`, index)
            const rank = index < 4 ? 0 : index < 8 ? 1 : index < 16 ? 2 : 3
            expect(slime.maxHp).toBe([55, 65, 85, 125][rank])
            expect(slime.maxHp - slime.hp).toBe(9)
            expect(slimeBonuses(slime)).toMatchObject({
                poisonDamage: [1, 2, 3, 5][rank],
                magicResistance: [0.1, 0.25, 0.35, 0.5][rank],
            })
        }
        expect(slimeHerbNeeds(slime, 'healing')).toBe(false)
        expect(slimeHerbNeeds(slime, 'common')).toBe(false)
        restoreCharacter(slime, 20, true)
        expect(slime.hp).toBe(125)
        expect(slimeBonuses(slime).poisonDamage).toBe(5)
    })

    it('shows only its own earned cards and progress toward adjacent ranks', () => {
        const slime = actor()
        creditSlimeHerb(slime, 'magical', 'first', 1)
        creditSlimeHerb(slime, 'magical', 'second', 2)
        prepareConstellationLayout(slime)

        const progression = snapshotProgression(slime, 2)
        const atlas = progression.constellations
        if (atlas === undefined) {
            throw new Error('Expected a prepared Slime sky')
        }
        expect(atlas.layout?.centerNodeId).toBe(
            constellationWireId('slime.root')
        )
        const first = atlas.nodes.find(
            ({ id }) => id === constellationWireId('slime.magical1')
        )
        expect(first?.unlocked).toBe(true)
        expect(first?.description).toContain('10%')
        const next = atlas.nodes.find(
            ({ id }) => id === constellationWireId('slime.magical2')
        )
        expect(next?.slimeProgress).toEqual({
            kind: 'herb',
            herb: 'magical',
            current: 2,
            required: 4,
        })
        expect(next).not.toHaveProperty('description')
        expect(atlas.paths.some(({ id }) => id === 'fat_zombie')).toBe(false)
        expect(publicProgression(progression).masteries).not.toContainEqual(
            expect.objectContaining({ id: 'slime' })
        )

        const human = actor('human')
        prepareConstellationLayout(human)
        expect(
            snapshotProgression(human, 2).constellations?.paths
        ).not.toContainEqual(expect.objectContaining({ id: 'slime' }))
    })
})
