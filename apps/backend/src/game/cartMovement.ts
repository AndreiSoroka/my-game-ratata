import {
    CART_HITCH_DISTANCE,
    cartBounds,
    type CharacterFacing,
    type Vector2,
    type WorldObjectBounds,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import {
    circleEntryFraction,
    clamp,
    distance,
    moveToward,
    resolveFacing,
} from './math'
import {
    isRoad,
    type NavigationService,
    type TileCoordinate,
} from './navigation'
import type { WorldCart } from './worldCart'

const rollingEnergyPerSecond = 6
const resumeEnergy = 6
const epsilon = 1e-7

interface CartTrail {
    cart: WorldCart
    attachmentRevision: number
    points: Vector2[]
    length: number
    exhausted: boolean
}

const trails = new WeakMap<GameCharacter, CartTrail>()

export function cartSpeedMultiplier(
    character: GameCharacter,
    navigation: NavigationService
): number {
    const cart = character.cart
    return cart === undefined
        ? 1
        : isRoad(navigation, cart.position)
          ? 0.7
          : 0.5
}

export function cartFits(
    navigation: NavigationService,
    position: Vector2,
    facing: CharacterFacing
): boolean {
    return clearCartBounds(navigation, cartBounds(position, facing))
}

/** The cart rolls through the carrier's resolved trail, including turns. */
export function towCart(
    actor: GameCharacter,
    cart: WorldCart,
    navigation: NavigationService,
    destination: Vector2,
    speed: number
): Vector2 {
    const trail = cartTrail(actor, cart)
    if (trail.exhausted && actor.energy < resumeEnergy) {
        return actor.position
    }
    if (speed <= 0 || distance(actor.position, destination) <= epsilon) {
        return actor.position
    }
    trail.exhausted = false
    const energyPerPixel = rollingEnergyPerSecond / speed
    const target = moveToward(
        actor.position,
        destination,
        actor.energy / energyPerPixel
    )
    const steps = Math.ceil(
        distance(actor.position, target) / cartStepSize(navigation)
    )
    const start = actor.position
    let carrier = start
    for (let index = 1; index <= steps; index++) {
        const next = navigation.moveWithCollision(carrier, {
            x: start.x + ((target.x - start.x) * index) / steps - carrier.x,
            y: start.y + ((target.y - start.y) * index) / steps - carrier.y,
        })
        const traveled = distance(carrier, next)
        const cost = traveled * energyPerPixel
        if (
            traveled <= epsilon ||
            cost > actor.energy + epsilon ||
            entersDungeon(navigation, carrier, next)
        ) {
            break
        }
        // An actor can hitch from several distances. Settle the gap through
        // the same collision-checked trail as ordinary towing.
        const hitchCorrection = clamp(
            trail.length - CART_HITCH_DISTANCE,
            -traveled,
            traveled
        )
        const pose = rollAlongTrail(
            trail.points,
            traveled + hitchCorrection,
            next,
            navigation,
            cart.facing
        )
        if (pose === undefined) {
            break
        }
        trail.points = pose.points
        trail.length -= hitchCorrection
        cart.position = pose.position
        cart.facing = pose.facing
        carrier = next
        actor.drainEnergy(cost)
    }
    trail.exhausted = actor.energy <= epsilon
    return carrier
}

function cartTrail(actor: GameCharacter, cart: WorldCart): CartTrail {
    const previous = trails.get(actor)
    if (
        previous?.cart === cart &&
        previous.attachmentRevision === cart.attachmentRevision &&
        previous.points[0] === cart.position &&
        previous.points.at(-1) === actor.position
    ) {
        return previous
    }
    const trail = {
        cart,
        attachmentRevision: cart.attachmentRevision,
        points: [cart.position, actor.position],
        length: distance(cart.position, actor.position),
        exhausted: actor.energy <= epsilon,
    }
    trails.set(actor, trail)
    return trail
}

export function cartCanCross(actor: GameCharacter): boolean {
    const trail = trails.get(actor)
    const exhausted =
        trail?.cart === actor.cart &&
        trail?.attachmentRevision === actor.cart?.attachmentRevision &&
        trail?.exhausted === true
    return (
        actor.energy > epsilon && (!exhausted || actor.energy >= resumeEnergy)
    )
}

export function cartRoadArrival(
    navigation: NavigationService,
    carrier: Vector2,
    direction: Vector2
): { position: Vector2; facing: CharacterFacing } | undefined {
    const { tileWidth, tileHeight } = navigation.grid
    const tileSize = direction.x !== 0 ? tileWidth : tileHeight
    const facing = resolveFacing(direction, 'right')
    const position = {
        x: carrier.x - CART_HITCH_DISTANCE * direction.x,
        y: carrier.y - CART_HITCH_DISTANCE * direction.y,
    }
    const entrance = {
        x: carrier.x - tileSize * 2 * direction.x,
        y: carrier.y - tileSize * 2 * direction.y,
    }
    const middle = {
        x: carrier.x - tileSize * direction.x,
        y: carrier.y - tileSize * direction.y,
    }
    if (
        [entrance, middle, carrier, position].every((point) =>
            isRoad(navigation, point)
        ) &&
        cartSweepFits(navigation, entrance, position, facing, facing) &&
        distance(
            navigation.moveWithCollision(entrance, {
                x: carrier.x - entrance.x,
                y: carrier.y - entrance.y,
            }),
            carrier
        ) <= epsilon
    ) {
        return { position, facing }
    }
    return undefined
}

function rollAlongTrail(
    previous: readonly Vector2[],
    amount: number,
    next: Vector2,
    navigation: NavigationService,
    facing: CharacterFacing
) {
    const points = [...previous, next]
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
        const direction = { x: target.x - position.x, y: target.y - position.y }
        const heading = resolveFacing(direction, facing)
        const moved = moveToward(position, target, amount)
        if (!cartSweepFits(navigation, position, moved, facing, heading)) {
            return undefined
        }
        amount -= length
        position = moved
        facing = heading
        if (amount >= 0) {
            points.shift()
        }
    }
    return { position, facing, points: [position, ...points] }
}

function cartStepSize(navigation: NavigationService): number {
    return Math.min(navigation.grid.tileWidth, navigation.grid.tileHeight) / 4
}

function cartSweepFits(
    navigation: NavigationService,
    from: Vector2,
    to: Vector2,
    facing: CharacterFacing,
    heading: CharacterFacing
): boolean {
    const a = cartBounds(from, facing)
    const b = cartBounds(to, heading)
    const x = Math.min(a.x, b.x)
    const y = Math.min(a.y, b.y)
    const width = Math.max(a.x + a.width, b.x + b.width) - x
    const height = Math.max(a.y + a.height, b.y + b.height) - y
    return clearCartBounds(navigation, { x, y, width, height })
}

function clearCartBounds(
    navigation: NavigationService,
    bounds: WorldObjectBounds
): boolean {
    const { worldWidth, worldHeight, width } = navigation.summary
    return (
        bounds.x >= 0 &&
        bounds.y >= 0 &&
        bounds.x + bounds.width <= worldWidth &&
        bounds.y + bounds.height <= worldHeight &&
        navigation.cellsInBounds(bounds).every(
            (cell) =>
                !navigation.isSolidTile({
                    x: cell % width,
                    y: Math.floor(cell / width),
                })
        )
    )
}

function entersDungeon(
    navigation: NavigationService,
    from: Vector2,
    to: Vector2
) {
    return (
        navigation.grid.dungeonPassages?.some(
            ({ position, triggerRadius }) =>
                circleEntryFraction(from, to, position, triggerRadius) !==
                undefined
        ) === true
    )
}

export function canTowThroughTile(
    navigation: NavigationService,
    tile: TileCoordinate
): boolean {
    const point = navigation.tileToWorld(tile)
    return (
        cartFits(navigation, point, 'right') &&
        cartFits(navigation, point, 'down') &&
        !(navigation.grid.dungeonPassages ?? []).some(
            ({ position, triggerRadius }) =>
                distance(point, position) <=
                triggerRadius + cartStepSize(navigation)
        )
    )
}
