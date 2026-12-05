import {
    ARTISAN_STARS,
    FARM_GROW_MS,
    FARM_HARVEST_GRAIN,
    FARM_SOW_ENERGY,
    FARM_SOW_MS,
    FARMING_RULES,
} from '@my-game-ratata/contracts'

import type { ConstellationStar } from './constellationDefinition'
import type { StarText } from './constellationEnglishText'
import type { SkyPoint } from './constellationGeometry'

export const FARMING_STARS = {
    thriftySowing: 'artisan.farming_thrifty_sowing',
    measuredSowing: 'artisan.farming_measured_sowing',
    quickSprout: 'artisan.farming_quick_sprout',
    fullSheaf: 'artisan.farming_full_sheaf',
} as const

export const farmPracticeThresholds = {
    [FARMING_STARS.thriftySowing]: 1,
    [FARMING_STARS.measuredSowing]: 3,
    [FARMING_STARS.quickSprout]: 6,
    [FARMING_STARS.fullSheaf]: 16,
} as const

const sowSeconds = FARMING_RULES.sowMs / 1000
const growSeconds = FARMING_RULES.growMs / 1000

const definitions = [
    {
        id: FARMING_STARS.thriftySowing,
        name: 'Бережный сев',
        description: `Базовая цена посева снижается с ${String(FARM_SOW_ENERGY)} до ${String(FARMING_RULES.sowEnergy)} энергии. Скидка ветки «Жизнь» применяется к этой цене.`,
        english: [
            'Thrifty Sowing',
            `Sowing costs ${String(FARMING_RULES.sowEnergy)} base energy instead of ${String(FARM_SOW_ENERGY)}. The Life work discount applies to this cost.`,
        ],
        position: { x: -230, y: -175 },
    },
    {
        id: FARMING_STARS.measuredSowing,
        name: 'Мерный сев',
        description: `Посев занимает ${String(sowSeconds)} секунд вместо ${String(FARM_SOW_MS / 1000)}.`,
        english: [
            'Measured Sowing',
            `Sowing takes ${String(sowSeconds)} seconds instead of ${String(FARM_SOW_MS / 1000)}.`,
        ],
        position: { x: -345, y: -430 },
    },
    {
        id: FARMING_STARS.quickSprout,
        name: 'Скорый всход',
        description: `Посеянная тобой пшеница созревает за ${String(growSeconds)} секунд вместо ${String(FARM_GROW_MS / 1000)}.`,
        english: [
            'Quick Sprout',
            `Wheat you sow ripens in ${String(growSeconds)} seconds instead of ${String(FARM_GROW_MS / 1000)}.`,
        ],
        position: { x: -585, y: -585 },
    },
    {
        id: FARMING_STARS.fullSheaf,
        name: 'Полный сноп',
        description: `Жатва даёт ${String(FARMING_RULES.harvestGrain)} зерна вместо ${String(FARM_HARVEST_GRAIN)}, если в рюкзаке есть место для дополнительного зерна.`,
        english: [
            'Full Sheaf',
            `Reaping yields ${String(FARMING_RULES.harvestGrain)} grain instead of ${String(FARM_HARVEST_GRAIN)} if the extra grain fits in your bag.`,
        ],
        position: { x: -765, y: -820 },
    },
] as const

export const farmingStars: ConstellationStar[] = definitions.map(
    ({ id, name, description }, index) => ({
        id,
        name,
        description,
        parents: [definitions[index - 1]?.id ?? ARTISAN_STARS.root],
        acquisition: 'event',
        minimumLevel: 0,
        constellationId: 'artisan',
        evidence: [],
        kind: 'passive',
        effectType: 'passive',
    })
)

export const farmingEnglishText: Readonly<Record<string, StarText>> =
    Object.fromEntries(definitions.map(({ id, english }) => [id, english]))

export const farmingTemplatePositions: Readonly<Record<string, SkyPoint>> =
    Object.fromEntries(definitions.map(({ id, position }) => [id, position]))
