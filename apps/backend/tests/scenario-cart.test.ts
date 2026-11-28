import {
    cartApproachPoint,
    CENTER_LOCATION_ID,
} from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import type { WorldCart } from '../src/game/worldCart'
import { definition, scenarioFixture } from './scenarioTestHelpers'

function cart(id: string, x = 72): WorldCart {
    return {
        id,
        kind: 'cart',
        position: { x, y: 56 },
        facing: 'right',
        locationId: CENTER_LOCATION_ID,
        opened: false,
        contents: [],
        carrierId: undefined,
        attachmentRevision: 0,
    }
}

it('physically approaches the cart from behind, pauses with it and detaches after movement', () => {
    const f = scenarioFixture()
    const wagon = cart('wagon')
    f.inventory.carts.register(wagon)
    f.start(
        definition([
            { id: 'attach', kind: 'cart', action: 'attach', cartId: wagon.id },
            { id: 'wait', kind: 'wait', durationMs: 2500 },
            {
                id: 'go',
                kind: 'go',
                destination: {
                    kind: 'point',
                    locationId: CENTER_LOCATION_ID,
                    position: { x: 144, y: 56 },
                },
            },
            { id: 'detach', kind: 'cart', action: 'detach' },
        ])
    )
    f.tick()
    expect(f.actor.cart).toBeUndefined()
    f.tick(50)
    expect(f.actor.cart).toBe(wagon)
    expect(f.actor.position.x).toBeGreaterThan(wagon.position.x)
    expect(f.snapshot().run?.results[0]?.status).toBe('succeeded')

    expect(f.command({ type: 'scenario_pause' })).toBeNull()
    const parkedAt = { ...f.actor.position }
    f.tick(30)
    expect(f.actor.cart).toBe(wagon)
    expect(f.actor.position).toEqual(parkedAt)
    expect(f.command({ type: 'scenario_resume' })).toBeNull()
    f.tick(110)
    expect(f.snapshot().run?.status).toBe('completed')
    expect(f.snapshot().run?.results.map((step) => step.status)).toEqual(
        Array(4).fill('succeeded')
    )
    expect(f.actor.position.x).toBeCloseTo(144, 0)
    expect(wagon.position.x).toBeGreaterThan(100)
    expect(f.actor.cart).toBeUndefined()
    expect(wagon.carrierId).toBeUndefined()
})

it('keeps a pinned unavailable cart and leaves the other carts alone', () => {
    const f = scenarioFixture()
    const neighbor = cart('neighbor', 120)
    f.inventory.carts.register(neighbor)
    f.start(
        definition([
            {
                id: 'attach',
                kind: 'cart',
                action: 'attach',
                cartId: 'unavailable',
            },
        ])
    )
    f.tick(220)
    expect(f.snapshot().run?.results[0]?.status).toBe('failed')
    expect(f.actor.cart).toBeUndefined()
    expect(neighbor.carrierId).toBeUndefined()
})

it.each([true, false])(
    'unhitches on the scenario dash only if it is accepted (%s)',
    (accepted) => {
        const f = scenarioFixture()
        const wagon = cart('wagon')
        f.inventory.carts.register(wagon)
        f.actor.position = cartApproachPoint(
            wagon.position,
            wagon.facing,
            'front'
        )
        f.start(
            definition([
                {
                    id: 'attach',
                    kind: 'cart',
                    action: 'attach',
                    cartId: wagon.id,
                },
                {
                    id: 'go',
                    kind: 'go',
                    dash: true,
                    destination: {
                        kind: 'point',
                        locationId: CENTER_LOCATION_ID,
                        position: { x: 240, y: 56 },
                    },
                },
            ])
        )
        f.tick()
        expect(f.actor.cart).toBe(wagon)
        if (!accepted) {
            f.actor.energy = 0
        }
        f.tick()
        expect(f.events.some((event) => event.kind === 'dash')).toBe(accepted)
        expect(f.actor.cart).toBe(accepted ? undefined : wagon)
        expect(wagon.carrierId).toBe(accepted ? undefined : f.actor.id)
    }
)

it('parks its own hitch on stop and preserves a later manual hitch to the same cart', () => {
    const f = scenarioFixture()
    const wagon = cart('wagon')
    f.inventory.carts.register(wagon)
    const routine = definition([
        { id: 'attach', kind: 'cart', action: 'attach', cartId: wagon.id },
        { id: 'wait', kind: 'wait', durationMs: 5000 },
    ])
    f.start(routine)
    f.tick(50)
    expect(f.actor.cart).toBe(wagon)
    expect(f.command({ type: 'scenario_stop' })).toBeNull()
    expect(f.actor.cart).toBeUndefined()

    f.start(routine)
    f.tick(70)
    expect(f.actor.cart).toBe(wagon)
    expect(f.command({ type: 'scenario_pause' })).toBeNull()
    for (const action of ['detach', 'attach'] as const) {
        expect(
            f.room.cartActions.handle(
                f.actor,
                {
                    type: 'cart_control',
                    cartId: wagon.id,
                    action,
                },
                8000
            ).accepted
        ).toBe(true)
    }
    expect(f.command({ type: 'scenario_stop' })).toBeNull()
    expect(f.actor.cart).toBe(wagon)
})
