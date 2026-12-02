import type { Vector2, WorldObjectSnapshot } from '@my-game-ratata/contracts'
import type { Engine } from 'excalibur'
import { describe, expect, it, vi } from 'vitest'

import { FurnaceViews } from './furnaceViews'
import { InteractionTargetViews, type TargetHighlight } from './interactionTargetViews'

interface Graphic {
    options: {
        width: number
        height: number
        cache: boolean
        draw: (context: CanvasRenderingContext2D) => void
    }
}
interface ViewActor {
    pos: Vector2
    z: number
    text?: string
    graphics: { isVisible: boolean; use: ReturnType<typeof vi.fn<(graphic: Graphic) => void>> }
    kill: ReturnType<typeof vi.fn<() => void>>
}
vi.mock('./characterViewBundle', () => ({
    createWorldNameLabel: () => ({ text: '', graphics: {}, kill: vi.fn<() => void>() }),
}))
vi.mock('excalibur', () => ({
    Actor: class {
        public graphics = { isVisible: true, use: vi.fn<(graphic: Graphic) => void>() }
        public kill = vi.fn<() => void>()
        public pos: Vector2
        public z: number
        public constructor(options: { pos?: Vector2; z?: number } = {}) {
            this.pos = options.pos ?? { x: 0, y: 0 }
            this.z = options.z ?? 0
        }
    },
    Canvas: class {
        public constructor(public options: Graphic['options']) {}
    },
    vec: (x: number, y: number) => ({ x, y }),
}))
function setup(
    positionFor?: (id: string) => Vector2 | undefined,
    cartPosition?: (id: string) => Vector2 | undefined,
    worldObjectNameAnchor?: (id: string) => Vector2 | undefined
) {
    const actors: ViewActor[] = []
    const view = new InteractionTargetViews(
        {
            add: (actor: ViewActor) => actors.push(actor),
        } as unknown as Engine,
        () => true,
        positionFor,
        cartPosition,
        worldObjectNameAnchor
    )
    return { view, ground: actors[0]!, frame: actors[1]!, name: actors[2]! }
}
const character: TargetHighlight = {
    key: 'character:lea',
    kind: 'character',
    position: { x: 100, y: 200 },
}

describe('exact selected interaction target presentation', () => {
    it('follows the supplied moving character and reuses cached graphics without touching the target', () => {
        const { view, ground, frame } = setup()
        expect(frame.graphics.isVisible).toBe(false)
        const target = Object.freeze({
            ...character,
            position: Object.freeze({ ...character.position }),
        })
        view.set(target)
        expect(frame.pos).toEqual({ x: 85, y: 168 })
        expect(ground.pos).toEqual({ x: 100, y: 201 })
        expect(ground.z).toBeLessThan(200)
        expect(frame.z).toBeGreaterThan(200)
        view.set({ ...character, position: { x: 120, y: 220 } })
        expect(frame.pos).toEqual({ x: 105, y: 188 })
        expect(ground.pos).toEqual({ x: 120, y: 221 })
        expect(frame.graphics.use).toHaveBeenCalledTimes(1)
        expect(ground.graphics.use).toHaveBeenCalledTimes(1)
        expect(target.position).toEqual({ x: 100, y: 200 })
    })
    it('uses authored object bounds and resizes only when geometry changes', () => {
        const { view, ground, frame } = setup()
        const target: TargetHighlight = {
            key: 'world:trough',
            kind: 'object',
            position: { x: 316, y: 408 },
            bounds: { x: 300, y: 400, width: 32, height: 16 },
        }
        view.set(target)
        expect(frame.pos).toEqual({ x: 297, y: 397 })
        expect(ground.pos).toEqual({ x: 316, y: 415 })
        const graphic = frame.graphics.use.mock.calls[0]![0]
        expect(graphic.options).toMatchObject({ width: 38, height: 22, cache: true })
        view.set({ ...target, key: 'world:other-trough' })
        expect(frame.graphics.use).toHaveBeenCalledTimes(1)
        view.set({ key: 'item:food', position: { x: 100, y: 100 } })
        expect(frame.pos).toEqual({ x: 89, y: 89 })
        expect(frame.graphics.use).toHaveBeenCalledTimes(2)
    })
    it('places a supplied world name above the marker and hides it for a target with its own nameplate', () => {
        const { view, frame, name } = setup()
        view.set({
            key: 'chest:supply',
            name: 'Сундук',
            position: { x: 314, y: 408 },
            bounds: { x: 300, y: 400, width: 32, height: 16 },
        })
        expect(name.text).toBe('Сундук')
        expect(name.pos).toEqual({ x: 316, y: 392 })
        expect(name.z).toBeGreaterThan(frame.z)
        expect(name.graphics.isVisible).toBe(true)

        view.set(character)
        expect(name.graphics.isVisible).toBe(false)
        view.set({ ...character, relationship: 'self', name: 'Лея' })
        expect(name.text).toBe('Лея')
        expect(name.pos).toEqual({ x: 100, y: 163 })
        expect(name.graphics.isVisible).toBe(true)
        view.set(undefined)
        expect(name.graphics.isVisible).toBe(false)
    })
    it('removes both markers immediately on cleared selection and cannot reappear after disposal', () => {
        const { view, ground, frame, name } = setup()
        view.set(character)
        expect(frame.graphics.isVisible && ground.graphics.isVisible).toBe(true)
        view.set(undefined)
        expect(frame.graphics.isVisible || ground.graphics.isVisible).toBe(false)
        view.set(character)
        view.clear()
        expect(frame.graphics.isVisible || ground.graphics.isVisible).toBe(false)
        view.set(character)
        view.dispose()
        view.dispose()
        view.set(character)
        expect(frame.graphics.isVisible || ground.graphics.isVisible).toBe(false)
        expect(frame.kill).toHaveBeenCalledOnce()
        expect(ground.kill).toHaveBeenCalledOnce()
        expect(name.kill).toHaveBeenCalledOnce()
    })
    it('draws four outlined gold corners and a separate translucent ground ring', () => {
        const { view, frame, ground } = setup()
        view.set(character)
        const strokes: { color: string; width: number }[] = []
        const context = {
            strokeStyle: '',
            lineWidth: 0,
            fillStyle: '',
            beginPath: vi.fn<() => void>(),
            moveTo: vi.fn<(x: number, y: number) => void>(),
            lineTo: vi.fn<(x: number, y: number) => void>(),
            strokeRect: vi.fn<() => void>(),
            ellipse: vi.fn<() => void>(),
            fill: vi.fn<() => void>(),
            stroke: () => strokes.push({ color: context.strokeStyle, width: context.lineWidth }),
        }
        frame.graphics.use.mock.calls[0]![0].options.draw(
            context as unknown as CanvasRenderingContext2D
        )
        expect(context.moveTo).toHaveBeenCalledTimes(4)
        expect(context.lineTo).toHaveBeenCalledTimes(8)
        expect(strokes).toEqual([
            { color: '#26301ddd', width: 3 },
            { color: '#ffe295', width: 1 },
        ])
        ground.graphics.use.mock.calls[0]![0].options.draw(
            context as unknown as CanvasRenderingContext2D
        )
        expect(context.ellipse).toHaveBeenCalledOnce()
        expect(context.fill).toHaveBeenCalledOnce()
        expect(context.fillStyle).toBe('#ffd97922')
    })
})

it('places the furnace name above its sprite without moving the footprint marker', () => {
    const actors: ViewActor[] = []
    const furnaces = new FurnaceViews({
        add: (actor: ViewActor) => actors.push(actor),
    } as unknown as Engine)
    const { view, frame, name } = setup(undefined, undefined, (id) => furnaces.nameAnchor(id))
    const furnace: WorldObjectSnapshot = {
        id: 'smithy-furnace',
        kind: 'furnace',
        name: 'Печь',
        position: { x: 316, y: 408 },
        bounds: { x: 300, y: 400, width: 32, height: 16 },
        depleted: false,
        furnace: { status: 'idle' },
    }
    view.set({ ...furnace, key: `world:${furnace.id}`, kind: 'object' })
    furnaces.update([furnace])
    view.reposition()
    const sprite = actors[0]!
    expect(frame.pos).toEqual({ x: 297, y: 397 })
    expect(name.text).toBe('Печь')
    expect(name.pos).toEqual({ x: 316, y: sprite.pos.y - 8 })
    expect(name.z).toBeGreaterThan(sprite.z)
})

it('tracks the rendered pose between snapshots with no selection or geometry replacement', () => {
    let position = { x: 108, y: 205 }
    const { view, frame, ground } = setup(() => position)
    view.set(character)
    expect(ground.pos).toEqual({ x: 108, y: 206 })
    position = { x: 116, y: 210 }
    view.reposition()
    expect(frame.pos).toEqual({ x: 101, y: 178 })
    expect(ground.pos).toEqual({ x: 116, y: 211 })
    expect(frame.graphics.use).toHaveBeenCalledOnce()
    expect(character.position).toEqual({ x: 100, y: 200 })
})

it('moves the selected cart bounds with its rendered position', () => {
    let position = { x: 100, y: 100 }
    const { view, frame } = setup(undefined, (id) => (id === 'cart' ? position : undefined))
    const bounds = Object.freeze({ x: 93, y: 94, width: 14, height: 12 })
    view.set({ key: 'chest:cart', position, bounds })
    expect(frame.pos).toEqual({ x: 90, y: 91 })
    position = { x: 103, y: 102 }
    view.reposition()
    expect(frame.pos).toEqual({ x: 93, y: 93 })
    expect(frame.graphics.use).toHaveBeenCalledTimes(1)
})

it('distinguishes allied circles and shields from hostile diamonds and crossed blades', () => {
    const { view, frame, ground } = setup()
    const context = {
        beginPath: vi.fn<CanvasRenderingContext2D['beginPath']>(),
        moveTo: vi.fn<CanvasRenderingContext2D['moveTo']>(),
        lineTo: vi.fn<CanvasRenderingContext2D['lineTo']>(),
        closePath: vi.fn<CanvasRenderingContext2D['closePath']>(),
        arc: vi.fn<CanvasRenderingContext2D['arc']>(),
        ellipse: vi.fn<CanvasRenderingContext2D['ellipse']>(),
        strokeRect: vi.fn<CanvasRenderingContext2D['strokeRect']>(),
        fill: vi.fn<CanvasRenderingContext2D['fill']>(),
        stroke: vi.fn<CanvasRenderingContext2D['stroke']>(),
    }
    view.set({ ...character, relationship: 'friendly' })
    ground.graphics.use.mock.lastCall![0].options.draw(
        context as unknown as CanvasRenderingContext2D
    )
    expect(context.ellipse).toHaveBeenCalledOnce()
    frame.graphics.use.mock.lastCall![0].options.draw(
        context as unknown as CanvasRenderingContext2D
    )
    expect(context.closePath).toHaveBeenCalledOnce() // closed shield outline
    expect(context.lineTo).toHaveBeenCalledWith(15, 10)

    vi.clearAllMocks()
    view.set({ ...character, relationship: 'hostile' })
    const enemyFrame = frame.graphics.use.mock.lastCall![0]
    const enemyGround = ground.graphics.use.mock.lastCall![0]
    enemyGround.options.draw(context as unknown as CanvasRenderingContext2D)
    expect(context.ellipse).not.toHaveBeenCalled()
    expect(context.lineTo.mock.calls).toEqual([
        [16, 1],
        [30, 6],
        [16, 11],
    ])
    context.closePath.mockClear()
    enemyFrame.options.draw(context as unknown as CanvasRenderingContext2D)
    expect(context.closePath).not.toHaveBeenCalled() // open crossing blades
    expect(context.lineTo).toHaveBeenCalledWith(18, 9)
    view.set({ ...character, position: { x: 110, y: 200 }, relationship: 'hostile' })
    expect(frame.graphics.use).toHaveBeenCalledOnce()
    expect(ground.graphics.use).toHaveBeenCalledOnce()
})

it('highlights only the exact compound shoreline without a ring or internal water seams', () => {
    const { view, ground, frame } = setup()
    const target: TargetHighlight = {
        key: 'world:pond',
        kind: 'object',
        position: { x: 112, y: 112 },
        bounds: { x: 64, y: 64, width: 96, height: 96 },
        interactionAreas: [
            { x: 64, y: 64, width: 16, height: 96 },
            { x: 80, y: 144, width: 80, height: 16 },
        ],
    }
    view.set(target)
    expect(ground.graphics.isVisible).toBe(false)
    expect(frame.pos).toEqual({ x: 61, y: 61 })
    const context = {
        fillRect: vi.fn<CanvasRenderingContext2D['fillRect']>(),
        beginPath: vi.fn<CanvasRenderingContext2D['beginPath']>(),
        moveTo: vi.fn<CanvasRenderingContext2D['moveTo']>(),
        lineTo: vi.fn<CanvasRenderingContext2D['lineTo']>(),
        stroke: vi.fn<CanvasRenderingContext2D['stroke']>(),
    }
    frame.graphics.use.mock.lastCall![0].options.draw(
        context as unknown as CanvasRenderingContext2D
    )
    expect(context.fillRect.mock.calls).toEqual([
        [3, 3, 16, 96],
        [19, 83, 80, 16],
    ])
    const segments = context.moveTo.mock.calls.map((from, index) => ({
        from,
        to: context.lineTo.mock.calls[index],
    }))
    expect(segments).not.toContainEqual({ from: [19, 83], to: [19, 99] })
    expect(context.stroke).toHaveBeenCalledTimes(2)
    view.set({ ...target, key: 'world:same-shape' })
    expect(frame.graphics.use).toHaveBeenCalledOnce()
})
