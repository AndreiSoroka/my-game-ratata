import {
    CART_HITCH_DISTANCE,
    CENTER_LOCATION_ID,
    type Vector2,
    worldLocationNeighbor,
} from '@my-game-ratata/contracts'
import { describe, expect, it } from 'vitest'

import { GameCharacter } from '../src/game/character'
import { createItemInstance } from '../src/game/inventory'
import { advanceCharacter } from '../src/game/movement'
import { handleMovementCommand } from '../src/game/movementActions'
import { NavigationService } from '../src/game/navigation'
import type { WorldCart } from '../src/game/worldCart'
import { WorldLocations } from '../src/game/worldLocations'
import { required } from './containerTestHelpers'

const right = { x: 1, y: 0 }
const down = { x: 0, y: 1 }

function movementFixture(
    roads: ReadonlySet<number> = new Set(),
    controllerKind: GameCharacter['controllerKind'] = 'network_player',
    start: Vector2 = { x: 122, y: 104 }
) {
    const navigation = new NavigationService({
        id: 'cart-test',
        width: 32,
        height: 16,
        tileWidth: 16,
        tileHeight: 16,
        solid: new Array<boolean>(512).fill(false),
        solidLayerNames: [],
        roads,
    })
    const actor = new GameCharacter({
        id: 'hauler',
        nickname: 'Hauler',
        archetype: 'human',
        controllerKind,
        spawnPosition: start,
    })
    const cart: WorldCart = {
        id: 'cart-in-test',
        kind: 'cart',
        position: { x: start.x - CART_HITCH_DISTANCE, y: start.y },
        facing: 'right',
        locationId: CENTER_LOCATION_ID,
        carrierId: actor.id,
        attachmentRevision: 1,
        opened: false,
        contents: [createItemInstance('brushwood')],
    }
    actor.cart = cart
    actor.setMoveInput(right)
    return { actor, cart, navigation, start }
}

function step(
    character: GameCharacter,
    navigation: NavigationService,
    now: number,
    deltaMs = 1000
) {
    advanceCharacter({ character, navigation, now, deltaMs })
}

function roadRow(y: number) {
    return new Set(Array.from({ length: 32 }, (_, x) => y * 32 + x))
}

describe('authoritative cart movement', () => {
    it.each(['network_player', 'scripted'] as const)(
        'uses road and off-road pace and charges energy for %s',
        (controllerKind) => {
            for (const [roads, multiplier] of [
                [roadRow(6), 0.7],
                [new Set<number>(), 0.5],
            ] as const) {
                const { actor, cart, navigation, start } = movementFixture(
                    roads,
                    controllerKind
                )
                const initialEnergy = actor.energy
                step(actor, navigation, 2000)
                expect(actor.position.x - start.x).toBeCloseTo(90 * multiplier)
                expect(actor.position.x - cart.position.x).toBeCloseTo(
                    CART_HITCH_DISTANCE
                )
                expect(actor.energy).toBeCloseTo(initialEnergy - 6)
            }
        }
    )

    it('waits for six energy after exhaustion without unhitching', () => {
        const { actor, cart, navigation, start } = movementFixture(roadRow(6))
        actor.energy = 0.3
        step(actor, navigation, 1000)
        const exhaustedAt = actor.position.x
        expect(exhaustedAt - start.x).toBeCloseTo(3.15)
        expect(actor.energy).toBeCloseTo(0)
        step(actor, navigation, 1500, 500)
        expect(actor.energy).toBeCloseTo(3)
        step(actor, navigation, 2000, 500)
        expect(actor.position.x).toBeCloseTo(exhaustedAt)
        expect(actor.cart).toBe(cart)
        step(actor, navigation, 2250, 250)
        expect(actor.position.x - exhaustedAt).toBeCloseTo(15.75)
    })

    it('follows the turn and stops both bodies when the cart hits an adjacent wall', () => {
        const turning = movementFixture()
        step(turning.actor, turning.navigation, 1000)
        turning.actor.setMoveInput(down)
        step(turning.actor, turning.navigation, 2000)
        expect(turning.cart.facing).toBe('down')
        expect(turning.cart.position.x).toBeCloseTo(turning.actor.position.x)
        expect(turning.actor.position.y - turning.cart.position.y).toBeCloseTo(
            CART_HITCH_DISTANCE
        )

        const blocked = movementFixture(new Set(), 'network_player', {
            x: 100 + CART_HITCH_DISTANCE,
            y: 98,
        })
        blocked.navigation.grid.solid[5 * 32 + 7] = true
        step(blocked.actor, blocked.navigation, 1000)
        expect(blocked.actor.position.x).toBeLessThanOrEqual(
            105 + CART_HITCH_DISTANCE
        )
        expect(blocked.cart.position.x).toBeLessThanOrEqual(105)
    })

    it('parks before the accepted dash and still pays ordinary dash cost', () => {
        const { actor, cart, navigation, start } = movementFixture(roadRow(6))
        const originalEnergy = actor.energy
        expect(
            handleMovementCommand(actor, { type: 'dash' }, 1000)
        ).toHaveLength(1)
        expect(actor.cart).toBeUndefined()
        expect(cart.carrierId).toBeUndefined()
        step(actor, navigation, 1600, 600)
        expect(actor.position.x - start.x).toBeCloseTo(90 * 1.6 * 0.6)
        expect(cart.position.x).toBe(start.x - CART_HITCH_DISTANCE)
        expect(actor.energy).toBeCloseTo(originalEnergy - 30)
    })

    it('moves the same loaded cart across aligned road edges only', () => {
        const { actor, cart, navigation } = movementFixture(
            roadRow(6),
            'scripted',
            {
                x: 504,
                y: 120,
            }
        )
        const world = new WorldLocations(navigation)
        const east = required(worldLocationNeighbor(CENTER_LOCATION_ID, 'east'))
        const source = world.get(CENTER_LOCATION_ID).inventory
        const destination = world.get(east.id).inventory
        source.carts.register(cart)
        expect(world.travel(actor, right, 1000)).toBeUndefined()
        expect(actor.locationId).toBe(CENTER_LOCATION_ID)
        actor.position = { x: 504, y: 104 }
        cart.position = { x: 504 - CART_HITCH_DISTANCE, y: 104 }
        const occupied = { ...cart, locationId: east.id }
        expect(destination.carts.register(occupied)).toBe(true)
        expect(world.travel(actor, right, 1500)).toBeUndefined()
        expect(cart.locationId).toBe(CENTER_LOCATION_ID)
        expect(actor.cart).toBe(cart)
        destination.carts.remove(occupied)
        const destinationGrid = world.get(east.id).navigation.grid
        destinationGrid.solid[6 * 32 + 1] = true
        expect(world.travel(actor, right, 1750)).toBeUndefined()
        expect(cart.locationId).toBe(CENTER_LOCATION_ID)
        destinationGrid.solid[6 * 32 + 1] = false
        expect(world.travel(actor, right, 2000)).toBeDefined()
        expect(actor.locationId).toBe(east.id)
        expect(actor.cart).toBe(cart)
        expect(cart.position).toEqual({
            x: actor.position.x - CART_HITCH_DISTANCE,
            y: 104,
        })
        expect(cart.locationId).toBe(east.id)
        expect(cart.contents).toHaveLength(1)
        expect(source.snapshotChests().map(({ id }) => id)).not.toContain(
            cart.id
        )
        expect(destination.snapshotChests().map(({ id }) => id)).toContain(
            cart.id
        )
    })
})

it.each([
    [10, 0],
    [34, 9],
])(
    'settles a starting cart gap of %i through ordinary movement',
    (gap, firstRoll) => {
        const { actor, cart, navigation, start } = movementFixture()
        const initial = start.x - gap
        cart.position = { x: initial, y: start.y }
        step(actor, navigation, 1000, 100)
        expect(cart.position.x - initial).toBeCloseTo(firstRoll)
        step(actor, navigation, 2000)
        expect(actor.position.x - cart.position.x).toBeCloseTo(
            CART_HITCH_DISTANCE
        )
    }
)
