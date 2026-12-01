import {
    cartBounds,
    type CharacterFacing,
    type Vector2,
    type WorldObjectBounds,
} from '@my-game-ratata/contracts'

import { resolveFacing } from './math'
import type { NavigationService } from './navigation'

const diagonalEpsilon = 1e-7

export function cartFits(
    navigation: NavigationService,
    position: Vector2,
    facing: CharacterFacing
): boolean {
    return cartTranslationFits(navigation, position, position, facing)
}

/** Rotate before rolling when there is room, or keep the current footprint until it clears. */
export function cartSweep(
    navigation: NavigationService,
    from: Vector2,
    to: Vector2,
    facing: CharacterFacing
): { rolling: CharacterFacing; arrival: CharacterFacing } | undefined {
    const x = to.x - from.x
    const y = to.y - from.y
    const diagonal =
        Math.abs(Math.abs(x) - Math.abs(y)) <=
        diagonalEpsilon * Math.max(Math.abs(x), Math.abs(y))
    const heading = resolveFacing({ x, y: diagonal && x !== 0 ? 0 : y }, facing)
    if (
        (heading === facing || cartFits(navigation, from, facing)) &&
        cartTranslationFits(navigation, from, to, heading)
    ) {
        return { rolling: heading, arrival: heading }
    }
    if (
        heading !== facing &&
        cartTranslationFits(navigation, from, to, facing)
    ) {
        return {
            rolling: facing,
            arrival: cartFits(navigation, to, heading) ? heading : facing,
        }
    }
    return undefined
}

export function cartTranslationFits(
    navigation: NavigationService,
    from: Vector2,
    to: Vector2,
    facing: CharacterFacing
): boolean {
    const { width, height } = cartBounds(from, facing)
    const bounds = {
        x: Math.min(from.x, to.x) - width / 2,
        y: Math.min(from.y, to.y) - height / 2,
        width: width + Math.abs(to.x - from.x),
        height: height + Math.abs(to.y - from.y),
    }
    if (!(
        bounds.x >= 0 &&
        bounds.y >= 0 &&
        bounds.x + bounds.width <= navigation.summary.worldWidth &&
        bounds.y + bounds.height <= navigation.summary.worldHeight
    )) {
        return false
    }
    const grid = navigation.grid
    return navigation.cellsInBounds(bounds).every((cell) => {
        const x = cell % grid.width
        const y = Math.floor(cell / grid.width)
        // A moving rectangle hits a tile exactly when its center enters the
        // tile expanded by the rectangle's half-extents. Edge contact is safe.
        return (
            !navigation.isSolidTile({ x, y }) ||
            !crossesInterior(from, to, {
                x: x * grid.tileWidth - width / 2,
                y: y * grid.tileHeight - height / 2,
                width: grid.tileWidth + width,
                height: grid.tileHeight + height,
            })
        )
    })
}

function crossesInterior(
    from: Vector2,
    to: Vector2,
    bounds: WorldObjectBounds
): boolean {
    let first = 0
    let last = 1
    for (const [origin, delta, min, max] of [
        [from.x, to.x - from.x, bounds.x, bounds.x + bounds.width],
        [from.y, to.y - from.y, bounds.y, bounds.y + bounds.height],
    ] as const) {
        if (delta === 0) {
            if (origin <= min || origin >= max) {
                return false
            }
            continue
        }
        const near = (min - origin) / delta
        const far = (max - origin) / delta
        first = Math.max(first, Math.min(near, far))
        last = Math.min(last, Math.max(near, far))
        if (first >= last) {
            return false
        }
    }
    return true
}
