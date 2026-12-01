import { vec } from 'excalibur'

import { SceneMapView } from '../../src/game/runtime/sceneMapActor'
import { loadRenderedTiledMap } from '../../src/game/runtime/tiledMap'
import { characterFixture } from '../../src/game/testing/characterFixture'
import { dungeonFrame } from './dungeonLandingProbe'
import { mountEngine, startEngine } from './engineSupport'

export async function verifyDungeonPartition() {
    const run = mountEngine()
    let position = { x: 1640, y: 792 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        const [map, northWall] = await Promise.all([
            loadRenderedTiledMap('/game/map', 'debug-partition.json'),
            loadRenderedTiledMap('/game/map', 'debug-partition-north.json'),
        ])
        await startEngine(run)
        scene.setMap(map)
        run.engine.currentScene.camera.pos = vec(1608, 797)
        run.engine.currentScene.camera.zoom = 1.5
        const observer = characterFixture('dungeon-partition-observer', { lightSource: 'lantern' })
        const captures = []
        for (const [side, facing, x, nearRail, farRail] of [
            ['east', 'left', 1640, 1613, 1602],
            ['west', 'right', 1576, 1602, 1613],
        ] as const) {
            position = { x, y: 792 }
            scene.updateLighting([{ ...observer, facing }], observer.id)
            const { imageUrl, colorAt } = await dungeonFrame(run)
            const rows = [773, 789, 805, 821]
            captures.push({
                side,
                imageUrl,
                near: rows.map((row) => colorAt(nearRail, row)[0]!),
                far: rows.map((row) => colorAt(farRail, row)[0]!),
                cap: colorAt(side === 'east' ? 1614 : 1601, 829)[0]!,
            })
        }
        position = { x: 1640, y: 721 }
        run.engine.currentScene.camera.pos = vec(1608, 719)
        scene.updateLighting([{ ...observer, facing: 'left' }], observer.id)
        const { imageUrl, colorAt } = await dungeonFrame(run)
        const top = { imageUrl, rail: [708, 716, 724, 732].map((row) => colorAt(1613, row)[0]!) }
        scene.setMap(northWall)
        run.engine.currentScene.camera.pos = vec(1039, 708)
        const facade = []
        for (const [side, facing, y] of [
            ['north', 'down', 678],
            ['south', 'up', 745],
        ] as const) {
            position = { x: 1032, y }
            scene.updateLighting([{ ...observer, facing }], observer.id)
            const { imageUrl, colorAt } = await dungeonFrame(run)
            facade.push({
                side,
                imageUrl,
                brickwork: [709, 713, 716].map((row) => colorAt(1032, row)[0]!),
                oppositeFloor: colorAt(1034, side === 'north' ? 737 : 687)[0]!,
            })
        }
        return { ...run.contextStatus(), captures, top, facade }
    } finally {
        await run.owner.cancel()
    }
}
