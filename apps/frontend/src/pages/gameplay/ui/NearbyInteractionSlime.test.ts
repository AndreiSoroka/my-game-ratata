import { flushPromises, mount } from '@vue/test-utils'
import { expect, it } from 'vitest'

import { characterFixture, worldFixture } from '../../../game/testing/characterFixture'
import NearbyInteraction from './NearbyInteraction.vue'

it('requires selecting the dangerous devour action even for a meal-only corpse', async () => {
    const player = characterFixture('slime', {
        archetype: 'slime',
        canStartSlimeMeal: true,
    })
    const corpseId = 'corpse:player_2:1'
    const snapshot = worldFixture([player])
    snapshot.chests = [
        {
            id: corpseId,
            kind: 'corpse',
            title: 'Тело путника',
            edible: true,
            mealOnly: true,
            itemCount: 0,
            position: { x: 0, y: 20 },
            state: 'closed',
        },
    ]
    const wrapper = mount(NearbyInteraction, {
        props: { snapshot, player, characters: [], blocked: false },
        attachTo: document.body,
    })
    try {
        wrapper.vm.openMenu()
        await flushPromises()
        expect(wrapper.emitted('command')).toEqual([[{ type: 'move_input', axis: { x: 0, y: 0 } }]])
        const eat = wrapper.get('[role="menuitem"]')
        expect(eat.text()).toContain('Поглотить тело')
        await eat.trigger('keydown', { code: 'KeyF', key: 'f', repeat: true })
        expect(wrapper.emitted('command')).toHaveLength(1)
        await eat.trigger('click')
        expect(wrapper.emitted('command')?.at(-1)).toEqual([
            { type: 'slime_eat', targetKind: 'corpse', targetId: corpseId },
        ])
    } finally {
        wrapper.unmount()
    }
})
