import type { ItemDefinition } from './inventory'

export const clothingItemIds = [
    'boots',
    'warrior_boots',
    'traveler_boots',
    'padded_armor',
    'chainmail',
    'scout_jacket',
] as const

const bootCondition = {
    maxDurability: 1000,
    fullRepairPrice: 8,
    durabilityWear: { walkPixels: 960, hit: 1 },
}

const bodyCondition = {
    maxDurability: 1000,
    fullRepairPrice: 8,
    durabilityWear: { hit: 1 },
}

export const CLOTHING_ITEMS = {
    boots: {
        ...bootCondition,
        equipmentSlots: ['boots'],
        id: 'boots',
        name: 'Old Boots',
        description: 'Дальность слышимости шагов снижена на 10%.',
        price: 18,
        statBonuses: { footstepRadiusMultiplier: 0.9 },
    },
    warrior_boots: {
        ...bootCondition,
        equipmentSlots: ['boots'],
        id: 'warrior_boots',
        name: 'Сапоги воина',
        description: '+10 п.п. к шансу уклонения.',
        price: 24,
        statBonuses: { dodgeChance: 0.1 },
    },
    traveler_boots: {
        ...bootCondition,
        equipmentSlots: ['boots'],
        id: 'traveler_boots',
        name: 'Сапоги путника',
        description: '+5% к скорости передвижения.',
        price: 20,
        statBonuses: { moveSpeedMultiplier: 1.05 },
    },
    padded_armor: {
        ...bodyCondition,
        equipmentSlots: ['body'],
        id: 'padded_armor',
        name: 'Стёганка',
        description: '+2 брони против физического урона.',
        price: 24,
        statBonuses: { armor: 2 },
    },
    chainmail: {
        ...bodyCondition,
        equipmentSlots: ['body'],
        id: 'chainmail',
        name: 'Кольчуга',
        description: '+4 брони против физического урона.',
        price: 36,
        statBonuses: { armor: 4 },
    },
    scout_jacket: {
        ...bodyCondition,
        equipmentSlots: ['body'],
        id: 'scout_jacket',
        name: 'Куртка разведчика',
        description: '+5 п.п. к шансу уклонения.',
        price: 22,
        statBonuses: { dodgeChance: 0.05 },
    },
} satisfies Record<(typeof clothingItemIds)[number], ItemDefinition>
