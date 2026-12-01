import type { DungeonRevealSnapshot } from '@my-game-ratata/contracts'
import { vec } from 'excalibur'

import { updateObstacleVisibility } from '../../src/game/runtime/mapVisibility'
import { SceneMapView } from '../../src/game/runtime/sceneMapActor'
import { loadRenderedTiledMap } from '../../src/game/runtime/tiledMap'
import { characterFixture } from '../../src/game/testing/characterFixture'
import { mountEngine, pixel, startEngine, type TestEngine } from './engineSupport'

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
        const wallTorch = await captureLanding(run)
        scene.updateLighting([{ ...observer, facing: 'up', lightSource: 'lantern' }], observer.id)
        const south = await captureLanding(run)
        return { ...run.contextStatus(), north, south, wallTorch }
    } finally {
        await run.owner.cancel()
    }
}

export async function verifyDungeonStairMasonry() {
    const run = mountEngine()
    const position = { x: 192, y: 324 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        const map = await loadRenderedTiledMap('/game/map', 'debug-stair-masonry.json')
        await startEngine(run)
        scene.setMap(map)
        run.engine.currentScene.camera.pos = vec(192, 336)
        const observer = characterFixture('dungeon-stair-observer', {
            facing: 'down',
            lightSource: 'lantern',
        })
        scene.updateLighting([observer], observer.id)
        const { imageUrl, colorAt } = await dungeonFrame(run)
        return {
            ...run.contextStatus(),
            imageUrl,
            leftJoin: [158, 162, 168, 173].map((x) => colorAt(x, 340)[0]!),
            rightJoin: [210, 215, 221, 225].map((x) => colorAt(x, 340)[0]!),
            brickwork: [162, 167, 214, 221].map((x) => colorAt(x, 349)[0]!),
            rails: [colorAt(173, 356)[0]!, colorAt(210, 356)[0]!],
            voidBesideRails: [colorAt(167, 356)[0]!, colorAt(214, 356)[0]!],
        }
    } finally {
        await run.owner.cancel()
    }
}

export async function verifyDungeonAscents() {
    const run = mountEngine()
    let position = { x: 192, y: 232 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        const [map, descent] = await Promise.all([
            loadRenderedTiledMap('/game/map', 'debug-ascents.json'),
            loadRenderedTiledMap('/game/map', 'debug-descent-backing.json'),
        ])
        await startEngine(run)
        scene.setMap(map)
        const observer = characterFixture('dungeon-ascent-observer', {
            facing: 'up',
            lightSource: 'lantern',
        })
        scene.updateLighting([observer], observer.id)
        run.engine.currentScene.camera.zoom = 2
        run.engine.currentScene.camera.pos = vec(192, 204)
        const wide = await captureWideAscent(run)
        run.engine.currentScene.camera.pos = vec(88, 110)
        position = { x: 76, y: 128 }
        const left = await captureCompactAscent(run)
        position = { x: 100, y: 128 }
        const right = await captureCompactAscent(run)
        scene.setMap(descent)
        run.engine.currentScene.camera.zoom = 2
        run.engine.currentScene.camera.pos = vec(80, 233)
        position = { x: 80, y: 196 }
        scene.updateLighting([{ ...observer, facing: 'down' }], observer.id)
        const insideBacking = await captureStairBacking(run)
        position = { x: 80, y: 266 }
        scene.updateLighting([observer], observer.id)
        const outsideBacking = await captureStairBacking(run)
        return {
            ...run.contextStatus(),
            wide,
            left,
            right,
            insideBacking,
            outsideBacking,
        }
    } finally {
        await run.owner.cancel()
    }
}

async function captureWideAscent(run: TestEngine) {
    const { imageUrl, colorAt } = await dungeonFrame(run)
    return {
        imageUrl,
        rearCap: [178, 191, 205].map((x) => colorAt(x, 180)[0]!),
        voidBesideCap: [174, 210].map((x) => colorAt(x, 180)[0]!),
    }
}

async function captureStairBacking(run: TestEngine) {
    const { imageUrl, colorAt } = await dungeonFrame(run)
    return { imageUrl, wall: [72, 86].map((x) => colorAt(x, 242)[0]!) }
}

async function captureCompactAscent(run: TestEngine) {
    const { imageUrl, colorAt } = await dungeonFrame(run)
    return {
        imageUrl,
        cap: [83, 88, 94].map((x) => colorAt(x, 98)[0]!),
        sides: [82, 94].map((x) => colorAt(x, 100)[0]!),
    }
}

async function captureLanding(run: TestEngine) {
    const { imageUrl, colorAt } = await dungeonFrame(run)
    return {
        imageUrl,
        caps: [colorAt(72, 211), colorAt(136, 211)],
        mount: colorAt(148, 216),
        flame: colorAt(152, 221),
        corridor: colorAt(120, 221),
    }
}

export async function verifySecretMouth(reveals: DungeonRevealSnapshot[]) {
    const run = mountEngine()
    let position = { x: 280, y: 201 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        const map = await loadRenderedTiledMap('/game/map', 'debug-landing-lighting.json')
        await startEngine(run)
        scene.setMap(map)
        run.engine.currentScene.camera.pos = vec(280, 206)
        if (!scene.revealDungeon(reveals)) throw new Error('Secret wall patch is missing')
        updateObstacleVisibility(map.visibility, [])
        scene.refreshDungeonOcclusion()
        const observer = characterFixture('dungeon-mouth-observer', {
            lightSource: 'lantern',
        })
        scene.updateLighting([observer], observer.id)
        const north = await captureMouth(run)
        position = { x: 280, y: 240 }
        scene.updateLighting([{ ...observer, facing: 'up' }], observer.id)
        const south = await captureMouth(run)
        position = { x: 280, y: 147 }
        scene.updateLighting([observer], observer.id)
        const chamber = await captureMouth(run)
        run.engine.currentScene.camera.pos = vec(304, 108)
        run.engine.currentScene.camera.zoom = 1.5
        const pillars = []
        for (const [side, facing, y, farY] of [
            ['north', 'down', 72, 120],
            ['south', 'up', 136, 88],
        ] as const) {
            position = { x: 296, y }
            scene.updateLighting([{ ...observer, facing }], observer.id)
            const { imageUrl, colorAt } = await dungeonFrame(run)
            pillars.push({
                side,
                imageUrl,
                cap: colorAt(312, 100)[0]!,
                masonry: [307, 312, 316].map((x) =>
                    Math.max(...[104, 108].map((row) => colorAt(x, row)[0]!))
                ),
                far: colorAt(314, farY)[0]!,
            })
        }
        return { ...run.contextStatus(), north, south, chamber, pillars }
    } finally {
        await run.owner.cancel()
    }
}

async function captureMouth(run: TestEngine) {
    const { imageUrl, colorAt } = await dungeonFrame(run)
    return {
        imageUrl,
        shoulders: [colorAt(262, 216)[0], colorAt(294, 216)[0]],
        flame: colorAt(264, 221),
        corridor: colorAt(280, 224)[0],
        rims: [colorAt(270, 198)[0], colorAt(290, 198)[0]],
        joined: [
            colorAt(269, 172)[0],
            colorAt(269, 179)[0],
            colorAt(290, 172)[0],
            colorAt(290, 179)[0],
        ],
    }
}

export async function dungeonFrame(run: TestEngine) {
    const pending = run.engine.screenshot()
    run.clock.step(16)
    const image = await pending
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
    return { imageUrl: image.src, colorAt }
}
