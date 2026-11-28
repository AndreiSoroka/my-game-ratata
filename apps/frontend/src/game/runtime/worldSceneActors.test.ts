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
    Label: class {
        public constructor(public options: { text: string }) {}
        public get text() {
            return this.options.text
        }
        public set text(value: string) {
            this.options.text = value
        }
    },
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
    view.update([], [barrel])
    expect(engine.add).not.toHaveBeenCalled()
    view.update([], [{ ...barrel, state: 'open', itemCount: 0 }])
    expect(engine.add).not.toHaveBeenCalled()
    view.update(
        [],
        [barrel, { id: 'chest', position: { x: 140, y: 100 }, state: 'closed', itemCount: 0 }]
    )
    expect(engine.add).toHaveBeenCalledTimes(1)
})

it('changes the herb sprite and label in place for the trained observer', () => {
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

    view.update([], [], [herb])
    const actor = add.mock.calls[0]![0]
    const label = vi.mocked(actor.addChild).mock.calls[0]![0] as unknown as { text: string }
    expect(label.text).toBe('Какая-то трава')
    expect(actor.graphics.use).toHaveBeenLastCalledWith(unknown)
    view.update([], [], [{ ...herb, herbKind: 'magical' }])
    expect(add).toHaveBeenCalledTimes(1)
    expect(label.text).toBe('Магическая трава')
    expect(actor.graphics.use).toHaveBeenLastCalledWith(magical)
})
