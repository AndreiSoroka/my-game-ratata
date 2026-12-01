import type { Vector2 } from '@my-game-ratata/contracts'
import { vec } from 'excalibur'

import type { RenderedTiledMap } from '../../src/game/runtime/tiledMap'
import { capture, pixel, type TestEngine } from './engineSupport'

const tileSize = 16

export async function verifyWaterRockFrames(
    run: TestEngine,
    map: RenderedTiledMap,
    setup: (center: Vector2) => Promise<void>,
    frameMs: number,
    reducedMotion: boolean
): Promise<boolean[]> {
    const rocks = map.animatedWaterRocks
    const region = rocks?.regions[0]
    if (!rocks || !region) throw new Error('Expected an animated rock in the pond map')
    const expected = rockAtlasFrames(rocks.atlas)
    await setup({ x: region.x + tileSize / 2, y: region.y + tileSize / 2 })
    const matches: boolean[] = []
    for (let frame = 0; frame <= expected.length; frame += 1) {
        const screenshot = await capture(run, frame === 0 ? 1 : frameMs)
        const index = reducedMotion ? 0 : frame % expected.length
        matches.push(matchesRockAtlas(run, screenshot, region, expected[index]!))
    }
    return matches
}

function rockAtlasFrames(atlas: HTMLImageElement): Uint8ClampedArray[] {
    const canvas = document.createElement('canvas')
    canvas.width = atlas.naturalWidth
    canvas.height = tileSize
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('Canvas 2D is not available')
    context.drawImage(atlas, 0, 0)
    return Array.from(
        { length: canvas.width / tileSize },
        (_, index) => context.getImageData(index * tileSize, 0, tileSize, tileSize).data
    )
}

function matchesRockAtlas(
    run: TestEngine,
    screenshot: ImageData,
    position: Vector2,
    expected: Uint8ClampedArray
): boolean {
    for (let y = 0; y < tileSize; y += 1) {
        for (let x = 0; x < tileSize; x += 1) {
            const screen = run.engine.worldToScreenCoordinates(
                vec(position.x + x + 0.5, position.y + y + 0.5)
            )
            const sample = pixel(screenshot, Math.floor(screen.x), Math.floor(screen.y))
            const offset = (y * tileSize + x) * 4
            if (sample.some((channel, index) => channel !== expected[offset + index])) return false
        }
    }
    return true
}
