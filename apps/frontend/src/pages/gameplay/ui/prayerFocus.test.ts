import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'

import { characterFixture, worldFixture } from '../../../game/testing/characterFixture'
import { graveFixture } from '../../../game/testing/graveFixture'
import GameplayOverlay from './GameplayOverlay.vue'

it('prioritizes a manually selected ally or grave for the next prayer', async () => {
    const player = characterFixture('self', {
        heroClass: 'cleric',
        health: { kind: 'exact', current: 5, max: 24 },
        abilities: { known: ['pray'], cooldowns: {}, casting: null, barrier: null },
    })
    const friend = characterFixture('friend', { position: { x: 12, y: 0 } })
    const enemy = characterFixture('skeleton', {
        position: { x: 24, y: 0 },
        creatureType: 'undead',
        faction: 'monsters',
        relationship: 'hostile',
    })
    const characters = [player, friend, enemy]
    const grave = graveFixture({ position: { x: 0, y: -24 } })
    const sendCommand = vi.fn<() => void>()
    const wrapper = mount(GameplayOverlay, {
        props: {
            player,
            characters,
            snapshot: { ...worldFixture(characters), graves: [grave] },
            blocked: false,
            nearbyTargetKey: `character:${enemy.id}`,
            game: {
                sendCommand,
                setCombatTarget: vi.fn<() => void>(),
                isInteractionVisible: () => true,
            } as never,
        },
        global: { stubs: { SpeechBubbles: true } },
    })
    let time = 1000
    const now = vi.spyOn(performance, 'now').mockImplementation(() => time)
    const press = (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code }))
    const cast = (preferredTargetId?: string) => {
        time += 301
        press('Digit2')
        expect(sendCommand).toHaveBeenLastCalledWith({
            type: 'use_ability',
            abilityId: 'pray',
            targeting: {
                mode: 'triage',
                ...(preferredTargetId === undefined ? {} : { preferredTargetId }),
            },
        })
    }
    try {
        cast()
        press('KeyE')
        await wrapper.vm.$nextTick()
        expect(wrapper.vm.selectedId).toBe(enemy.id)
        cast()
        press('Tab')
        await wrapper.vm.$nextTick()
        cast(friend.id)
        wrapper.vm.select(friend.id)
        await wrapper.vm.$nextTick()
        cast(friend.id)
        press('KeyQ')
        await wrapper.vm.$nextTick()
        cast(player.id)

        press('Digit2')
        await wrapper.vm.$nextTick()
        sendCommand.mockClear()
        press('Tab')
        await wrapper.vm.$nextTick()
        expect(sendCommand.mock.calls).toEqual([
            [{ type: 'set_prayer_focus', targetId: friend.id }],
        ])
        press('KeyE')
        await wrapper.vm.$nextTick()
        expect(sendCommand.mock.calls).toEqual([
            [{ type: 'set_prayer_focus', targetId: friend.id }],
            [{ type: 'set_prayer_focus', targetId: null }],
        ])
        expect(wrapper.findAll('.hotbar-slot')[1]!.classes()).toContain('active')
        wrapper.vm.selectGrave(grave.id)
        await wrapper.vm.$nextTick()
        expect(sendCommand).toHaveBeenLastCalledWith({
            type: 'set_prayer_focus',
            target: { kind: 'grave', id: grave.id },
        })
        expect(wrapper.findAll('.hotbar-slot')[1]!.classes()).toContain('active')
        press('KeyQ')
        await wrapper.vm.$nextTick()
        press('KeyQ')
        await wrapper.vm.$nextTick()
        press('Escape')
        expect(sendCommand).toHaveBeenLastCalledWith({ type: 'cancel_control' })
        await wrapper.vm.$nextTick()
        expect(wrapper.findAll('.hotbar-slot')[1]!.classes()).not.toContain('active')
    } finally {
        now.mockRestore()
        wrapper.unmount()
    }
})
