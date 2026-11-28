import type { Vector2 } from '@my-game-ratata/contracts'

import type { NavigationService } from './navigation'

export function isRoad(navigation: NavigationService, point: Vector2): boolean {
    const { x, y } = navigation.worldToTile(point)
    const { width, height, roads } = navigation.grid
    return (
        x >= 0 &&
        x < width &&
        y >= 0 &&
        y < height &&
        roads?.has(y * width + x) === true
    )
}

export function readRoadCells(
    encoded: unknown,
    size: number
): ReadonlySet<number> {
    const cells = new Set<number>()
    if (encoded === undefined || encoded === '') {
        return cells
    }
    if (typeof encoded !== 'string') {
        throw new Error('Invalid road cell metadata')
    }
    let previousEnd = 0
    for (const run of encoded.split(',')) {
        const match = /^(\d+):([1-9]\d*)$/.exec(run)
        if (match === null) {
            throw new Error('Invalid road cell run')
        }
        const start = Number(match[1])
        const end = start + Number(match[2])
        if (start < previousEnd || end > size) {
            throw new Error('Invalid road cell bounds')
        }
        for (let cell = start; cell < end; cell++) {
            cells.add(cell)
        }
        previousEnd = end
    }
    return cells
}
