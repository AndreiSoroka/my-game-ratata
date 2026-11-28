import type { ItemDefinition, ItemId } from './inventory'

export const HERB_KINDS = ['healing', 'poisonous', 'common', 'magical'] as const
export type HerbKind = (typeof HERB_KINDS)[number]

export const HERB_ITEM_IDS = {
    healing: 'herbs',
    poisonous: 'poisonous_herb',
    common: 'common_herb',
    magical: 'magical_herb',
} as const satisfies Record<HerbKind, ItemId>

export function isHerbItemId(id: ItemId): boolean {
    return HERB_KINDS.some((kind) => HERB_ITEM_IDS[kind] === id)
}

export const HERB_ITEM_DEFINITIONS = {
    herbs: {
        id: 'herbs',
        name: 'Лечебные травы',
        maxStack: 9,
        description: 'Материал для походной еды. До 9 единиц в ячейке.',
    },
    poisonous_herb: {
        id: 'poisonous_herb',
        name: 'Ядовитая трава',
        maxStack: 9,
        description: 'Ношение в сумке вызывает отравление без нужной звезды.',
    },
    common_herb: {
        id: 'common_herb',
        name: 'Простая трава',
        maxStack: 9,
    },
    magical_herb: {
        id: 'magical_herb',
        name: 'Магическая трава',
        maxStack: 9,
    },
    unknown_herb: {
        id: 'unknown_herb',
        name: 'Какая-то трава',
        maxStack: 9,
    },
} as const satisfies Record<
    (typeof HERB_ITEM_IDS)[HerbKind] | 'unknown_herb',
    ItemDefinition
>
