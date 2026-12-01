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
                cap: Math.max(...[830, 831, 832, 833, 834].map((y) => colorAt(nearRail, y)[0]!)),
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
                brickwork: [708, 712, 716].map((row) => colorAt(1033, row)[0]!),
                oppositeFloor: colorAt(1034, side === 'north' ? 737 : 687)[0]!,
            })
        }
        return { ...run.contextStatus(), captures, top, facade }
    } finally {
        await run.owner.cancel()
    }
}

export async function verifyDungeonWallStrips() {
    const run = mountEngine()
    let position = { x: 0, y: 0 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        const map = await loadRenderedTiledMap('/game/map', 'debug-wall-strips.json')
        await startEngine(run)
        scene.setMap(map)
        run.engine.currentScene.camera.zoom = 2
        const observer = characterFixture('dungeon-wall-observer', { lightSource: 'lantern' })
        const horizontal = []
        for (const [name, column, row, side] of [
            ['outer-north', 6, 4, 'south'],
            ['outer-south', 6, 12, 'north'],
            ['shared-north', 9, 12, 'north'],
            ['shared-south', 9, 12, 'south'],
        ] as const) {
            const x = column * map.tileWidth + 8
            const y = row * map.tileHeight
            const north = side === 'north'
            position = { x, y: y + (north ? -24 : 40) }
            run.engine.currentScene.camera.pos = vec(x, y + 8)
            scene.updateLighting([{ ...observer, facing: north ? 'down' : 'up' }], observer.id)
            const { imageUrl, colorAt } = await dungeonFrame(run)
            const brightness = (dx: number, dy: number) => colorAt(x + dx, y + dy)[0]!
            horizontal.push({
                name,
                imageUrl,
                cap: [
                    [-7, -6, -5],
                    [-2, 0, 2],
                    [4, 5, 6],
                ].map((columns) =>
                    Math.max(
                        ...columns.flatMap((dx) => [-4, -3, -2, -1].map((dy) => brightness(dx, dy)))
                    )
                ),
                masonry: [4, 8, 12].map((dy) =>
                    Math.max(...[-4, 0, 4].map((dx) => brightness(dx, dy)))
                ),
                far: [6, 8].map((dy) => brightness(0, north ? 16 + dy : -dy)),
            })
        }
        const vertical = []
        for (const side of ['east', 'west'] as const) {
            const x = 14 * map.tileWidth
            const y = 9 * map.tileHeight + 8
            const west = side === 'west'
            position = { x: x + (west ? -24 : 40), y }
            run.engine.currentScene.camera.pos = vec(x + 8, y)
            scene.updateLighting([{ ...observer, facing: west ? 'right' : 'left' }], observer.id)
            const { imageUrl, colorAt } = await dungeonFrame(run)
            vertical.push({
                name: `shared-${side}`,
                imageUrl,
                edge: [-5, 0, 5].map((dy) => colorAt(x + (west ? 2 : 13), y + dy)[0]!),
                far: colorAt(x + (west ? 24 : -8), y)[0]!,
            })
        }
        return { ...run.contextStatus(), horizontal, vertical }
    } finally {
        await run.owner.cancel()
    }
}
