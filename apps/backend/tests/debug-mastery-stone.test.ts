import {
    ARTISAN_STARS,
    type CharacterArchetype,
    constellationIds,
    masteryThreshold,
    masteryTotalExperience,
} from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { createAdventureState } from '../src/game/adventureState'
import { GameCharacter } from '../src/game/character'
import { setCharacterControlSource } from '../src/game/characterSoul'
import { hasStar } from '../src/game/constellations'
import { useDebugMasteryStone } from '../src/game/debugMasteryStone'
import {
    fatZombieConstellationSize,
    initializeFatZombieConstellation,
} from '../src/game/fatZombieConstellation'
import { fatZombieBonuses } from '../src/game/fatZombieModifiers'
import { fatZombieStars } from '../src/game/fatZombieStars'
import {
    publicProgression,
    snapshotProgression,
} from '../src/game/progressionObservation'
import { slimeBonuses } from '../src/game/slimeProgression'

function player(archetype: CharacterArchetype = 'human'): GameCharacter {
    return new GameCharacter({
        id: 'tester',
        nickname: 'Tester',
        archetype,
        controllerKind: 'network_player',
        spawnPosition: { x: 100, y: 100 },
    })
}

it('fills only the exact XP remainder and issues a new receipt for each use', () => {
    const actor = player()
    const state = createAdventureState()
    actor.progression.masteries.magic.level = 13
    const mastery = actor.progression.masteries.blade
    mastery.level = 9
    mastery.experience = masteryThreshold(9) - 1n

    expect(useDebugMasteryStone(actor, state, 'blade', 1000)).toEqual([
        expect.objectContaining({
            actorId: actor.id,
            audienceIds: [actor.id],
            kind: 'skill_up',
            amount: 10,
        }),
    ])
    expect(mastery).toEqual({ level: 10, experience: 0n })
    expect(state.notice).toBe('Клинок: +0.000001 XP, уровень 10.')
    expect(state.noticeMessage).toMatchObject({
        key: 'authored.world.debugMasteryAdvanced',
        params: { experience: '0.000001', level: 10 },
        messageParams: { name: { key: 'game.mastery.blade' } },
    })
    const firstReceipt = state.noticeId

    useDebugMasteryStone(actor, state, 'blade', 1001)

    expect(mastery).toEqual({ level: 11, experience: 0n })
    expect(actor.progression.masteries.magic.level).toBe(13)
    expect(state.noticeId).toBe(firstReceipt + 1)
})

it('raises every mastery for a human and keeps foreign paths out of public views', () => {
    const actor = player()
    const state = createAdventureState()
    const { credits, evidence, opened } = actor.progression.constellations
    const initialStars = new Set(opened)
    const initialAbilities = new Set(actor.abilities.known)
    const initialFatZombieBonuses = fatZombieBonuses(actor)
    const initialSlimeBonuses = slimeBonuses(actor)
    const foreignPaths = ['fat_zombie', 'slime'] as const

    for (const id of foreignPaths) {
        useDebugMasteryStone(actor, state, id, 1000)
    }
    expect(opened).toEqual(initialStars)
    expect(actor.abilities.known).toEqual(initialAbilities)

    for (const id of constellationIds) {
        if (id !== 'fat_zombie' && id !== 'slime') {
            useDebugMasteryStone(actor, state, id, 1000)
        }
        expect(actor.progression.masteries[id]).toEqual({
            level: 1,
            experience: 0n,
        })
    }
    for (const id of foreignPaths) {
        expect(credits[id]).toBe(0)
        expect(evidence[id]).toBeUndefined()
        expect([...opened].filter((star) => star.startsWith(`${id}.`))).toEqual(
            []
        )
    }
    expect(fatZombieBonuses(actor)).toEqual(initialFatZombieBonuses)
    expect(slimeBonuses(actor)).toEqual(initialSlimeBonuses)

    const ownerProgression = snapshotProgression(actor, 1000)
    expect(ownerProgression.masteries.map(({ id }) => id)).toEqual(
        constellationIds
    )
    const ordinaryIds = constellationIds.filter(
        (id) => id !== 'fat_zombie' && id !== 'slime'
    )
    expect(
        snapshotProgression(actor, 1000, false).masteries.map(({ id }) => id)
    ).toEqual(ordinaryIds)
    expect(
        publicProgression(ownerProgression).masteries.map(({ id }) => id)
    ).toEqual(ordinaryIds.filter((id) => id !== 'theft'))
})

it('opens the Artisan root and applies the exact grant as wood practice', () => {
    const actor = player()
    useDebugMasteryStone(actor, createAdventureState(), 'artisan', 1000)

    expect(hasStar(actor, ARTISAN_STARS.root)).toBe(true)
    expect(hasStar(actor, ARTISAN_STARS.hand)).toBe(true)
    expect(actor.progression.artisanPractice).toEqual({
        wood: masteryTotalExperience(1),
        stone: 0n,
    })
})

it('uses the ordinary Slime star rules for a joined slime', () => {
    const actor = player('slime')
    expect(hasStar(actor, 'slime.dense_push')).toBe(false)

    useDebugMasteryStone(actor, createAdventureState(), 'slime', 1000)

    expect(actor.progression.masteries.slime.level).toBe(1)
    expect(hasStar(actor, 'slime.dense_push')).toBe(true)
    expect(actor.progression.debugAwardedMasteries).toBeUndefined()
})

it('opens one connected Heavy Flesh star per use with no ordinary XP for the zombie', () => {
    const actor = player('fat_zombie')
    const state = createAdventureState()
    initializeFatZombieConstellation(actor, 'test-zombie-stone')
    const { opened } = actor.progression.constellations
    expect(opened).toEqual(new Set(['fat_zombie.root']))

    useDebugMasteryStone(actor, state, 'undead', 1000)
    expect(state.noticeId).toBe(0)
    expect(actor.progression.masteries.undead.level).toBe(0)

    for (let count = 2; count <= fatZombieConstellationSize; count++) {
        useDebugMasteryStone(actor, state, 'fat_zombie', 1000)
        expect(opened.size).toBe(count)
        for (const star of fatZombieStars.filter(({ id }) => opened.has(id))) {
            expect(star.parents.every((parent) => opened.has(parent))).toBe(
                true
            )
        }
        expect(state.noticeMessage?.key).toBe(
            'authored.world.debugFatZombieStarOpened'
        )
        expect(state.noticeId).toBe(count - 1)
    }

    useDebugMasteryStone(actor, state, 'fat_zombie', 1000)
    expect(opened.size).toBe(fatZombieConstellationSize)
    expect(state.noticeMessage?.key).toBe(
        'authored.world.debugFatZombieComplete'
    )
    expect(actor.progression.masteries.fat_zombie.level).toBe(0)
    expect(actor.progression.masteries.fat_zombie.experience).toBe(0n)
})

it.each(['disconnected', 'model-controlled', 'dead', 'retired'])(
    'leaves a %s character unchanged',
    (status) => {
        const actor = player()
        const state = createAdventureState()
        if (status === 'disconnected') {
            actor.connected = false
        }
        if (status === 'model-controlled') {
            setCharacterControlSource(actor, 'model')
        }
        if (status === 'dead') {
            actor.alive = false
        }
        if (status === 'retired') {
            actor.tags.add('state.retired')
        }

        expect(useDebugMasteryStone(actor, state, 'artisan', 1000)).toEqual([])
        expect(actor.progression.masteries.artisan.level).toBe(0)
        expect(hasStar(actor, ARTISAN_STARS.root)).toBe(false)
        expect(state.noticeId).toBe(0)
    }
)
