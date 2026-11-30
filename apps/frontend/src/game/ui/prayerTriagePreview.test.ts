import { type CharacterSnapshot, previewPrayerFromSnapshots } from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { characterFixture } from '../testing/characterFixture'
import { graveFixture } from '../testing/graveFixture'
import { masteriesFixture } from '../testing/masteryFixture'

function cleric(mana = 40) {
    const player = characterFixture('cleric', {
        health: { kind: 'exact', current: 16, max: 32 },
        abilities: {
            known: ['pray', 'pray_woven'],
            cooldowns: {},
            casting: null,
            barrier: null,
            prayers: {
                pray: { radius: 48, durationMs: 3000, manaCost: 5, area: false, harm: true },
                pray_woven: { radius: 48, durationMs: 3000, manaCost: 5, area: true, harm: true },
            },
        },
        progression: {
            masteries: masteriesFixture(),
            deity: {
                id: 'hearth',
                name: '',
                domain: '',
                omen: '',
                perception: 'vague',
                mood: null,
                successChance: null,
                changesInMs: null,
            },
            magicChaptersRead: 0,
            magicChaptersTotal: 3,
            resurrectionUnlocked: true,
            resurrectionSchools: ['pray'],
        },
    })
    player.resources.mana = { kind: 'exact', current: mana, max: 40 }
    player.resourceChecks!.prayers.pray_woven = { ...player.resourceChecks!.prayers.pray }
    return player
}

function ally(id: string, hp: number, x: number) {
    return characterFixture(id, {
        health: {
            kind: 'percent',
            percent: hp === 0 ? 0 : hp > 40 ? 100 : 40,
            needsRestoration: hp < 100,
        },
        position: { x, y: 0 },
        alive: hp > 0,
        ...(hp > 0 ? {} : { life: { retired: false, reviveUntil: 5000, reviveMsLeft: 5000 } }),
    })
}

it('favors explicit eligible support then ranks a four-person party using roster health', () => {
    const player = cleric()
    const ready = ally('ready', 100, 10)
    const fallen = ally('fallen', 0, 20)
    const wounded = ally('wounded', 30, 40)
    const stranger = ally('stranger', 1, 5)
    const partyMembers = [
        { id: player.id, hpPercent: 50 },
        { id: ready.id, hpPercent: 100 },
        { id: fallen.id, hpPercent: 0 },
        { id: wounded.id, hpPercent: 30 },
    ]
    const triage = (others: CharacterSnapshot[], preferred?: string) =>
        previewPrayerFromSnapshots(player, others, preferred, { triage: true, partyMembers }).intent
    expect(triage([ready, fallen, wounded, stranger])).toEqual({
        mode: 'revive',
        targetId: fallen.id,
    })
    expect(triage([ready, fallen, wounded, stranger], player.id)).toEqual({
        mode: 'restore',
        targetId: player.id,
    })
    expect(triage([ready, fallen, wounded, stranger], ready.id)).toEqual({
        mode: 'revive',
        targetId: fallen.id,
    })
    expect(triage([ready, wounded, stranger])).toEqual({ mode: 'restore', targetId: wounded.id })
    const remote = { ...wounded, position: { x: 80, y: 0 } }
    expect(triage([ready, remote, stranger], remote.id)).toEqual({
        mode: 'restore',
        targetId: player.id,
    })
    const nearbyWounded = ally(ready.id, 39, 10)
    partyMembers[1]!.hpPercent = 39
    expect(triage([nearbyWounded, wounded, stranger])).toEqual({
        mode: 'restore',
        targetId: wounded.id,
    })
    expect(triage([nearbyWounded, fallen, wounded, stranger], nearbyWounded.id)).toEqual({
        mode: 'restore',
        targetId: nearbyWounded.id,
    })
})

it('adds the closest affordable undead to basic self-healing despite an enemy focus', () => {
    const player = cleric(10)
    const undead = (id: string, x: number, friendly: boolean) =>
        characterFixture(id, {
            creatureType: 'undead',
            faction: friendly ? player.faction : 'monsters',
            position: { x, y: 0 },
        })
    const ally = undead('friendly-undead', 5, true)
    const hostile = undead('hostile-undead', 20, false)
    const far = undead('distant-undead', 55, false)
    const preview = () =>
        previewPrayerFromSnapshots(player, [hostile, far, ally], hostile.id, { triage: true })
    expect(preview()).toMatchObject({
        intent: { mode: 'restore', targetId: player.id },
        targetCount: 2,
        harmfulTargetIds: [ally.id],
        includesAllies: true,
    })
    player.resources.mana = { kind: 'exact', current: 9, max: 40 }
    expect(preview()).toMatchObject({ targetCount: 1, harmfulTargetIds: [] })
    player.health = { kind: 'exact', current: 32, max: 32 }
    player.resources.mana = { kind: 'exact', current: 10, max: 40 }
    expect(preview()).toMatchObject({
        intent: { mode: 'harm' },
        targetCount: 2,
        harmfulTargetIds: [ally.id, hostile.id],
    })
})

it('keeps explicitly selected graves and excludes incidental graves from woven repetition', () => {
    const player = cleric()
    const grave = graveFixture()
    const options = { abilityId: 'pray_woven' as const, graves: [grave] }
    expect(previewPrayerFromSnapshots(player, [], grave.id, options).intent).toEqual({
        mode: 'purify_grave',
        target: { kind: 'grave', id: grave.id },
    })
    const estimate = (automatic: boolean) =>
        previewPrayerFromSnapshots(player, [], grave.id, { ...options, triage: true, automatic })
    expect(estimate(false)).toMatchObject({
        intent: { mode: 'restore', targetId: player.id },
        targetCount: 2,
    })
    expect(estimate(true)).toMatchObject({
        intent: { mode: 'restore', targetId: player.id },
        targetCount: 1,
    })
})

it('shows Kara during a pinned ordinary grave purification', () => {
    const player = cleric(10)
    const grave = graveFixture()
    const undead = characterFixture('grave-guard', {
        creatureType: 'undead',
        position: { x: 20, y: 0 },
    })
    expect(
        previewPrayerFromSnapshots(player, [undead], grave.id, { graves: [grave] })
    ).toMatchObject({
        intent: { mode: 'purify_grave', target: { kind: 'grave', id: grave.id } },
        targetCount: 2,
        harmfulTargetIds: [undead.id],
    })
})
