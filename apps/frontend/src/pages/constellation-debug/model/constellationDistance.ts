import { formatGameNumber, tGame } from '@/shared/lib/i18n'

const number = (value: number) => formatGameNumber(value, { maximumFractionDigits: 2 })

function cells(value: number): string {
    return Number.isInteger(value)
        ? tGame('game.constellationFormula.distanceCells', value)
        : tGame('game.constellationFormula.fractionalCells', { count: number(value) })
}

/** Display only: base pixels and learned cell bonuses retain their simulation units. */
export function constellationDistance(
    base: number,
    bonusCells: number,
    tileWidth: number | undefined
): string {
    if (tileWidth !== undefined && Number.isFinite(tileWidth) && tileWidth > 0)
        return cells(base / tileWidth + bonusCells)
    const pixels = tGame('game.constellationFormula.distancePixels', { distance: number(base) })
    return bonusCells === 0 ? pixels : `${pixels} + ${cells(bonusCells)}`
}
