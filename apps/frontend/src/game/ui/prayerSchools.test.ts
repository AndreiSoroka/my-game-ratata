import {
    type CharacterSnapshot,
    type PrayerAbilityId,
    prayerAbilityIds,
    previewPrayerFromSnapshots,
} from '@my-game-ratata/contracts'
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'

import ActionHotbar from '../../pages/gameplay/ui/ActionHotbar.vue'
import { trainingPrayerHighlight } from '../runtime/trainingGuides'
import { characterFixture } from '../testing/characterFixture'
import { developmentCharacterFixture } from '../testing/developmentFixture'
import { graveFixture } from '../testing/graveFixture'
import { gravePrayerPreview } from './graveInteractions'
import { prayerLearningActions } from './nearbyCharacterActions'
import { preferredPrayer } from './prayerSelection'

function allPrayers(): CharacterSnapshot {
    const player = developmentCharacterFixture()
    player.abilities = {
        known: [...prayerAbilityIds],
        cooldowns: {},
        casting: null,
        barrier: null,
        prayers: Object.fromEntries(
            prayerAbilityIds.map((id, index) => [
                id,
                {
                    radius: 48 + index * 16,
                    durationMs: 3000,
                    manaCost: 5,
                    area: false,
                    harm: false,
                },
            ])
        ),
    }
    player.health = { kind: 'exact', current: 10, max: 20 }
    player.resources = {
        energy: { kind: 'exact', current: 10, max: 100 },
        mana: { kind: 'exact', current: 10, max: 40 },
    }
    return player
}
it('resolves each spell by its school even when primary affiliation differs', () => {
    const player = allPrayers()
    player.progression!.deity.id = 'grave'
    const undead = characterFixture('undead', {
        creatureType: 'undead',
        health: { kind: 'exact', current: 5, max: 20 },
        resources: {
            mana: { kind: 'percent', percent: 40, hasCapacity: true },
            energy: { kind: 'percent', percent: 40, hasCapacity: true },
        },
    })
    expect(
        previewPrayerFromSnapshots(player, [undead], player.id, { abilityId: 'pray' }).intent
    ).toEqual({ mode: 'restore', targetId: player.id })
    expect(
        previewPrayerFromSnapshots(player, [undead], undead.id, { abilityId: 'pray' }).intent
    ).toEqual({ mode: 'devotion' })
    for (const abilityId of ['pray_road', 'pray_lantern', 'pray_grave'] as const) {
        const preview = previewPrayerFromSnapshots(player, [undead], undead.id, { abilityId })
        expect(preview.intent).toEqual({ mode: 'restore', targetId: undead.id })
        expect(preview.abilityId).toBe(abilityId)
    }
})
it.each(['pray_road', 'pray_lantern', 'pray_grave'] as const)(
    'rejects a pinned grave for %s without substituting an injured ally',
    (abilityId) => {
        const player = allPrayers(),
            grave = graveFixture()
        const preview = previewPrayerFromSnapshots(player, [], grave.id, {
            abilityId,
            graves: [grave],
        })
        expect(preview.intent).toBeNull()
        expect(preview.unavailableReason).toBe('Эта молитва не очищает могилы.')
        expect(gravePrayerPreview(player, grave, true, [], undefined, abilityId).intent).toBeNull()
    }
)
it('checks learning, cooldown and affordability per school', () => {
    const player = allPrayers()
    player.abilities!.cooldowns.pray = 1000
    player.resourceChecks!.prayers.pray.restore = 'mana'
    expect(
        previewPrayerFromSnapshots(player, [], player.id, { abilityId: 'pray' }).unavailableReason
    ).toBeTruthy()
    expect(
        previewPrayerFromSnapshots(player, [], player.id, { abilityId: 'pray_road' })
            .unavailableReason
    ).toBeNull()
    player.abilities!.known = ['pray_road']
    expect(
        previewPrayerFromSnapshots(player, [], player.id, { abilityId: 'pray_lantern' })
            .unavailableReason
    ).toBe('Молитва не изучена.')
})
it('teaches only exact spells attained by the selected living teacher', () => {
    const student = characterFixture('student'),
        teacher = allPrayers()
    expect(prayerLearningActions(teacher, student).map((action) => action.command)).toEqual(
        prayerAbilityIds.map((abilityId) => ({
            type: 'learn_ability',
            abilityId,
            targetId: teacher.id,
        }))
    )
    teacher.abilities!.known = ['pray']
    expect(prayerLearningActions(teacher, student)).toHaveLength(1)
    teacher.alive = false
    expect(prayerLearningActions(teacher, student)).toEqual([])
})
it('chooses the training radius from casting, auto, last use, healing, then first known', () => {
    const player = allPrayers()
    expect(preferredPrayer(player)).toBe('pray')
    player.abilities!.lastPrayerAbilityId = 'pray_road'
    expect(preferredPrayer(player)).toBe('pray_road')
    player.control = {
        mode: 'action',
        targetId: null,
        action: { kind: 'prayer', abilityId: 'pray_lantern', intent: { mode: 'devotion' } },
        waiting: null,
    }
    expect(preferredPrayer(player)).toBe('pray_lantern')
    player.abilities!.casting = {
        abilityId: 'pray_grave',
        mode: 'restore',
        targetId: 'undead',
        startedAt: 0,
        completesAt: 3000,
    }
    expect(trainingPrayerHighlight(player)).toMatchObject({ abilityId: 'pray_grave', radius: 96 })
    player.abilities!.casting = null
    player.control = { mode: 'none', targetId: null }
    delete player.abilities!.lastPrayerAbilityId
    player.abilities!.known = ['pray_lantern']
    expect(preferredPrayer(player)).toBe('pray_lantern')
})
it('binds four separate slots and pins the school in single and repeated prayer commands', async () => {
    const player = allPrayers()
    player.health = { kind: 'percent', percent: 100 }
    player.resources = {
        mana: { kind: 'percent', percent: 100, hasCapacity: true },
        energy: { kind: 'percent', percent: 100, hasCapacity: true },
    }
    const view = mount(ActionHotbar, { props: { player, characters: [], blocked: false } })
    try {
        for (const [index, abilityId] of prayerAbilityIds.entries()) {
            await view.vm.edit(index)
            await view.findAll('.hotbar-picker [data-dialog-action]')[index]!.trigger('click')
            view.vm.activate(index)
            expect(view.emitted('command')?.at(-1)).toEqual([
                { type: 'use_ability', abilityId, targeting: { mode: 'triage' } },
            ])
        }
        const abilityId: PrayerAbilityId = 'pray_grave'
        view.vm.activate(3)
        expect(view.emitted('command')?.at(-1)).toEqual([
            {
                type: 'auto_action',
                action: { kind: 'prayer', abilityId, targeting: { mode: 'triage' } },
            },
        ])
    } finally {
        view.unmount()
    }
})

it('casts only the selected hostile at the fixed Ash Brand range through the ordinary hotbar', async () => {
    const player = allPrayers()
    player.abilities!.prayers!.pray_grave!.harm = true
    player.abilities!.prayers!.pray_grave!.targetLimit = 2
    const enemy = characterFixture('ash-brand', {
        creatureType: 'ooze',
        faction: 'monsters',
        relationship: 'hostile',
        position: { x: player.position.x + 40, y: player.position.y },
    })
    const other = { ...enemy, id: 'other' }
    const friend = { ...enemy, id: 'friendly', relationship: 'friendly' as const }
    const far = {
        ...enemy,
        id: 'far',
        position: { x: player.position.x + 70, y: player.position.y },
    }
    const characters = [enemy, other, friend, far]
    const options = { abilityId: 'pray_grave' as const }
    expect(previewPrayerFromSnapshots(player, characters, enemy.id, options)).toMatchObject({
        intent: { mode: 'harm', targetId: enemy.id },
        harmfulTargetIds: [enemy.id],
        radius: 48,
        durationMs: 1500,
    })
    for (const excluded of [friend, far]) {
        expect(previewPrayerFromSnapshots(player, characters, excluded.id, options).intent).toEqual(
            { mode: 'devotion' }
        )
    }
    const view = mount(ActionHotbar, {
        props: { player, target: enemy, prayerFocusId: enemy.id, characters, blocked: false },
    })
    try {
        await view.vm.edit(0)
        await view.findAll('.hotbar-picker [data-dialog-action]')[3]!.trigger('click')
        view.vm.activate(0)
        expect(view.emitted('command')?.at(-1)).toEqual([
            {
                type: 'use_ability',
                abilityId: 'pray_grave',
                targeting: { mode: 'triage', preferredTargetId: enemy.id },
            },
        ])
    } finally {
        view.unmount()
    }
})

it.each(['pray_road', 'pray_lantern', 'pray_grave'] as const)(
    'shows the nearest useful ally for %s with an unsuitable preference',
    (abilityId) => {
        const player = allPrayers()
        const enemy = characterFixture('enemy', { faction: 'monsters' })
        const far = characterFixture('far', {
            creatureType: 'undead',
            position: { x: player.position.x + 30, y: player.position.y },
            health: { kind: 'exact', current: 10, max: 20 },
            resources: player.resources,
        })
        const near = { ...far, id: 'near', position: player.position }
        const preview = previewPrayerFromSnapshots(player, [enemy, far, near], enemy.id, {
            abilityId,
            triage: true,
        })
        expect(preview).toMatchObject({
            intent: { mode: 'restore', targetId: near.id },
            unavailableReason: null,
        })
    }
)

it('previews Ash revival with its own reach and shows the second heal only when affordable', () => {
    const player = allPrayers()
    const prayers = player.abilities!.prayers!
    prayers.pray_grave!.ashRevival = { radius: 64, durationMs: 2700 }
    prayers.pray_grave!.targetLimit = 2
    player.progression!.resurrectionSchools = ['pray_grave']
    const dead = characterFixture('fallen', {
        alive: false,
        creatureType: 'undead',
        position: { x: player.position.x + 63, y: player.position.y },
        life: { retired: false, reviveMsLeft: 60_000, reviveUntil: 60_000 },
    })
    const options = { abilityId: 'pray_grave' as const }
    expect(previewPrayerFromSnapshots(player, [dead], dead.id, options)).toMatchObject({
        intent: { mode: 'revive', targetId: dead.id },
        manaCost: 20,
        radius: 64,
        durationMs: 2700,
    })
    dead.position.x += 2
    expect(previewPrayerFromSnapshots(player, [dead], dead.id, options).intent).toEqual({
        mode: 'devotion',
    })
    const living = [1, 2].map((id) =>
        characterFixture(String(id), {
            creatureType: 'undead',
            health: { kind: 'percent', percent: 50 },
        })
    )
    player.resourceChecks!.ashSecondHeal = false
    expect(previewPrayerFromSnapshots(player, living, living[0]!.id, options)).toMatchObject({
        manaCost: 5,
        targetCount: 1,
    })
    player.resourceChecks!.ashSecondHeal = true
    expect(previewPrayerFromSnapshots(player, living, living[0]!.id, options)).toMatchObject({
        manaCost: 10,
        targetCount: 2,
    })
})

it('reserves the Ash HP cost for a reachable wounded skeleton and skips it when unaffordable', () => {
    const player = allPrayers()
    player.abilities!.prayers!.pray_grave!.targetLimit = 2
    player.resourceChecks!.ashSecondHeal = true
    const health = { kind: 'percent', percent: 40 } as const
    const skeleton = characterFixture('skeleton', {
        archetype: 'skeleton',
        creatureType: 'undead',
        health,
        position: { x: player.position.x + 8, y: player.position.y },
    })
    const zombie = characterFixture('zombie', {
        archetype: 'fat_zombie',
        creatureType: 'undead',
        health,
        position: { x: player.position.x + 16, y: player.position.y },
    })
    const options = { abilityId: 'pray_grave' as const }
    const characters = [skeleton, zombie]
    player.health = { kind: 'exact', current: 1, max: 20 }
    expect(previewPrayerFromSnapshots(player, characters, skeleton.id, options)).toMatchObject({
        intent: { mode: 'restore', targetId: skeleton.id },
        spendsCasterHp: true,
        unavailableReasonMessage: { key: 'authored.prayer.preview.ashHealHp' },
    })

    player.health = health
    player.resourceChecks!.ashHealHpAvailable = false
    const auto = previewPrayerFromSnapshots(player, characters, undefined, options)
    expect(auto).toMatchObject({
        intent: { mode: 'restore', targetId: zombie.id },
        manaCost: 5,
        targetCount: 1,
        unavailableReason: null,
    })
    expect(auto.spendsCasterHp).toBeUndefined()
    expect(
        previewPrayerFromSnapshots(player, characters, skeleton.id, { ...options, triage: true })
    ).toEqual(auto)
    expect(
        previewPrayerFromSnapshots(player, [skeleton], skeleton.id, {
            ...options,
            triage: true,
            automatic: true,
        })
    ).toMatchObject({ intent: { mode: 'devotion' }, targetCount: 0 })

    player.resourceChecks!.ashHealHpAvailable = true
    expect(previewPrayerFromSnapshots(player, characters, zombie.id, options)).toMatchObject({
        intent: { mode: 'restore', targetId: zombie.id },
        manaCost: 10,
        targetCount: 2,
        spendsCasterHp: true,
        unavailableReason: null,
    })
    expect(
        previewPrayerFromSnapshots(player, characters, skeleton.id, {
            ...options,
            canReach: () => false,
        }).spendsCasterHp
    ).toBeUndefined()

    player.archetype = 'skeleton'
    player.creatureType = 'undead'
    const selfSecondary = previewPrayerFromSnapshots(player, characters, zombie.id, options)
    expect(selfSecondary.targetCount).toBe(2)
    expect(selfSecondary.spendsCasterHp).toBeUndefined()
})

it('shows the Ash HP price and refusal while sending the preferred focus for server triage', async () => {
    const player = allPrayers()
    player.abilities!.known = ['pray_grave']
    const target = characterFixture('skeleton', {
        archetype: 'skeleton',
        creatureType: 'undead',
        health: { kind: 'percent', percent: 40 },
        position: player.position,
    })
    const view = mount(ActionHotbar, {
        props: { player, prayerFocusId: target.id, characters: [target], blocked: false },
    })
    try {
        await view.vm.edit(0)
        await view.get('.hotbar-picker [data-dialog-action]').trigger('click')
        expect(view.get('.hotbar-slot').attributes('aria-description')).toContain(
            '5 MP + своё здоровье при успехе'
        )
        await view.setProps({
            player: {
                ...player,
                resourceChecks: { ...player.resourceChecks!, ashHealHpAvailable: false },
            },
        })
        expect(view.get('.hotbar-slot').attributes('aria-description')).toBe(
            'Недостаточно здоровья для исцеления скелета.'
        )
        view.vm.activate(0)
        expect(view.emitted('command')).toEqual([
            [
                {
                    type: 'use_ability',
                    abilityId: 'pray_grave',
                    targeting: { mode: 'triage', preferredTargetId: target.id },
                },
            ],
        ])
    } finally {
        view.unmount()
    }
})
