import {
    nearestInteractionPoint,
    type Vector2,
} from '@my-game-ratata/contracts'

import type { DungeonPassage } from './dungeonMapData'
import type { MapGrid } from './navigation'
import { firstSolidImpact } from './tileRay'

const fullVolumeRadius = 0.5
const fadeRadius = 4

export function dungeonDraftLevel(
    grid: MapGrid,
    listener: Vector2,
    source: Vector2
): number {
    const distance = Math.hypot(
        (listener.x - source.x) / grid.tileWidth,
        (listener.y - source.y) / grid.tileHeight
    )
    if (
        distance >= fadeRadius ||
        firstSolidImpact(grid, listener, source) !== undefined
    ) {
        return 0
    }
    const attenuation = Math.min(
        1,
        (fadeRadius - distance) / (fadeRadius - fullVolumeRadius)
    )
    return attenuation ** 2
}

export function dungeonPassageDraftLevel(
    grid: MapGrid,
    listener: Vector2
): number {
    let level = 0
    for (const passage of grid.dungeonPassages ?? []) {
        level = Math.max(
            level,
            dungeonDraftLevel(
                grid,
                listener,
                passageMouth(grid, listener, passage)
            )
        )
    }
    return level
}

function passageMouth(
    { tileWidth, tileHeight }: MapGrid,
    listener: Vector2,
    { alternate, arrival, direction, position, triggerBounds }: DungeonPassage
): Vector2 {
    if (triggerBounds === undefined) {
        return nearestInteractionPoint(listener, [
            {
                x: position.x - tileWidth + 0.5,
                y: position.y + tileHeight / 2,
                width: 2 * tileWidth - 1,
                height: 0,
            },
        ])
    }
    const { x, y, width, height } = triggerBounds
    const nearest = nearestInteractionPoint(listener, [
        { x: x + 0.5, y: y + 0.5, width: width - 1, height: height - 1 },
    ])
    if (alternate === true && direction === 'down') {
        return nearest
    }

    // Sample on the room side of the open edge to let the draft spread alongside the room wall.
    const sideX = Math.sign(arrival.x - position.x)
    const sideY = Math.sign(arrival.y - position.y)
    return {
        x: sideX === 0 ? nearest.x : x + width / 2 + sideX * (width / 2 + 0.5),
        y:
            sideY === 0
                ? nearest.y
                : y + height / 2 + sideY * (height / 2 + 0.5),
    }
}
