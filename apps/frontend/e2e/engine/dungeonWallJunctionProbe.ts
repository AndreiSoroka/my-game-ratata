import { vec } from 'excalibur'

import { SceneMapView } from '../../src/game/runtime/sceneMapActor'
import { loadRenderedTiledMap, type RenderedTiledMap } from '../../src/game/runtime/tiledMap'
import { characterFixture } from '../../src/game/testing/characterFixture'
import { dungeonFrame } from './dungeonLandingProbe'
import { mountEngine, startEngine } from './engineSupport'

export interface WallJunctionView {
    asset: string
    column: number
    row: number
    side: 'east' | 'west'
    continues: boolean
    approachX?: number
}

export async function verifyDungeonWallJunctions(views: WallJunctionView[]) {
    const run = mountEngine()
    let position = { x: 0, y: 0 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        await startEngine(run)
        const observer = characterFixture('dungeon-junction-observer', {
            facing: 'down',
            lightSource: 'lantern',
        })
        const captures = []
        let currentMap: { asset: string; map: RenderedTiledMap } | undefined
        for (const { asset, column, row, side, continues, approachX } of views) {
            if (asset !== currentMap?.asset) {
                const map = await loadRenderedTiledMap('/game/map', asset)
                scene.setMap(map)
                currentMap = { asset, map }
            }
            const x = column * currentMap.map.tileWidth
            const y = row * currentMap.map.tileHeight
            run.engine.currentScene.camera.pos = vec(x + 8, y)
            run.engine.currentScene.camera.zoom = 2
            position = { x: x + (approachX ?? (side === 'east' ? 23 : -7)), y: y - 18 }
            scene.updateLighting([observer], observer.id)
            run.clock.step(16)
            const { imageUrl, colorAt } = await dungeonFrame(run)
            const sample = (dx: number, dy: number) => colorAt(x + dx, y + dy)[0]!
            const wall = side === 'east' ? 2 : 13
            const edge = currentMap.map.tileWidth - 1 - wall
            captures.push({
                name: `${continues ? 'continuing-rail' : 'wall-end'}-${side}-${row}`,
                imageUrl,
                cap: sample(wall, 4),
                masonry: sample(wall, 12),
                rails: approachX === undefined ? [sample(edge, 14)] : [],
                rearCap: continues ? [] : [sample(side === 'east' ? 19 : -4, 15), sample(edge, 20)],
                void: continues ? [] : [sample(wall, 20), sample(wall, 26)],
            })
        }
        return { ...run.contextStatus(), captures }
    } finally {
        await run.owner.cancel()
    }
}
