import {
    type AuthoredPhrase,
    authoredPhrase,
    type AuthoredTextKey,
    CART_HITCH_DISTANCE,
    cartAccessPoint,
    cartApproachPoint,
    cartBounds,
    type CartClientMessage,
    cartInteractionSide,
    type CartSide,
    CENTER_LOCATION_ID,
    type GameEventPayload,
    MARKET_CART_ANCHOR,
    MARKET_CART_ID,
    type Vector2,
    type WorldObjectBounds,
} from '@my-game-ratata/contracts'

import { cartFits } from './cartMovement'
import type { GameCharacter } from './character'
import { cancelCharacterControl } from './characterControl'
import { distance } from './math'
import { cancelMovementMode } from './movementActions'
import { isRoad, type NavigationService } from './navigation'
import { overlaps } from './resourcePlacement'
import { canPerformSkillAction } from './skillProgression'
import type { WorldCart, WorldChest } from './worldChest'

export type { WorldCart } from './worldChest'

export function initialCartStorage(
    navigation: NavigationService,
    locationId: string,
    occupied: readonly WorldObjectBounds[]
) {
    const chests = new Map<string, WorldChest>()
    const marketCart =
        locationId === CENTER_LOCATION_ID
            ? navigation.grid.cityAnchors?.[MARKET_CART_ANCHOR]
            : undefined
    const berth =
        marketCart === undefined
            ? undefined
            : marketCartBerth(navigation, marketCart, occupied)
    if (berth === undefined) {
        return { chests, cartAreas: [] }
    }
    const cart: WorldCart = {
        id: MARKET_CART_ID,
        kind: 'cart',
        facing: 'right',
        position: { ...berth.position },
        locationId,
        carrierId: undefined,
        attachmentRevision: 0,
        contents: [],
        opened: false,
    }
    chests.set(cart.id, cart)
    return { chests, cartAreas: [berth.bounds] }
}

function marketCartBerth(
    navigation: NavigationService,
    preferred: Vector2,
    occupied: readonly WorldObjectBounds[]
) {
    const {
        cartPlacementObstacles,
        cityAnchors,
        roads,
        tileHeight,
        tileWidth,
        width,
    } = navigation.grid
    const reserved = Object.entries(cityAnchors ?? {})
        .filter(
            ([id]) => id.startsWith('resource.') || id.startsWith('portal.')
        )
        .map(([, point]) => {
            const { x, y } = navigation.worldToTile(point)
            return {
                x: x * tileWidth,
                y: y * tileHeight,
                width: tileWidth,
                height: tileHeight,
            }
        })
    const blocked = [
        ...occupied,
        ...(cartPlacementObstacles ?? []),
        ...reserved,
    ]
    const place = (position: Vector2, requireRoad: boolean) => {
        const facing = 'right'
        const cart = cartBounds(position, facing)
        const bounds = {
            ...cart,
            x: cart.x - CART_HITCH_DISTANCE,
            width: cart.width + 2 * CART_HITCH_DISTANCE,
        }
        const points = [
            position,
            cartApproachPoint(position, facing, 'front'),
            cartApproachPoint(position, facing, 'rear'),
        ]
        return points.every(
            (point) =>
                (!requireRoad || isRoad(navigation, point)) &&
                cartFits(navigation, point, facing)
        ) && !blocked.some((area) => overlaps(area, bounds))
            ? { position, bounds }
            : undefined
    }
    const authored = place(preferred, false)
    if (authored !== undefined || roads === undefined) {
        return authored
    }
    const candidates = Array.from(roads, (index) => {
        const position = navigation.tileToWorld({
            x: index % width,
            y: Math.floor(index / width),
        })
        return { position, index, separation: distance(position, preferred) }
    }).sort((a, b) =>
        a.separation === b.separation
            ? a.index - b.index
            : a.separation - b.separation
    )
    for (const { position } of candidates) {
        const berth = place(position, true)
        if (berth !== undefined) {
            return berth
        }
    }
    return undefined
}

export function canReachCartSide(
    actor: Pick<GameCharacter, 'position'>,
    cart: Pick<WorldCart, 'position' | 'facing'>,
    navigation: NavigationService,
    side: CartSide
): boolean {
    if (
        cartInteractionSide(actor.position, cart.position, cart.facing) !== side
    ) {
        return false
    }
    const point = cartAccessPoint(
        actor.position,
        cart.position,
        cart.facing,
        side
    )
    return (
        !navigation.isSolidTile(navigation.worldToTile(point)) &&
        navigation.hasLineOfSight(actor.position, point)
    )
}

export function parkCart(actor: GameCharacter): void {
    const cart = actor.cart
    actor.cart = undefined
    if (cart?.carrierId === actor.id) {
        cart.carrierId = undefined
    }
}

export function cartCargoRefusal(
    actor: GameCharacter,
    cart: WorldCart,
    navigation: NavigationService,
    now: number
): AuthoredPhrase | undefined {
    if (cart.carrierId !== undefined) {
        return authoredPhrase('cart.cargoMoving')
    }
    return canPerformSkillAction(actor, now) &&
        actor.locationId === cart.locationId &&
        canReachCartSide(actor, cart, navigation, 'rear')
        ? undefined
        : authoredPhrase('cart.cargoApproach')
}

export function handleCartControl(
    actor: GameCharacter,
    cart: WorldCart | undefined,
    action: CartClientMessage['action'],
    navigation: NavigationService,
    now: number,
    invalidate: (cartId: string) => void
): { accepted: boolean; error: string | null; events: GameEventPayload[] } {
    const reject = (key: AuthoredTextKey) => {
        const notice = authoredPhrase(key)
        return {
            accepted: false,
            error: notice.text,
            events: [
                {
                    kind: 'notice' as const,
                    actorId: actor.id,
                    audienceIds: [actor.id],
                    ...notice,
                },
            ],
        }
    }
    const accepted = { accepted: true, error: null, events: [] }
    if (cart?.locationId !== actor.locationId) {
        return reject('cart.missing')
    }
    const isCarrier = actor.cart === cart && cart.carrierId === actor.id
    if (action === 'detach') {
        if (!isCarrier) {
            return reject('cart.notCarrier')
        }
        parkCart(actor)
        return accepted
    }
    if (isCarrier) {
        return accepted
    }
    if (
        actor.creatureType !== 'humanoid' ||
        !canPerformSkillAction(actor, now)
    ) {
        return reject('cart.cannotUse')
    }
    if (actor.cart !== undefined || cart.carrierId !== undefined) {
        return reject('cart.alreadyTaken')
    }
    if (!canReachCartSide(actor, cart, navigation, 'front')) {
        return reject('cart.approachHandles')
    }
    cancelCharacterControl(actor)
    actor.clearPath()
    actor.setMoveInput({ x: 0, y: 0 })
    cancelMovementMode(actor)
    cart.carrierId = actor.id
    cart.attachmentRevision += 1
    actor.cart = cart
    invalidate(cart.id)
    return accepted
}
