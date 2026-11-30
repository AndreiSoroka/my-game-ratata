import type { AdventureResourceNode, ItemId, WorldChestSnapshot } from '@my-game-ratata/contracts'
import type { Actor, Engine, ImageSource } from 'excalibur'
import { expect, it, vi } from 'vitest'

import { WorldSceneActors } from './worldSceneActors'

vi.mock('./farmViews', () => ({
    FarmViews: class {
        public update() {}
    },
}))
vi.mock('excalibur', () => ({
    Actor: class {
        public graphics = { use: vi.fn<(graphic: unknown) => void>() }
        public pos = { x: 0, y: 0 }
        public z = 0
        public addChild = vi.fn<(actor: unknown) => void>()
    },
    Color: { White: 'white' },
    Font: class {},
    Label: class {},
    Sprite: class {},
    vec: (x: number, y: number) => ({ x, y }),
}))
it('keeps authored barrel art without drawing a chest on top, both before and after inspection', () => {
    const engine = {
        add: vi.fn<(actor: unknown) => void>(),
        remove: vi.fn<(actor: unknown) => void>(),
    } as unknown as Engine
    const image = {} as ImageSource
    const view = new WorldSceneActors(engine, new Map(), { chestImage: image, farmImage: image })
    const barrel: WorldChestSnapshot = {
        id: 'barrel',
        kind: 'barrel',
        propId: 'original-barrel',
        position: { x: 100, y: 100 },
        state: 'closed',
        itemCount: 2,
    }
    view.update({ items: [], chests: [barrel] })
    expect(engine.add).not.toHaveBeenCalled()
    view.update({ items: [], chests: [{ ...barrel, state: 'open', itemCount: 0 }] })
    expect(engine.add).not.toHaveBeenCalled()
    view.update({
        items: [],
        chests: [
            barrel,
            { id: 'chest', position: { x: 140, y: 100 }, state: 'closed', itemCount: 0 },
        ],
    })
    expect(engine.add).toHaveBeenCalledTimes(1)
})

it('changes the herb sprite in place without adding a world label', () => {
    const add = vi.fn<(actor: Actor) => void>()
    const engine = { add } as unknown as Engine
    const unknown = {} as ReturnType<ImageSource['toSprite']>
    const magical = {} as ReturnType<ImageSource['toSprite']>
    const images = new Map<ItemId, ImageSource>([
        ['unknown_herb', { toSprite: () => unknown } as ImageSource],
        ['magical_herb', { toSprite: () => magical } as ImageSource],
    ])
    const image = {} as ImageSource
    const view = new WorldSceneActors(engine, images, { chestImage: image, farmImage: image })
    const herb: AdventureResourceNode = {
        id: 'plant-1',
        kind: 'herbs',
        locationId: 'map-2-2',
        position: { x: 100, y: 100 },
        remaining: 1,
    }

    view.update({ items: [], chests: [], adventure: { resourceNodes: [herb] } })
    const actor = add.mock.calls[0]![0]
    expect(actor.addChild).not.toHaveBeenCalled()
    expect(actor.graphics.use).toHaveBeenLastCalledWith(unknown)
    view.update({
        items: [],
        chests: [],
        adventure: { resourceNodes: [{ ...herb, herbKind: 'magical' }] },
    })
    expect(add).toHaveBeenCalledTimes(1)
    expect(actor.addChild).not.toHaveBeenCalled()
    expect(actor.graphics.use).toHaveBeenLastCalledWith(magical)
})

it('moves a hitched cart between snapshots, blends turns, and parks it independently', () => {
    const add = vi.fn<(actor: Actor) => void>()
    const engine = { add } as unknown as Engine
    const image = {} as ImageSource
    let renderedCarrier = { x: 116, y: 100 }
    const view = new WorldSceneActors(
        engine,
        new Map(),
        { chestImage: image, farmImage: image },
        () => renderedCarrier
    )
    const cart: WorldChestSnapshot = {
        id: 'cart',
        kind: 'cart',
        carrierId: 'carrier',
        position: { x: 100, y: 100 },
        state: 'closed',
        itemCount: 0,
    }
    const observe = (chest: WorldChestSnapshot, position: typeof renderedCarrier, now: number) => {
        view.update({ items: [], chests: [chest], characters: [{ id: 'carrier', position }] }, now)
        view.repositionCarts(now)
    }

    observe(cart, renderedCarrier, 0)
    renderedCarrier = { x: 118, y: 100 }
    view.repositionCarts(25)
    expect(view.cartPosition(cart.id)).toEqual({ x: 102, y: 100 })

    const turningCart = { ...cart, position: { x: 104, y: 100 } }
    renderedCarrier = { x: 118, y: 102 }
    observe(turningCart, renderedCarrier, 50)
    expect(view.cartPosition(cart.id)).toEqual({ x: 102, y: 102 })
    view.repositionCarts(100)
    expect(view.cartPosition(cart.id)).toEqual({ x: 103, y: 101 })
    expect(add.mock.calls[0]![0].z).toBe(101)
    view.repositionCarts(150)
    expect(view.cartPosition(cart.id)).toEqual(turningCart.position)

    observe({ ...turningCart, carrierId: undefined }, { x: 140, y: 102 }, 200)
    renderedCarrier = { x: 160, y: 102 }
    view.repositionCarts(250)
    expect(view.cartPosition(cart.id)).toEqual(turningCart.position)
})
