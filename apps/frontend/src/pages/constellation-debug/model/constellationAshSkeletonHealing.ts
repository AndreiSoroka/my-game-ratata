import {
    ASH_RULES,
    ASH_SKELETON_HEAL_TIERS,
    type AshSkeletonHealTier,
    resolveAshParameters,
} from '@my-game-ratata/contracts'

import { chanceFormula } from './constellationChanceFormula'

const decimal = new Intl.NumberFormat('ru-RU', {
    maximumFractionDigits: 2,
    useGrouping: false,
}).format
const healingChanceLabel = 'Шанс лечения другого скелета'
const bonusChanceLabel = 'Шанс улучшенного обмена'

export function ashSkeletonHealingFormulas(tier: AshSkeletonHealTier) {
    const { successChance, ratio, bonusChance, bonusRatio } = ASH_SKELETON_HEAL_TIERS[tier]
    const formulas = [
        chanceFormula(`${healingChanceLabel}, %`, decimal(successChance * 100)),
        chanceFormula('Обычный обмен, HP скелета за 1 HP молящегося', decimal(ratio)),
    ]
    if (bonusChance > 0) {
        formulas.push(
            chanceFormula(`${bonusChanceLabel}, %`, decimal(bonusChance * 100)),
            chanceFormula('Улучшенный обмен, HP скелета за 1 HP молящегося', decimal(bonusRatio))
        )
    }
    return [
        ...formulas,
        chanceFormula(
            'Лечение другого скелета, HP',
            `min(N, max(0, H − ${ASH_RULES.skeletonHealHpFloor}) × R × K)`,
            {
                N: 'Недостающее здоровье скелета.',
                H: 'Текущее здоровье молящегося.',
                R: 'Обычный или улучшенный обмен по результату броска.',
                K: `${decimal(ASH_RULES.dustKinHealMultiplier)} с «Родством праха» у скелета, иначе 1.`,
            }
        ),
        chanceFormula('Затраты здоровья, HP', 'A / (R × K)', {
            A: 'Фактически восстановленное здоровье скелета.',
            R: 'Обычный или улучшенный обмен по результату броска.',
            K: 'Множитель «Родства праха» у скелета.',
        }),
    ]
}

export function ashSkeletonHealingMetrics(
    activeIds: ReadonlySet<string> | undefined,
    chance: (value: number) => string
) {
    const tier = resolveAshParameters(activeIds ?? new Set()).skeletonHealTier
    const { successChance, bonusChance } = ASH_SKELETON_HEAL_TIERS[tier]
    const metrics = [{ label: healingChanceLabel, value: chance(successChance) }]
    if (bonusChance > 0) {
        metrics.push({ label: bonusChanceLabel, value: chance(bonusChance) })
    }
    return metrics
}
