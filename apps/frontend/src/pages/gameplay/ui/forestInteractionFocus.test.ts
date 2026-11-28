import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'

import {
    adventureFixture,
    characterFixture,
    worldFixture,
} from '../../../game/testing/characterFixture'
import GameplayOverlay from './GameplayOverlay.vue'
import NearbyInteraction from './NearbyInteraction.vue'

function forestryFixture() {
    const player = characterFixture('self', {
        control: {
            mode: 'action',
            targetId: 'tree',
            action: { kind: 'gather', nodeId: 'tree' },
            waiting: 'cooldown',
        },
    })
    const snapshot = { ...worldFixture([player]), adventure: adventureFixture() }
    snapshot.adventure.resourceNodes = [
        {
            id: 'tree',
            kind: 'wood',
            source: 'tree',
            phase: 'ready',
            remaining: 7,
            locationId: 'map-2-2',
            position: { x: 0, y: 38 },
        },
    ]
    return { player, snapshot }
}

it('keeps a nearer apple from taking the current tree prompt and ignores another F', async () => {
    const { player, snapshot } = forestryFixture()
    const dropped = {
        ...snapshot,
        items: [{ id: 'apple', itemId: 'food' as const, position: { x: 0, y: 8 } }],
    }
    const wrapper = mount(NearbyInteraction, {
        props: { snapshot, player, characters: [], blocked: false },
        attachTo: document.body,
    })
    const focus = () => wrapper.emitted('targetChange')?.at(-1)
    try {
        expect(focus()?.[0]).toMatchObject({ key: 'resource:tree' })
        await wrapper.setProps({ snapshot: dropped })
        expect(focus()?.[0]).toMatchObject({ key: 'resource:tree' })
        wrapper.vm.openMenu()
        expect(wrapper.emitted('command')).toBeUndefined()

        await wrapper.setProps({
            snapshot: {
                ...dropped,
                adventure: {
                    ...snapshot.adventure,
                    resourceNodes: snapshot.adventure.resourceNodes.map((node) => ({
                        ...node,
                        phase: 'stump',
                        remaining: 0,
                    })),
                },
            },
        })
        expect(focus()).toEqual([undefined])
        wrapper.vm.openMenu()
        expect(wrapper.emitted('command')).toBeUndefined()

        await wrapper.setProps({ player: { ...player, control: { mode: 'none', targetId: null } } })
        expect(focus()?.[0]).toMatchObject({ key: 'item:apple' })
        wrapper.vm.openMenu()
        expect(wrapper.emitted('command')?.at(-1)).toEqual([
            { type: 'pickup_item', worldItemId: 'apple' },
        ])
    } finally {
        wrapper.unmount()
    }
})

it('lets gathering survive passive loss of either focus and cancels it on explicit self-selection', async () => {
    const { player, snapshot } = forestryFixture()
    const sendCommand = vi.fn<() => void>()
    const wrapper = mount(GameplayOverlay, {
        props: {
            player,
            characters: [player],
            snapshot,
            blocked: false,
            nearbyTargetKey: 'resource:tree',
            game: { sendCommand, setCombatTarget: vi.fn<() => void>() } as never,
        },
        global: { stubs: { SpeechBubbles: true } },
    })
    try {
        await wrapper.setProps({ nearbyTargetKey: undefined })
        expect(sendCommand).not.toHaveBeenCalled()
        expect(wrapper.vm.selectKey('resource:tree')).toBe(true)
        await wrapper.vm.$nextTick()
        sendCommand.mockClear()
        await wrapper.setProps({ snapshot: { ...snapshot, adventure: adventureFixture() } })
        expect(wrapper.vm.selectedKey).toBeUndefined()
        expect(sendCommand).not.toHaveBeenCalled()

        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }))
        expect(wrapper.vm.selectedKey).toBe('character:self')
        expect(sendCommand).toHaveBeenCalledExactlyOnceWith({ type: 'cancel_control' })
    } finally {
        wrapper.unmount()
    }
})
