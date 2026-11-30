import { ABILITY_DEFINITIONS, type AbilityId, type HeroClass } from '@my-game-ratata/contracts'
import { mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'

import { characterFixture } from '../../../game/testing/characterFixture'
import ActionHotbar from '../ui/ActionHotbar.vue'

afterEach(() => vi.restoreAllMocks())
const enemy = characterFixture('enemy', { faction: 'monsters', relationship: 'hostile' })
function mage() {
    return characterFixture('mage', {
        heroClass: 'arcanist',
        abilities: { known: ['spark'], cooldowns: {}, casting: null, barrier: null },
    })
}
it.each<[HeroClass, AbilityId[]]>([
    ['vanguard', []],
    ['ranger', ['shot', 'sniper_shot']],
    ['arcanist', ['spark', 'barrier']],
    ['cleric', ['pray']],
])('starts %s with a basic attack and all its known abilities', (heroClass, known) => {
    const player = characterFixture('self', {
        heroClass,
        abilities: { known, cooldowns: {}, casting: null, barrier: null },
    })
    const wrapper = mount(ActionHotbar, { props: { player, characters: [player], blocked: false } })
    try {
        const labels = ['Удар ножом', ...known.map((id) => ABILITY_DEFINITIONS[id].name)]
        const slots = wrapper.findAll('.hotbar-slot')
        expect(slots).toHaveLength(4)
        slots.forEach((slot, index) => {
            expect(slot.attributes('aria-label')).toContain(
                `${index + 1}: ${labels[index] ?? 'Пусто'}.`
            )
        })
        expect(wrapper.emitted('command')).toBeUndefined()
        expect(wrapper.emitted('cancel')).toBeUndefined()
    } finally {
        wrapper.unmount()
    }
})
it('casts once immediately, enables repetition during cooldown, and stops without another cast', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    const player = mage()
    const wrapper = mount(ActionHotbar, {
        props: { player, characters: [player, enemy], target: enemy, blocked: false },
    })
    try {
        wrapper.vm.activate(1)
        await wrapper.setProps({
            player: { ...player, abilities: { ...player.abilities!, cooldowns: { spark: 500 } } },
        })
        wrapper.vm.activate(1)
        await wrapper.setProps({ player: { ...player, control: { mode: 'none', targetId: null } } })
        wrapper.vm.activate(1)
        expect(wrapper.emitted('command')).toEqual([
            [{ type: 'use_ability', abilityId: 'spark', targetId: enemy.id }],
            [
                {
                    type: 'auto_action',
                    action: { kind: 'ability', abilityId: 'spark', targetId: enemy.id },
                },
            ],
            [{ type: 'auto_action', action: null }],
        ])
    } finally {
        wrapper.unmount()
    }
})
it('arms triage after the first prayer fills its target', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    const player = characterFixture('self', {
        heroClass: 'cleric',
        health: { kind: 'exact' as const, current: 2, max: 24 },
        abilities: { known: ['pray'], cooldowns: {}, casting: null, barrier: null },
    })
    const wrapper = mount(ActionHotbar, { props: { player, characters: [player], blocked: false } })
    try {
        wrapper.vm.activate(1)
        const healed = {
            ...player,
            health: { kind: 'exact' as const, current: 24, max: 24 },
            abilities: { ...player.abilities!, cooldowns: { pray: 2800 } },
        }
        await wrapper.setProps({ player: healed, characters: [healed] })
        wrapper.vm.activate(1)
        expect(wrapper.emitted('command')?.[1]).toEqual([
            {
                type: 'auto_action',
                action: {
                    kind: 'prayer',
                    abilityId: 'pray',
                    targeting: { mode: 'triage' },
                },
            },
        ])
    } finally {
        wrapper.unmount()
    }
})
it('can arm a meaningful prayer while waiting for mana and displays authoritative waiting', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    const player = characterFixture('self', {
        heroClass: 'cleric',
        health: { kind: 'exact' as const, current: 2, max: 24 },
        resources: {
            mana: { kind: 'percent', percent: 0, hasCapacity: true },
            energy: { kind: 'percent', percent: 100, hasCapacity: true },
        },
        resourceChecks: {
            ...characterFixture('self').resourceChecks!,
            prayers: {
                ...characterFixture('self').resourceChecks!.prayers,
                pray: { ...characterFixture('self').resourceChecks!.prayers.pray, restore: 'mana' },
            },
        },
        abilities: { known: ['pray'], cooldowns: {}, casting: null, barrier: null },
    })
    const wrapper = mount(ActionHotbar, { props: { player, characters: [player], blocked: false } })
    try {
        wrapper.vm.activate(1)
        expect(wrapper.emitted('command')).toBeUndefined()
        wrapper.vm.activate(1)
        const action = {
            kind: 'prayer',
            abilityId: 'pray',
            targeting: { mode: 'triage' },
        } as const
        expect(wrapper.emitted('command')).toEqual([[{ type: 'auto_action', action }]])
        await wrapper.setProps({
            player: {
                ...player,
                control: { mode: 'action', targetId: player.id, action, waiting: 'resources' },
            },
        })
        expect(wrapper.findAll('.hotbar-slot')[1]!.classes()).toContain('active')
        expect(wrapper.get('.hotbar-waiting').text()).toBe('Повтор: ждём ману')
        await wrapper.setProps({
            player: {
                ...player,
                control: { mode: 'action', targetId: null, action, waiting: 'target' },
            },
        })
        expect(wrapper.get('.hotbar-waiting').text()).toBe('Ждём подходящую цель')
        expect(wrapper.findAll('.hotbar-slot')[1]!.classes()).toContain('active')
        for (const waiting of ['action', null] as const) {
            await wrapper.setProps({
                player: {
                    ...player,
                    control: { mode: 'action', targetId: player.id, action, waiting },
                },
            })
            expect(wrapper.find('.hotbar-waiting').exists()).toBe(false)
            expect(wrapper.get('[aria-label="Автоповтор"]').text()).toBe('↻')
        }
        wrapper.vm.activate(1)
        expect(wrapper.emitted('command')?.at(-1)).toEqual([{ type: 'auto_action', action: null }])
    } finally {
        wrapper.unmount()
    }
})
it('retargets an optimistic prayer without restarting the repeat before acknowledgement', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    const player = characterFixture('self', {
        heroClass: 'cleric',
        health: { kind: 'exact', current: 2, max: 24 },
        abilities: { known: ['pray'], cooldowns: {}, casting: null, barrier: null },
    })
    const wrapper = mount(ActionHotbar, { props: { player, characters: [player], blocked: false } })
    try {
        wrapper.vm.activate(1)
        wrapper.vm.activate(1)
        await wrapper.setProps({ prayerFocusId: player.id, target: player })
        const action = {
            kind: 'prayer',
            abilityId: 'pray',
            targeting: { mode: 'triage', preferredTargetId: player.id },
        } as const
        expect(wrapper.emitted('command')?.at(-1)).toEqual([
            { type: 'set_prayer_focus', targetId: player.id },
        ])
        await wrapper.setProps({
            player: { ...player, control: { mode: 'action', targetId: player.id, action } },
        })
        await wrapper.setProps({ prayerFocusId: undefined, target: enemy })
        expect(wrapper.emitted('command')?.at(-1)).toEqual([
            { type: 'set_prayer_focus', targetId: null },
        ])
        expect(wrapper.findAll('.hotbar-slot')[1]!.classes()).toContain('active')
        await wrapper.setProps({ player: { ...player, control: { mode: 'none', targetId: null } } })
        expect(wrapper.findAll('.hotbar-slot')[1]!.classes()).not.toContain('active')
    } finally {
        wrapper.unmount()
    }
})
it('expires a double-press gesture at 301 ms and resets it when the target changes', async () => {
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const player = mage(),
        other = { ...enemy, id: 'other' }
    const wrapper = mount(ActionHotbar, {
        props: { player, characters: [player, enemy, other], target: enemy, blocked: false },
    })
    try {
        wrapper.vm.activate(1)
        now += 301
        wrapper.vm.activate(1)
        await wrapper.setProps({ target: other })
        wrapper.vm.activate(1)
        expect(wrapper.emitted('command')).toEqual([
            [{ type: 'use_ability', abilityId: 'spark', targetId: enemy.id }],
            [{ type: 'use_ability', abilityId: 'spark', targetId: enemy.id }],
            [{ type: 'use_ability', abilityId: 'spark', targetId: other.id }],
        ])
    } finally {
        wrapper.unmount()
    }
})
it('consumes food once per double-press gesture and allows rebinding the basic attack', async () => {
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const player = mage()
    player.inventory = [{ instanceId: 'apple', itemId: 'food' }]
    const wrapper = mount(ActionHotbar, {
        props: { player, characters: [player, enemy], target: enemy, blocked: false },
    })
    try {
        wrapper.vm.assignItem(3, 'food')
        wrapper.vm.activate(3)
        await wrapper.setProps({
            player: { ...player, inventory: [{ instanceId: 'apple-2', itemId: 'food' }] },
        })
        wrapper.vm.activate(3)
        expect(wrapper.emitted('command')).toEqual(
            Array.from({ length: 1 }, () => [
                { type: 'inventory_action', action: 'eat', itemInstanceId: 'apple' },
            ])
        )
        now += 301
        wrapper.vm.activate(3)
        expect(wrapper.emitted('command')?.at(-1)).toEqual([
            { type: 'inventory_action', action: 'eat', itemInstanceId: 'apple-2' },
        ])
        await wrapper.vm.edit(1)
        await wrapper
            .findAll('.hotbar-picker button')
            .find((button) => button.text().includes('Удар ножом'))!
            .trigger('click')
        wrapper.vm.activate(1)
        expect(wrapper.emitted('command')?.at(-1)).toEqual([
            { type: 'auto_action', action: { kind: 'attack', targetId: enemy.id, once: true } },
        ])
    } finally {
        wrapper.unmount()
    }
})

it('keeps automatic repetition on one slot when the same ability is bound twice', async () => {
    const player = mage()
    const wrapper = mount(ActionHotbar, {
        props: { player, characters: [player, enemy], target: enemy, blocked: false },
    })
    try {
        await wrapper.vm.edit(2)
        await wrapper.get('.hotbar-picker button').trigger('click')
        wrapper.vm.activate(1)
        wrapper.vm.activate(1)
        const action = { kind: 'ability', abilityId: 'spark', targetId: enemy.id } as const
        await wrapper.setProps({
            player: {
                ...player,
                control: { mode: 'action', targetId: enemy.id, action, waiting: 'cooldown' },
            },
        })
        expect(wrapper.findAll('.hotbar-slot.active')).toHaveLength(1)
        expect(wrapper.findAll('.hotbar-slot')[1]!.classes()).toContain('active')
        wrapper.vm.activate(2)
        expect(wrapper.emitted('command')?.slice(-2)).toEqual([
            [{ type: 'auto_action', action: null }],
            [{ type: 'use_ability', abilityId: 'spark', targetId: enemy.id }],
        ])
        wrapper.vm.activate(2)
        await wrapper.vm.$nextTick()
        expect(wrapper.emitted('command')?.at(-1)).toEqual([{ type: 'auto_action', action }])
        expect(wrapper.findAll('.hotbar-slot.active')).toHaveLength(1)
        expect(wrapper.findAll('.hotbar-slot')[2]!.classes()).toContain('active')
        wrapper.vm.activate(2)
        expect(wrapper.emitted('command')?.at(-1)).toEqual([{ type: 'auto_action', action: null }])
    } finally {
        wrapper.unmount()
    }
})

it('fires Shot forward without selecting a target and previews the shared facing range', async () => {
    const player = characterFixture('ranger', {
        heroClass: 'ranger',
        basicAttackKind: 'melee',
        facing: 'left',
        position: { x: 100, y: 100 },
        abilities: { known: ['shot'], cooldowns: {}, barrier: null, casting: null },
    })
    const wrapper = mount(ActionHotbar, { props: { player, characters: [player], blocked: false } })
    try {
        expect(wrapper.findAll('.hotbar-slot')[1]!.attributes('title')).toContain(
            'Быстрый выстрел вперёд ←'
        )
        expect(wrapper.emitted('shotPreviewChange')?.at(-1)).toEqual([
            { origin: { x: 100, y: 100 }, endpoint: { x: 36, y: 100 } },
        ])
        wrapper.vm.activate(1)
        wrapper.vm.activate(1)
        expect(wrapper.emitted('command')).toEqual([
            [{ type: 'use_ability', abilityId: 'shot' }],
            [{ type: 'auto_action', action: { kind: 'ability', abilityId: 'shot' } }],
        ])
        await wrapper.setProps({ target: enemy, characters: [player, enemy] })
        expect(wrapper.emitted('shotPreviewChange')?.at(-1)).toEqual([undefined])
        wrapper.vm.resetGesture()
        wrapper.vm.activate(1)
        expect(wrapper.emitted('command')?.at(-1)).toEqual([
            { type: 'use_ability', abilityId: 'shot', targetId: enemy.id },
        ])
        await wrapper.setProps({ blocked: true, target: undefined })
        expect(wrapper.emitted('shotPreviewChange')?.at(-1)).toEqual([undefined])
    } finally {
        wrapper.unmount()
    }
})
