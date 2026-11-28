import {
    CART_HITCH_DISTANCE,
    CENTER_LOCATION_ID,
    MARKET_CART_ANCHOR,
    MARKET_CART_ID,
} from '@my-game-ratata/contracts'
import { describe, expect, it } from 'vitest'

import type { GameCharacter } from '../src/game/character'
import {
    setCharacterControl,
    snapshotControl,
} from '../src/game/characterControl'
import { attemptAttack, resolvePendingAttackHit } from '../src/game/combat'
import type { NavigationService } from '../src/game/navigation'
import { WorldInventory } from '../src/game/worldInventory'
import { autoActionFixture } from './autoActionTestFixture'
import { bladeDuel } from './bladeCombatFixture'
import { required } from './containerTestHelpers'

function hitch(actor: GameCharacter, navigation: NavigationService) {
    navigation.grid.cityAnchors = {
        [MARKET_CART_ANCHOR]: {
            x: actor.position.x - CART_HITCH_DISTANCE,
            y: actor.position.y,
        },
    }
    const inventory = new WorldInventory(navigation, CENTER_LOCATION_ID)
    const result = inventory.carts.handle(
        actor,
        { type: 'cart_control', cartId: MARKET_CART_ID, action: 'attach' },
        1000
    )
    expect(result.accepted).toBe(true)
    return required(actor.cart)
}

describe('cart parking at the committed action', () => {
    it('keeps the hitch for a refused strike and parks it when an attack starts', () => {
        const f = bladeDuel('vanguard')
        const cart = hitch(f.actor, f.navigation)
        expect(attemptAttack({ ...f.attack, targetId: 'missing' })).toEqual([])
        expect(f.actor.cart).toBe(cart)
        f.actor.combat.readyAt = 1500
        expect(attemptAttack(f.at(1499))).toEqual([])
        expect(f.actor.cart).toBe(cart)
        expect(cart.carrierId).toBe(f.actor.id)
        expect(attemptAttack(f.at(1500))).toContainEqual(
            expect.objectContaining({ kind: 'attack', targetId: f.target.id })
        )
        expect(f.actor.cart).toBeUndefined()
        expect(cart.carrierId).toBeUndefined()
    })

    it('keeps the hitch when auto-attack is queued, approaching and cancelled', () => {
        const f = autoActionFixture('vanguard')
        const cart = hitch(f.actor, f.context.navigation)
        f.hostile()
        f.target.position.x = 150
        expect(
            setCharacterControl(
                f.actor,
                {
                    type: 'auto_attack',
                    targetId: f.target.id,
                },
                f.world,
                1000
            )
        ).toBe(true)
        expect(f.actor.cart).toBe(cart)
        f.tick(1050)
        expect(f.actor.hasPath()).toBe(true)
        expect(f.actor.cart).toBe(cart)
        expect(
            setCharacterControl(
                f.actor,
                { type: 'cancel_control' },
                f.world,
                1100
            )
        ).toBe(true)
        expect(snapshotControl(f.actor).mode).toBe('none')
        f.tick(2000)
        expect(f.events).toEqual([])
        expect(f.actor.cart).toBe(cart)
        expect(cart.carrierId).toBe(f.actor.id)
    })

    it('keeps the hitch on the target when a passive barrier absorbs a strike', () => {
        const f = bladeDuel('vanguard')
        const cart = hitch(f.target, f.navigation)
        const hp = f.target.hp
        f.target.mana = 100
        f.target.abilities.barrier = { expiresAt: 5000, practiced: false }
        expect(attemptAttack(f.attack)).toHaveLength(1)
        expect(resolvePendingAttackHit(f.at(1050))).toContainEqual(
            expect.objectContaining({ kind: 'absorb', targetId: f.target.id })
        )
        expect(f.target.hp).toBe(hp)
        expect(f.target.cart).toBe(cart)
        expect(cart.carrierId).toBe(f.target.id)
    })
})
