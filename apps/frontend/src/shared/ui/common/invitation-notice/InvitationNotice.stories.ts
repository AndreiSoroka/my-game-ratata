import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { fn } from 'storybook/test'
import { h } from 'vue'

import { renderVueStory } from '@/shared/lib/storybook'
import { lightUiColors } from '@/shared/ui/theme'

import InvitationNotice from './InvitationNotice.vue'

const messages = {
    empty: () =>
        h('span', {
            style: {
                display: 'inline-block',
                backgroundColor: lightUiColors.bar.health.color,
                width: '96px',
                height: '12px',
            },
        }),
    text: () => 'Мира приглашает вас в отряд.',
    emphasis: () => [h('strong', 'Мира'), ' приглашает вас в отряд.'],
}

interface StoryArgs {
    title: string
    primaryLabel: string
    secondaryLabel: string
    message: keyof typeof messages
    onPrimary: () => void
    onSecondary: () => void
}

const meta = {
    title: 'Shared/Common/InvitationNotice',
    args: {
        title: 'Приглашение в отряд',
        primaryLabel: 'Принять приглашение',
        secondaryLabel: 'Отклонить',
        message: 'emphasis',
        onPrimary: fn().mockName('primary'),
        onSecondary: fn().mockName('secondary'),
    },
    argTypes: {
        title: { control: 'text' },
        primaryLabel: { control: 'text' },
        secondaryLabel: { control: 'text' },
        message: {
            name: 'Сообщение (default)',
            control: {
                type: 'select',
                labels: { empty: 'Пустой span', text: 'Текст', emphasis: 'Текст с именем' },
            },
            options: Object.keys(messages),
        },
        onPrimary: { control: false, table: { disable: true } },
        onSecondary: { control: false, table: { disable: true } },
    },
    render({ message, ...props }) {
        const host = renderVueStory(
            { render: () => h(InvitationNotice, props, { default: messages[message] }) },
            {}
        )
        host.style.maxWidth = '340px'
        return host
    },
} satisfies Meta<StoryArgs>

export default meta
type Story = StoryObj<StoryArgs>

export const Default: Story = {}
