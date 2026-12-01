import { vec } from 'excalibur'

import { SceneMapView } from '../../src/game/runtime/sceneMapActor'
import { loadRenderedTiledMap } from '../../src/game/runtime/tiledMap'
import { characterFixture } from '../../src/game/testing/characterFixture'
import { mountEngine, pixel, startEngine, stepUntil, type TestEngine } from './engineSupport'

export async function verifyDungeonLanding() {
    const run = mountEngine()
    let position = { x: 104, y: 194 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        const map = await loadRenderedTiledMap('/game/map', 'debug-landing-lighting.json')
        await startEngine(run)
        scene.setMap(map)
        run.engine.currentScene.camera.pos = vec(104, 177)
        const observer = characterFixture('dungeon-landing-observer')
        scene.updateLighting([{ ...observer, lightSource: 'lantern' }], observer.id)
        const north = await captureLanding(run)
        position = { x: 104, y: 232 }
        scene.updateLighting([observer], observer.id)
        const south = await captureLanding(run)
        return { ...run.contextStatus(), north, south }
    } finally {
        await run.owner.cancel()
    }
}

async function captureLanding(run: TestEngine) {
    const image = await stepUntil(run.engine.screenshot(), run.clock)
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Dungeon landing readback context is missing')
    context.drawImage(image, 0, 0)
    const frame = context.getImageData(0, 0, canvas.width, canvas.height)
    const colorAt = (x: number, y: number) => {
        const screen = run.engine.worldToScreenCoordinates(vec(x + 0.5, y + 0.5))
        return pixel(frame, Math.floor(screen.x), Math.floor(screen.y))
    }
    return {
        imageUrl: image.src,
        caps: [colorAt(72, 207), colorAt(136, 207)],
        mount: colorAt(130, 216),
        flame: colorAt(136, 221),
        corridor: colorAt(120, 221),
    }
}
