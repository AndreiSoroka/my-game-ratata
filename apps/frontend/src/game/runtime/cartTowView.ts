import type { CharacterSnapshot, Vector2 } from '@my-game-ratata/contracts'

export type CartCarrier = Pick<CharacterSnapshot, 'id' | 'position'>

export interface CartTowView {
    carrierId: string
    anchorId: string | undefined
    from: Vector2
    target: Vector2
    startedAt: number
}

const cartOffsetBlendMs = 100
const origin = { x: 0, y: 0 }

export function observeCartTow(
    previous: CartTowView | undefined,
    position: Vector2,
    carrierId: string,
    carrier: CartCarrier | undefined,
    now: number
): CartTowView {
    // Straight towing shares the carrier's rendered movement. Blend changes in
    // the confirmed offset as the cart rolls through a bend.
    const anchor = carrier?.position ?? origin
    const target = { x: position.x - anchor.x, y: position.y - anchor.y }
    const anchorId = carrier?.id
    if (previous?.carrierId !== carrierId || previous.anchorId !== anchorId)
        return { carrierId, anchorId, from: target, target, startedAt: now }
    if (Math.hypot(target.x - previous.target.x, target.y - previous.target.y) < 1e-6)
        return previous
    return { carrierId, anchorId, from: cartOffset(previous, now), target, startedAt: now }
}

export function renderedTowPosition(
    tow: CartTowView,
    now: number,
    characterPosition: (id: string) => Vector2 | undefined
): Vector2 | undefined {
    const anchor = tow.anchorId ? characterPosition(tow.anchorId) : origin
    if (!anchor) return undefined
    const offset = cartOffset(tow, now)
    return { x: anchor.x + offset.x, y: anchor.y + offset.y }
}

function cartOffset(tow: CartTowView, now: number): Vector2 {
    const progress = Math.min(1, Math.max(0, (now - tow.startedAt) / cartOffsetBlendMs))
    return {
        x: tow.from.x + (tow.target.x - tow.from.x) * progress,
        y: tow.from.y + (tow.target.y - tow.from.y) * progress,
    }
}
