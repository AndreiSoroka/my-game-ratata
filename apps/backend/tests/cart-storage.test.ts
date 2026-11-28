import {
    CART_CAPACITY,
    cartApproachPoint,
    cartBounds,
    CENTER_LOCATION_ID,
    type CharacterFacing,
    INVENTORY_CAPACITY,
    MARKET_CART_ANCHOR,
    MARKET_CART_ID,
} from '@my-game-ratata/contracts'
import { describe, expect, it } from 'vitest'

import { GameCharacter } from '../src/game/character'
import { createItemInstance } from '../src/game/inventory'
import { parseClientMessage } from '../src/game/messages'
import { WorldInventory } from '../src/game/worldInventory'
import { chestHero, chestNavigation, now } from './chestTestHelpers'
import { required } from './containerTestHelpers'

const center = { x: 184, y: 104 }
const attach = {
    type: 'cart_control',
    cartId: MARKET_CART_ID,
    action: 'attach',
} as const
const detach = { ...attach, action: 'detach' } as const
const open = { type: 'open_chest', chestId: MARKET_CART_ID } as const
const takeAll = { ...open, type: 'take_all_chest_items' } as const

function fixture() {
    const navigation = chestNavigation()
    navigation.grid.cityAnchors = { [MARKET_CART_ANCHOR]: center }
    const inventory = new WorldInventory(
        navigation,
        CENTER_LOCATION_ID,
        undefined,
        () => 1
    )
    const rear = cartApproachPoint(center, 'right', 'rear')
    const front = cartApproachPoint(center, 'right', 'front')
    const loader = chestHero('loader', rear)
    const carrier = chestHero('carrier', front)
    return { carrier, front, inventory, loader, navigation, rear }
}

describe('cart access and authority', () => {
    it.each<CharacterFacing>(['up', 'down', 'left', 'right'])(
        'assigns front and rear interactions with the cart facing %s',
        (facing) => {
            const { inventory, carrier, loader } = fixture()
            expect(inventory.carts.handle(carrier, attach, now).accepted).toBe(
                true
            )
            const cart = required(carrier.cart)
            cart.facing = facing
            inventory.carts.handle(carrier, detach, now)
            carrier.position = cartApproachPoint(center, facing, 'front')
            loader.position = cartApproachPoint(center, facing, 'rear')
            expect(
                inventory.containers.handle(carrier, open, now)[0]?.kind
            ).toBe('notice')
            expect(inventory.carts.handle(loader, attach, now).accepted).toBe(
                false
            )
            expect(
                inventory.containers.handle(loader, open, now)[0]?.kind
            ).toBe('chest_open')
            expect(inventory.containers.snapshot(loader, now)).toMatchObject({
                kind: 'cart',
                capacity: 50,
            })
            expect(inventory.carts.handle(carrier, attach, now).accepted).toBe(
                true
            )
            expect(
                inventory
                    .snapshotChests()
                    .find((container) => container.id === cart.id)
            ).toMatchObject({
                facing,
                carrierId: carrier.id,
                bounds: cartBounds(center, facing),
            })
        }
    )

    it('rechecks walls, location, and humanoid eligibility', () => {
        const { inventory, carrier, front, loader, navigation } = fixture()
        carrier.position = { x: center.x + 30, y: center.y }
        const wall = navigation.worldToTile(front)
        navigation.grid.solid[wall.y * navigation.grid.width + wall.x] = true
        expect(inventory.carts.handle(carrier, attach, now).accepted).toBe(
            false
        )
        navigation.grid.solid[wall.y * navigation.grid.width + wall.x] = false
        const slime = new GameCharacter({
            archetype: 'slime',
            controllerKind: 'mob1',
            id: 'slime',
            nickname: 'Slime',
            spawnPosition: front,
        })
        expect(inventory.carts.handle(slime, attach, now).accepted).toBe(false)
        carrier.locationId = 'map-2-1'
        expect(inventory.carts.handle(carrier, attach, now).accepted).toBe(
            false
        )
        loader.position = { x: center.x, y: center.y + 20 }
        expect(inventory.containers.handle(loader, open, now)[0]?.kind).toBe(
            'notice'
        )
    })

    it('gives only one carrier the hitch and revokes every prior cargo view', () => {
        const { inventory, carrier, loader, front, rear } = fixture()
        const otherLoader = chestHero('other-loader', rear)
        const otherCarrier = chestHero('other-carrier', front)
        const food = createItemInstance('food')
        loader.inventory = [food]
        inventory.containers.handle(loader, open, now)
        inventory.containers.handle(otherLoader, open, now)
        inventory.containers.handle(
            loader,
            {
                ...open,
                type: 'put_chest_item',
                itemInstanceId: food.instanceId,
            },
            now
        )
        expect(inventory.containers.snapshot(otherCarrier, now)).toBeNull()
        expect(inventory.carts.handle(carrier, attach, now).accepted).toBe(true)
        expect(inventory.carts.handle(otherCarrier, attach, now).accepted).toBe(
            false
        )
        expect(inventory.carts.handle(otherCarrier, detach, now).accepted).toBe(
            false
        )
        const cart = required(carrier.cart)
        expect(cart.attachmentRevision).toBe(1)
        expect(inventory.carts.handle(carrier, attach, now).accepted).toBe(true)
        expect(cart.attachmentRevision).toBe(1)
        expect(inventory.containers.snapshot(loader, now)).toBeNull()
        expect(inventory.containers.snapshot(otherLoader, now)).toBeNull()
        expect(
            inventory.containers.handle(otherLoader, open, now)[0]?.kind
        ).toBe('notice')
        carrier.position = { x: 32, y: 32 }
        expect(inventory.carts.handle(carrier, detach, now).accepted).toBe(true)
        expect(inventory.containers.handle(loader, takeAll, now)[0]?.kind).toBe(
            'notice'
        )
        expect(cart.contents).toEqual([food])
        inventory.containers.handle(otherLoader, open, now)
        expect(inventory.containers.snapshot(otherLoader, now)?.items).toEqual([
            food,
        ])
        expect(
            inventory.snapshotChests().find((entry) => entry.id === cart.id)
        ).not.toHaveProperty('contents')
    })
})

it('validates cart IDs and action and only parses the command fields', () => {
    expect(
        parseClientMessage(JSON.stringify({ ...attach, actorId: 'spoofed' }))
            .message
    ).toEqual(attach)
    for (const input of [
        { ...attach, cartId: '  ' },
        { ...attach, action: 'teleport' },
    ]) {
        expect(
            parseClientMessage(JSON.stringify(input)).message
        ).toBeUndefined()
    }
})

describe('cart cargo', () => {
    it('merges stacks within 50 occupied slots and leaves overflow in each inventory', () => {
        const { inventory, carrier, loader } = fixture()
        inventory.carts.handle(carrier, attach, now)
        const cart = required(carrier.cart)
        inventory.carts.handle(carrier, detach, now)
        const herbs = createItemInstance('herbs', 8)
        cart.contents = [
            herbs,
            ...Array.from({ length: CART_CAPACITY - 1 }, () =>
                createItemInstance('food')
            ),
        ]
        const herb = createItemInstance('herbs')
        const boots = createItemInstance('boots')
        loader.inventory = [herb, boots]
        inventory.containers.handle(loader, open, now)
        const put = { ...open, type: 'put_chest_item' } as const
        expect(
            inventory.containers.handle(
                loader,
                { ...put, itemInstanceId: herb.instanceId },
                now
            )[0]?.kind
        ).toBe('item_stash')
        expect(cart.contents[0]).toMatchObject({
            instanceId: herbs.instanceId,
            quantity: 9,
        })
        expect(
            inventory.containers.handle(
                loader,
                { ...put, itemInstanceId: boots.instanceId },
                now
            )[0]?.kind
        ).toBe('notice')
        expect(loader.inventory).toEqual([boots])
        expect(cart.contents).toHaveLength(CART_CAPACITY)
        loader.inventory = Array.from({ length: INVENTORY_CAPACITY - 1 }, () =>
            createItemInstance('boots')
        )
        inventory.containers.handle(loader, takeAll, now)
        expect(loader.inventory).toHaveLength(INVENTORY_CAPACITY)
        expect(loader.inventory.at(-1)).toMatchObject({
            instanceId: herbs.instanceId,
            quantity: 9,
        })
        expect(cart.contents).toHaveLength(CART_CAPACITY - 1)
    })

    it('keeps cargo behind the explicit view even during an ordinary stash or a hit', () => {
        const { inventory, loader } = fixture()
        const food = createItemInstance('food')
        loader.inventory = [food]
        expect(
            inventory.applyInventoryAction(
                loader,
                'stash',
                food.instanceId,
                now
            )[0]?.kind
        ).toBe('notice')
        expect(loader.inventory).toEqual([food])
        inventory.containers.handle(loader, open, now)
        inventory.containers.handle(
            loader,
            {
                ...open,
                type: 'put_chest_item',
                itemInstanceId: food.instanceId,
            },
            now
        )
        loader.attackZones = [
            {
                minX: center.x,
                maxX: center.x,
                minY: center.y,
                maxY: center.y,
                ownerId: loader.id,
            },
        ]
        expect(inventory.openChestsHitBy(loader)).toEqual([])
        expect(inventory.containers.snapshot(loader, now)?.items).toEqual([
            food,
        ])
        expect(inventory.snapshotItems()).toEqual([])
    })
})
