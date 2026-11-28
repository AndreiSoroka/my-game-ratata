import {
    cartAccessPoint,
    cartBounds,
    type CartClientMessage,
    cartInteractionSide,
    type CartSide,
    CENTER_LOCATION_ID,
    type GameEventPayload,
    MARKET_CART_ANCHOR,
    MARKET_CART_ID,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { cancelCharacterControl } from './characterControl'
import { cancelMovementMode } from './movementActions'
import type { NavigationService } from './navigation'
import { canPerformSkillAction } from './skillProgression'
import type { WorldCart, WorldChest } from './worldChest'

export type { WorldCart } from './worldChest'

export function initialCartStorage(
    navigation: NavigationService,
    locationId: string
) {
    const chests = new Map<string, WorldChest>()
    const marketCart =
        locationId === CENTER_LOCATION_ID
            ? navigation.grid.cityAnchors?.[MARKET_CART_ANCHOR]
            : undefined
    if (marketCart === undefined) {
        return { chests, cartAreas: [] }
    }
    const cart: WorldCart = {
        id: MARKET_CART_ID,
        kind: 'cart',
        facing: 'right',
        position: { ...marketCart },
        locationId,
        carrierId: undefined,
        attachmentRevision: 0,
        contents: [],
        opened: false,
    }
    chests.set(cart.id, cart)
    return { chests, cartAreas: [cartBounds(cart.position, cart.facing)] }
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
): string | undefined {
    if (cart.carrierId !== undefined) {
        return 'С тележкой можно работать, когда её отпустят.'
    }
    return canPerformSkillAction(actor, now) &&
        actor.locationId === cart.locationId &&
        canReachCartSide(actor, cart, navigation, 'rear')
        ? undefined
        : 'Подойди к тележке сзади, чтобы осмотреть груз.'
}

export function handleCartControl(
    actor: GameCharacter,
    cart: WorldCart | undefined,
    action: CartClientMessage['action'],
    navigation: NavigationService,
    now: number,
    invalidate: (cartId: string) => void
): { accepted: boolean; error: string | null; events: GameEventPayload[] } {
    const reject = (text: string) => ({
        accepted: false,
        error: text,
        events: [
            {
                kind: 'notice' as const,
                actorId: actor.id,
                audienceIds: [actor.id],
                text,
            },
        ],
    })
    const accepted = { accepted: true, error: null, events: [] }
    if (cart?.locationId !== actor.locationId) {
        return reject('Этой тележки здесь нет.')
    }
    const isCarrier = actor.cart === cart && cart.carrierId === actor.id
    if (action === 'detach') {
        if (!isCarrier) {
            return reject('Ты не везёшь эту тележку.')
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
        return reject('Сейчас взять тележку нельзя.')
    }
    if (actor.cart !== undefined || cart.carrierId !== undefined) {
        return reject('Кто-то уже везёт тележку.')
    }
    if (!canReachCartSide(actor, cart, navigation, 'front')) {
        return reject('Подойди к ручкам тележки спереди.')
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
