import type { WorldObjectBounds } from './environment'
import type { CharacterFacing, Vector2 } from './index'

export const CART_CAPACITY = 50
export const CART_HITCH_DISTANCE = 22
export const MARKET_CART_ANCHOR = 'cart.market'
export const MARKET_CART_ID = 'market-cart'

const cartHalfLength = 7
const cartHalfWidth = 6
const cartReach = 28
const cardinalVectors: Record<CharacterFacing, Vector2> = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
}

export type CartSide = 'front' | 'rear'
export interface CartClientMessage {
    type: 'cart_control'
    cartId: string
    action: 'attach' | 'detach'
}

export function cartBounds(
    position: Vector2,
    facing: CharacterFacing
): WorldObjectBounds {
    const horizontal = cardinalVectors[facing].x !== 0
    const halfWidth = horizontal ? cartHalfLength : cartHalfWidth
    const halfHeight = horizontal ? cartHalfWidth : cartHalfLength
    return {
        x: position.x - halfWidth,
        y: position.y - halfHeight,
        width: halfWidth * 2,
        height: halfHeight * 2,
    }
}

export function cartApproachPoint(
    position: Vector2,
    facing: CharacterFacing,
    side: CartSide,
    lateralOffset = 0
): Vector2 {
    return cartSidePoint(
        position,
        facing,
        side,
        CART_HITCH_DISTANCE,
        lateralOffset
    )
}

export function cartInteractionSide(
    actor: Vector2,
    position: Vector2,
    facing: CharacterFacing
): CartSide | undefined {
    const forward = cardinalVectors[facing]
    const offset = { x: actor.x - position.x, y: actor.y - position.y }
    const longitudinal = offset.x * forward.x + offset.y * forward.y
    const lateral = offset.y * forward.x - offset.x * forward.y
    const ahead = Math.abs(longitudinal)
    if (ahead <= cartHalfLength || ahead <= Math.abs(lateral)) {
        return undefined
    }
    const reach = Math.hypot(
        ahead - cartHalfLength,
        Math.max(0, Math.abs(lateral) - cartHalfWidth)
    )
    return reach > cartReach ? undefined : longitudinal > 0 ? 'front' : 'rear'
}

/** The exterior point closest to the actor on the chosen end of the cart. */
export function cartAccessPoint(
    actor: Vector2,
    position: Vector2,
    facing: CharacterFacing,
    side: CartSide
): Vector2 {
    const forward = cardinalVectors[facing]
    const lateral =
        (actor.y - position.y) * forward.x - (actor.x - position.x) * forward.y
    const offset = Math.max(-cartHalfWidth, Math.min(cartHalfWidth, lateral))
    return cartSidePoint(position, facing, side, cartHalfLength + 1, offset)
}

function cartSidePoint(
    position: Vector2,
    facing: CharacterFacing,
    side: CartSide,
    distance: number,
    lateralOffset: number
): Vector2 {
    const forward = cardinalVectors[facing]
    const longitudinal = side === 'front' ? distance : -distance
    return {
        x: position.x + forward.x * longitudinal - forward.y * lateralOffset,
        y: position.y + forward.y * longitudinal + forward.x * lateralOffset,
    }
}
