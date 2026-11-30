import type { HerbKind } from '@my-game-ratata/contracts'

import { star } from './constellationDefinition'
import type { SkyPoint } from './constellationGeometry'

export const slimeRoot = 'slime.root'
export const slimePath = {
    id: 'slime',
    name: 'Слизь',
    description:
        'У слизня 50 базовых HP. Мечи и стрелы наносят ему на 40% меньше урона. Бой и пища развивают тело, а особые травы открывают собственные звёзды.',
    color: '#91d1a0',
} as const

const combat = [
    {
        suffix: 'dense_push',
        level: 1,
        name: ['Плотный толчок', 'Dense shove'],
        description: [
            'Базовый урон выше на 20%.',
            'Base damage is 20% higher.',
        ],
        bonuses: { damageMultiplier: 1.2 },
    },
    {
        suffix: 'sticky_hit',
        level: 2,
        name: ['Липкий удар', 'Sticky strike'],
        description: [
            'Ранящий ближний удар замедляет врага на 10% на 1,5 секунды.',
            'A damaging melee hit slows the enemy by 10% for 1.5 seconds.',
        ],
        bonuses: { slowFraction: 0.1, slowMs: 1_500 },
    },
    {
        suffix: 'gather_drops',
        level: 3,
        name: ['Собирается по каплям', 'Drop by drop'],
        description: [
            'Вне боя восстанавливает дополнительно 0,2 HP в секунду.',
            'Recovers 0.2 additional HP per second outside combat.',
        ],
        bonuses: { recoveryPerSecond: 0.2 },
    },
    {
        suffix: 'heavy_push',
        level: 4,
        name: ['Тяжёлый толчок', 'Heavy shove'],
        description: [
            'Бонус к базовому урону достигает 50%.',
            'The base damage bonus reaches 50%.',
        ],
        bonuses: { damageMultiplier: 1.5 },
    },
    {
        suffix: 'viscous_grip',
        level: 6,
        name: ['Вязкая хватка', 'Viscous grip'],
        description: [
            'Ранящий ближний удар замедляет врага на 20% на 2 секунды.',
            'A damaging melee hit slows the enemy by 20% for 2 seconds.',
        ],
        bonuses: { slowFraction: 0.2, slowMs: 2_000 },
    },
    {
        suffix: 'elastic_hit',
        level: 8,
        name: ['Упругий удар', 'Elastic strike'],
        description: [
            'Бонус к базовому урону достигает 75%.',
            'The base damage bonus reaches 75%.',
        ],
        bonuses: { damageMultiplier: 1.75 },
    },
    {
        suffix: 'dense_slime',
        level: 10,
        name: ['Плотная слизь', 'Dense ooze'],
        description: [
            'Вне боя восстанавливает дополнительно 0,5 HP в секунду.',
            'Recovers 0.5 additional HP per second outside combat.',
        ],
        bonuses: { recoveryPerSecond: 0.5 },
    },
    {
        suffix: 'gripping_slime',
        level: 12,
        name: ['Цепкая слизь', 'Gripping ooze'],
        description: [
            'Ранящий ближний удар замедляет врага на 30% на 2,5 секунды.',
            'A damaging melee hit slows the enemy by 30% for 2.5 seconds.',
        ],
        bonuses: { slowFraction: 0.3, slowMs: 2_500 },
    },
] as const

export type SlimePracticeHerb = Exclude<HerbKind, 'common'>

const slimeHerbRanks = [
    { required: 1, title: 'I', maxHp: 55, health: 10, poison: 1, arcane: 10 },
    { required: 4, title: 'II', maxHp: 65, health: 30, poison: 2, arcane: 25 },
    { required: 8, title: 'III', maxHp: 85, health: 70, poison: 3, arcane: 35 },
    {
        required: 16,
        title: 'IV',
        maxHp: 125,
        health: 150,
        poison: 5,
        arcane: 50,
    },
] as const
export const finalSlimeHerbThreshold = slimeHerbRanks[3].required
const herbStarLabels = {
    healing: ['Живое тело', 'Living body'],
    poisonous: ['Ядовитая слизь', 'Toxic ooze'],
    magical: ['Рассеивание магии', 'Arcane resistance'],
} as const

function slimeHerbStarId(herb: SlimePracticeHerb, rank: number): string {
    return `slime.${herb}${String(rank + 1)}`
}

export const slimeCombatStars = combat.map((entry, index) => {
    const [name, englishName] = entry.name
    const [description, englishDescription] = entry.description
    const predecessor = combat[index - 1]?.suffix ?? 'root'
    return {
        ...star('slime', entry.suffix, name, description, [predecessor]),
        acquisition: 'event' as const,
        minimumLevel: entry.level,
        english: [englishName, englishDescription] as const,
        bonuses: entry.bonuses,
    }
})

const herbTypes = ['healing', 'poisonous', 'magical'] as const
export const slimeHerbStars = herbTypes.flatMap((herb) =>
    slimeHerbRanks.map((tier, rank) => {
        const [russian, english] = herbStarLabels[herb]
        const { description, englishDescription, bonuses } = herbStarEffect(
            herb,
            tier
        )
        return {
            ...star(
                'slime',
                `${herb}${String(rank + 1)}`,
                `${russian} ${tier.title}`,
                description,
                [rank === 0 ? 'root' : slimeHerbStarId(herb, rank - 1)]
            ),
            acquisition: 'event' as const,
            minimumLevel: 0,
            english: [`${english} ${tier.title}`, englishDescription] as const,
            herb,
            required: tier.required,
            bonuses,
        }
    })
)

export const slimeStars = [...slimeCombatStars, ...slimeHerbStars]

function herbStarEffect(
    herb: SlimePracticeHerb,
    tier: (typeof slimeHerbRanks)[number]
) {
    if (herb === 'healing') {
        const { maxHp, health } = tier
        return {
            description: `Максимум здоровья составляет ${String(maxHp)} HP (+${String(health)}% от базового запаса).`,
            englishDescription: `Maximum health is ${String(maxHp)} HP (+${String(health)}% of base health).`,
            bonuses: { maxHpMultiplier: 1 + health / 100 },
        }
    }
    if (herb === 'poisonous') {
        const damage = tier.poison
        return {
            description: `Ранящий ближний удар отравляет врага. Яд наносит ${String(damage)} HP урона каждую секунду в течение трёх секунд.`,
            englishDescription: `A damaging melee hit poisons the enemy for ${String(damage)} HP per second for three seconds.`,
            bonuses: { poisonDamage: damage },
        }
    }
    const percent = tier.arcane
    return {
        description: `Получаемый тайный урон снижается на ${String(percent)}%.`,
        englishDescription: `Incoming arcane damage is reduced by ${String(percent)}%.`,
        bonuses: { magicResistance: percent / 100 },
    }
}

export const slimeEnglishText = {
    [slimeRoot]: [
        'Slime',
        'A slime has 50 base HP. Swords and arrows deal 40% less damage to it. Combat and food develop its body, and special herbs unlock their own stars.',
    ] as const,
    ...Object.fromEntries(slimeStars.map(({ id, english }) => [id, english])),
}

const herbDirections: Record<SlimePracticeHerb, SkyPoint> = {
    healing: { x: 0, y: -1 },
    poisonous: { x: -1, y: 0 },
    magical: { x: 0, y: 1 },
}

export const slimeTemplatePositions: Readonly<Record<string, SkyPoint>> = {
    [slimeRoot]: { x: 0, y: 0 },
    ...Object.fromEntries(
        slimeCombatStars.map(({ id }, index) => [
            id,
            { x: 290 * (index + 1), y: index % 2 === 0 ? -25 : 35 },
        ])
    ),
    ...Object.fromEntries(
        herbTypes.flatMap((herb) =>
            slimeHerbRanks.map((_, rank) => {
                const direction = herbDirections[herb]
                const distance = 320 * (rank + 1)
                const offset = rank % 2 === 0 ? 45 : -35
                return [
                    slimeHerbStarId(herb, rank),
                    {
                        x: direction.x * distance - direction.y * offset,
                        y: direction.y * distance + direction.x * offset,
                    },
                ]
            })
        )
    ),
}
