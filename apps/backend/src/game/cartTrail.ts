import {
    CART_HITCH_DISTANCE,
    type CharacterFacing,
    type Vector2,
} from '@my-game-ratata/contracts'

import { cartSweep } from './cartCollision'
import { clamp, distance, moveToward } from './math'
import type { NavigationService } from './navigation'
import type { WorldCart } from './worldCart'

const epsilon = 1e-7

export interface CartTrail {
    cart: WorldCart
    attachmentRevision: number
    points: Vector2[]
    length: number
    exhausted: boolean
    recovery: TrailRecovery | undefined
}

interface TrailRecovery {
    anchor: Vector2
    reach: number
}

interface CartPose {
    position: Vector2
    facing: CharacterFacing
    points: Vector2[]
}

interface TowStep extends CartPose {
    carrier: Vector2
    length: number
    recovery?: TrailRecovery
}

export function nextTowStep(
    navigation: NavigationService,
    trail: CartTrail,
    carrier: Vector2,
    delta: Vector2,
    permitsStep: (to: Vector2) => boolean
): TowStep | undefined {
    const prefix = clearTrailPrefix(navigation, trail.points, trail.cart.facing)
    const moves = [delta]
    if (delta.x !== 0 && delta.y !== 0) {
        const horizontal = { x: delta.x, y: 0 }
        const vertical = { x: 0, y: delta.y }
        moves.push(
            ...(Math.abs(delta.x) >= Math.abs(delta.y)
                ? [horizontal, vertical]
                : [vertical, horizontal])
        )
    }
    for (const move of moves) {
        const next = navigation.moveWithCollision(carrier, move)
        const traveled = distance(carrier, next)
        if (traveled <= epsilon) {
            continue
        }
        const step =
            prefix.count === trail.points.length
                ? rollTowStep(navigation, trail, next, traveled)
                : recoverTowStep(navigation, trail, prefix, carrier, next)
        if (step !== undefined && permitsStep(step.carrier)) {
            return step
        }
    }
    return undefined
}

function rollTowStep(
    navigation: NavigationService,
    trail: CartTrail,
    next: Vector2,
    traveled: number
): TowStep | undefined {
    // Settle a longer or shorter hitch gap through the same checked trail.
    const correction = clamp(
        trail.length - CART_HITCH_DISTANCE,
        -traveled,
        traveled
    )
    const pose = rollAlongTrail(
        [...trail.points, next],
        traveled + correction,
        navigation,
        trail.cart.facing
    )
    if (pose === undefined) {
        return undefined
    }
    // Pending carrier steps must be traversable before they become part of the trail.
    if (
        clearTrailPrefix(navigation, pose.points, pose.facing).count !==
        pose.points.length
    ) {
        return undefined
    }
    return { ...pose, carrier: next, length: trail.length - correction }
}

function recoverTowStep(
    navigation: NavigationService,
    trail: CartTrail,
    prefix: ReturnType<typeof clearTrailPrefix>,
    carrier: Vector2,
    next: Vector2
): TowStep | undefined {
    // An angled hitch or a newly blocked tile can leave an invalid trail.
    // Back up or steer within the remaining hitch length while the cart stays put.
    const points = trail.points.slice(0, prefix.count)
    const anchor = points.at(-1)
    if (anchor === undefined) {
        return undefined
    }
    const recovery =
        trail.recovery?.anchor === anchor
            ? trail.recovery
            : {
                  anchor,
                  reach:
                      Math.max(trail.length, CART_HITCH_DISTANCE) -
                      prefix.length,
              }
    const limited = moveToward(anchor, next, recovery.reach)
    const position = navigation.moveWithCollision(carrier, {
        x: limited.x - carrier.x,
        y: limited.y - carrier.y,
    })
    const remaining = distance(anchor, position)
    if (remaining > recovery.reach + epsilon) {
        return undefined
    }
    const connection = recoverConnection(
        navigation,
        anchor,
        position,
        prefix.facing,
        recovery.reach
    )
    return {
        position: trail.cart.position,
        facing: trail.cart.facing,
        points: [...points, ...(connection?.points ?? [position])],
        carrier: position,
        length: prefix.length + (connection?.length ?? remaining),
        ...(connection === undefined ? { recovery } : {}),
    }
}

function recoverConnection(
    navigation: NavigationService,
    anchor: Vector2,
    carrier: Vector2,
    facing: CharacterFacing,
    reach: number
) {
    // A clear elbow can reconnect around a corner when the chord is blocked.
    const routes = [
        [anchor, carrier],
        [anchor, { x: carrier.x, y: anchor.y }, carrier],
        [anchor, { x: anchor.x, y: carrier.y }, carrier],
    ]
    for (const route of routes) {
        const path = clearTrailPrefix(navigation, route, facing)
        if (
            path.count === route.length &&
            path.length <= reach + cartStepSize(navigation) + epsilon
        ) {
            return { points: route.slice(1), length: path.length }
        }
    }
    return undefined
}

function clearTrailPrefix(
    navigation: NavigationService,
    points: readonly Vector2[],
    startingFacing: CharacterFacing
) {
    let facing = startingFacing
    let length = 0
    let from = points[0]
    let count = from === undefined ? 0 : 1
    while (from !== undefined) {
        const to = points[count]
        if (to === undefined) {
            break
        }
        const sweep = cartSweep(navigation, from, to, facing)
        if (sweep === undefined) {
            break
        }
        length += distance(from, to)
        facing = sweep.arrival
        from = to
        count++
    }
    return { count, length, facing }
}

function rollAlongTrail(
    points: Vector2[],
    amount: number,
    navigation: NavigationService,
    facing: CharacterFacing
): CartPose | undefined {
    let position = points.shift()
    if (position === undefined) {
        return undefined
    }
    while (amount > epsilon) {
        const target = points[0]
        if (target === undefined) {
            return undefined
        }
        const length = distance(position, target)
        // Choose the footprint for the entire leg. Rotating partway through a
        // leg can make its remaining clearance differ from the checked trail.
        const sweep = cartSweep(navigation, position, target, facing)
        if (sweep === undefined) {
            return undefined
        }
        position = moveToward(position, target, amount)
        amount -= length
        facing = amount >= 0 ? sweep.arrival : sweep.rolling
        if (amount >= 0) {
            points.shift()
        }
    }
    return { position, facing, points: [position, ...points] }
}

export function cartStepSize(navigation: NavigationService): number {
    return Math.min(navigation.grid.tileWidth, navigation.grid.tileHeight) / 4
}
