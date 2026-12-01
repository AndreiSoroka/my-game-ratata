import { vec } from 'excalibur'

import { SceneMapView } from '../../src/game/runtime/sceneMapActor'
import { loadRenderedTiledMap } from '../../src/game/runtime/tiledMap'
import { characterFixture } from '../../src/game/testing/characterFixture'
import { dungeonFrame } from './dungeonLandingProbe'
import { mountEngine, startEngine } from './engineSupport'

export interface SideStairView {
    asset: string
    x: number
    y: number
    entry: 'east' | 'west'
    below?: boolean
}

export async function verifyDungeonSideStairs(views: SideStairView[]) {
    const run = mountEngine()
    let position = { x: 0, y: 0 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        await startEngine(run)
        const observer = characterFixture('dungeon-side-stair-observer', { lightSource: 'lantern' })
        const captures = []
        for (const { asset, x, y, entry, below } of views) {
            const map = await loadRenderedTiledMap('/game/map', asset)
            scene.setMap(map)
            run.engine.currentScene.camera.pos = vec(x + 16, y + 12)
            run.engine.currentScene.camera.zoom = 1.5
            const east = entry === 'east'
            position = below ? { x: x + 17, y: y + 62 } : { x: x + (east ? 41 : -9), y: y + 16 }
            const facing = below ? 'up' : east ? 'left' : 'right'
            scene.updateLighting([{ ...observer, facing }], observer.id)
            run.clock.step(16)
            const { imageUrl, colorAt } = await dungeonFrame(run)
            const pixels = (columns: number[], rows: number[]) =>
                columns.map((dx) => Math.max(...rows.map((dy) => colorAt(x + dx, y + dy)[0]!)))
            captures.push({
                imageUrl,
                upperCap: pixels([5, 14, 21, 28], [-19, -18, -17]),
                upperMasonry: pixels([5, 14, 21, 28], [-12, -9, -5]),
                lowerCap: pixels([7, 14, 23, 30], [29, 30, 31, 33, 35, 36]),
                lowerMasonry: pixels([5, 14, 21, 28], [37, 40, 44]),
                outside: pixels([east ? -10 : 41], [7, 9]),
            })
        }
        return { ...run.contextStatus(), captures }
    } finally {
        await run.owner.cancel()
    }
}
