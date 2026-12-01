import type { DoorState, WorldObjectSnapshot } from '@my-game-ratata/contracts'
import type { Engine } from 'excalibur'
import { expect, it, vi } from 'vitest'

import { DoorViews } from './doorViews'

const TestActor = vi.hoisted(
    () =>
        class {
            public readonly graphics = { isVisible: true, use: vi.fn<(graphic: unknown) => void>() }
            public readonly kill = vi.fn<() => void>()
            public constructor(public readonly options: unknown) {}
        }
)
vi.mock('excalibur', () => ({
    Actor: TestActor,
    Canvas: class {
        public constructor(
            public readonly options: {
                draw: (ctx: CanvasRenderingContext2D) => void
                height: number
            }
        ) {}
        public get height(): number {
            return this.options.height
        }
    },
    vec: (x: number, y: number) => ({ x, y }),
}))

function setup() {
    const add = vi.fn<(actor: InstanceType<typeof TestActor>) => void>()
    return { add, views: new DoorViews({ add } as unknown as Engine) }
}

function door(state: DoorState): WorldObjectSnapshot {
    return {
        id: 'door',
        kind: 'door',
        name: 'Door',
        bounds: { x: 64, y: 64, width: 16, height: 16 },
        position: { x: 72, y: 72 },
        depleted: false,
        door: { state },
    }
}

it('keeps one closed-looking door beyond sight and shows its current state when seen', () => {
    const { add, views } = setup()
    const hidden = () => false
    const visible = () => true
    const openDoor = door('open')

    views.update([openDoor], hidden)
    const actor = add.mock.calls[0]![0]
    const { use } = actor.graphics
    const closed = use.mock.lastCall![0]
    expect(actor.graphics.isVisible).toBe(true)

    views.update([openDoor], visible)
    const open = use.mock.lastCall![0]
    expect(open).not.toBe(closed)

    views.update([openDoor], hidden)
    expect(use.mock.lastCall![0]).toBe(closed)
    expect(actor.graphics.isVisible).toBe(true)
    expect(openDoor.door?.state).toBe('open')

    views.update([door('closed')], visible)
    expect(use).toHaveBeenCalledTimes(3)
    expect(use.mock.lastCall![0]).toBe(closed)

    views.update([door('locked')], visible)
    const locked = use.mock.lastCall![0]
    expect(locked).not.toBe(closed)
    expect(locked).not.toBe(open)

    views.update([door('locked')], hidden)
    expect(use.mock.lastCall![0]).toBe(closed)
    expect(add).toHaveBeenCalledOnce()
})

it('clears actors on map changes and leaves doors already drawn in the facade alone', () => {
    const { add, views } = setup()
    const hidden = () => false
    const lockedDoor = door('locked')

    views.update([lockedDoor], hidden)
    const actor = add.mock.calls[0]![0]

    views.setMap(new Set([lockedDoor.id]))
    views.update([lockedDoor], hidden)
    views.update([lockedDoor], () => true)
    expect(actor.kill).toHaveBeenCalledOnce()
    expect(add).toHaveBeenCalledOnce()

    views.setMap(new Set())
    views.update([lockedDoor], hidden)
    expect(add).toHaveBeenCalledTimes(2)
})

it('draws a dungeon door above its threshold and switches the atlas art in place', () => {
    const { add, views } = setup()
    const [closed, open] = [document.createElement('canvas'), document.createElement('canvas')]
    for (const bitmap of [closed, open]) {
        bitmap.width = 32
        bitmap.height = 48
    }
    const closedDoor = { ...door('closed'), bounds: { x: 64, y: 64, width: 32, height: 16 } }
    views.setMap(new Set(), { ids: new Set([closedDoor.id]), open, closed })

    views.update([closedDoor], () => false)
    const actor = add.mock.calls[0]![0]
    expect(actor.options).toMatchObject({ pos: { x: 64, y: 32 }, width: 32, height: 48, z: 80 })
    const drawImage = vi.fn<CanvasRenderingContext2D['drawImage']>()
    const ctx = { drawImage } as unknown as CanvasRenderingContext2D
    const graphic = () =>
        actor.graphics.use.mock.lastCall![0] as {
            options: { draw: (context: CanvasRenderingContext2D) => void }
        }
    graphic().options.draw(ctx)
    expect(drawImage).toHaveBeenLastCalledWith(closed, 0, 0)

    views.update([{ ...closedDoor, door: { state: 'open' } }], () => false)
    graphic().options.draw(ctx)
    expect(drawImage).toHaveBeenLastCalledWith(open, 0, 0)
    expect(add).toHaveBeenCalledOnce()
})
