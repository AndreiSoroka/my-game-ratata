import {
    CHEST_CAPACITY,
    type ChestContainerSnapshot,
    storageCapacities,
} from '@my-game-ratata/contracts'
import type { Meta, StoryObj } from '@storybook/web-components-vite'

import { characterFixture } from '@/game/testing/characterFixture'
import { renderVueStory } from '@/shared/lib/storybook'

import ChestContainer from './ChestContainer.vue'

type Args = InstanceType<typeof ChestContainer>['$props']
const player = characterFixture('owner', {
    inventory: [{ instanceId: 'axe', itemId: 'axe', durability: 700 }],
})
const barrelPlayer = characterFixture('owner', {
    inventory: [...player.inventory, { instanceId: 'brushwood', itemId: 'brushwood' }],
})
const chest: ChestContainerSnapshot = {
    kind: 'barrel',
    chestId: 'supplies',
    title: 'Бочка общих припасов',
    capacity: storageCapacities.barrel,
    items: [
        { instanceId: 'wood', itemId: 'wood' },
        { instanceId: 'fiber', itemId: 'fiber' },
    ],
}
const meta = {
    title: 'Pages/Gameplay/ChestContainer',
    args: { player: barrelPlayer, chest },
    argTypes: { player: { control: 'object' }, chest: { control: 'object' } },
} satisfies Meta<Args>
export default meta
type Story = StoryObj<Args>

export const Default: Story = {
    render(args) {
        const host = renderVueStory(ChestContainer, args, { padding: '0' })
        host.style.minHeight = '100dvh'
        return host
    },
}
export const Barrel: Story = { ...Default }
export const EmptyBarrel: Story = { ...Default, args: { chest: { ...chest, items: [] } } }

export const FullJar: Story = {
    ...Default,
    args: {
        chest: {
            kind: 'jar',
            chestId: 'jar',
            capacity: storageCapacities.jar,
            items: [
                { instanceId: 'jar-grain', itemId: 'grain', quantity: 6 },
                { instanceId: 'jar-wheat-seed', itemId: 'wheat_seed' },
                { instanceId: 'jar-herbs', itemId: 'herbs' },
                { instanceId: 'jar-common-herb', itemId: 'common_herb' },
            ],
        },
        player: characterFixture('owner', {
            inventory: [
                ...player.inventory,
                { instanceId: 'bag-grain', itemId: 'grain', quantity: 2 },
                { instanceId: 'bag-magical-herb', itemId: 'magical_herb' },
            ],
        }),
    },
}

const fullChest: ChestContainerSnapshot = {
    kind: 'chest',
    chestId: 'full-chest',
    capacity: CHEST_CAPACITY,
    items: [
        { instanceId: 'chest-herbs', itemId: 'herbs', quantity: 6 },
        { instanceId: 'boots', itemId: 'boots' },
        { instanceId: 'grain', itemId: 'grain', quantity: 9 },
        { instanceId: 'food', itemId: 'food' },
        { instanceId: 'seeds', itemId: 'wheat_seed', quantity: 9 },
        ...Array.from({ length: CHEST_CAPACITY - 5 }, (_, index) => ({
            instanceId: `wood-${index}`,
            itemId: 'wood' as const,
        })),
    ],
}
export const FullChest: Story = {
    ...Default,
    args: {
        chest: fullChest,
        player: characterFixture('owner', {
            inventory: [
                ...player.inventory,
                { instanceId: 'bag-herbs', itemId: 'herbs', quantity: 2 },
            ],
        }),
    },
}
