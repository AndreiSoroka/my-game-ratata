import './dungeonPreview.css'

import type { Meta, StoryObj } from '@storybook/web-components-vite'

import { type DungeonPreviewOptions, renderDungeonPreview } from './renderDungeonPreview'

const meta = {
    title: 'Game/Dungeons',
    args: {
        seed: 'ratata-debug',
        size: 'large',
        depth: 5,
        floor: 1,
        maximumRooms: true,
        revealSecrets: false,
        doorsOpen: false,
        showEncounters: true,
        portableLight: 'lantern',
        wallLights: true,
    },
    argTypes: {
        seed: { control: 'text', description: 'Сид генератора подземелья' },
        size: {
            name: 'Базовый размер',
            control: 'select',
            options: ['small', 'medium', 'large'],
            description: 'Базовый размер подземелья влияет на размеры отдельных этажей',
        },
        depth: {
            control: { type: 'number', min: 1, max: 5, step: 1 },
            description: 'Число этажей. Для малого базового размера минимум два',
        },
        floor: {
            control: { type: 'number', min: 1, max: 5, step: 1 },
            description: 'Этаж для осмотра',
        },
        maximumRooms: {
            control: 'boolean',
            description: 'Максимум комнат для размера каждого этажа',
        },
        revealSecrets: { control: 'boolean', description: 'Результат раскрытия тайников' },
        doorsOpen: { control: 'boolean', description: 'Показать двери открытыми' },
        showEncounters: { control: 'boolean', description: 'Показать мобов, ловушки и сундуки' },
        portableLight: {
            control: 'select',
            options: ['lantern', 'torch', 'none'],
            description: 'Переносной источник света',
        },
        wallLights: { control: 'boolean', description: 'Свет настенных факелов' },
    },
} satisfies Meta<DungeonPreviewOptions>

export default meta
type Story = StoryObj<DungeonPreviewOptions>

export const Default: Story = {
    name: 'Этаж подземелья',
    args: { seed: 'dungeon-9' },
    render: (args, context) => renderDungeonPreview(context.canvasElement, args, 'overview'),
    parameters: { controls: { exclude: ['portableLight', 'wallLights'] } },
}

export const Lighting: Story = {
    name: 'Освещение подземелья',
    render: (args, context) => renderDungeonPreview(context.canvasElement, args, 'lighting'),
    parameters: { controls: { exclude: ['showEncounters'] } },
}
