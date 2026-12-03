import type { DungeonFloorPointReport } from '../../../../../scripts/generate-dungeon-features.mjs'

export function createDungeonBudgetReport(report: DungeonFloorPointReport): HTMLElement {
    const section = document.createElement('section')
    section.setAttribute('aria-label', 'Бюджет этажа')
    const budget = document.createElement('dl')
    budget.className = 'dungeon-preview__budget'
    const rows = [
        [
            'Очки на мобов',
            pointUsage(report.mobPoints, report.spentMobPoints, report.unusedMobPoints),
        ],
        [
            'Очки на ловушки',
            pointUsage(report.trapPoints, report.spentTrapPoints, report.unusedTrapPoints),
        ],
        ['Размещено ловушек', `${report.placedTraps} из ${report.targetTraps}`],
        ['Множитель числа ловушек', `${report.trapYieldPercent}%`],
        ['Плановый бонус созвездий', `${report.bonusPoints} оч.`],
    ] as const
    for (const [label, value] of rows) {
        const row = document.createElement('div')
        const term = document.createElement('dt')
        const details = document.createElement('dd')
        term.textContent = label
        details.textContent = value
        row.append(term, details)
        budget.append(row)
    }
    section.append(budget)
    return section
}

function pointUsage(total: number, spent: number, unused: number): string {
    return `${spent} из ${total} оч., остаток ${unused}`
}
