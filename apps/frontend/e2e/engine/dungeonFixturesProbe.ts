import type { DungeonRevealSnapshot, WorldObjectSnapshot } from '@my-game-ratata/contracts'
import { vec } from 'excalibur'

import { SceneMapView } from '../../src/game/runtime/sceneMapActor'
import { loadRenderedTiledMap } from '../../src/game/runtime/tiledMap'
import { characterFixture } from '../../src/game/testing/characterFixture'
import { dungeonFrame } from './dungeonLandingProbe'
import { mountEngine, startEngine, type TestEngine } from './engineSupport'

export async function verifyDungeonExit() {
    const run = mountEngine()
    let position = { x: 288, y: 144 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        const map = await loadRenderedTiledMap('/game/map', 'debug-combat-exit.json')
        await startEngine(run)
        scene.setMap(map)
        const art = readExitArt(map.bitmap)
        run.engine.currentScene.camera.pos = vec(352, 68)
        run.engine.currentScene.camera.zoom = 3
        const observer = characterFixture('dungeon-exit-observer', { facing: 'up' })
        scene.updateLighting([observer], observer.id)
        const dark = await captureExit(run)
        const lantern = { ...observer, lightSource: 'lantern' as const }
        position = { x: 352, y: 113 }
        scene.updateLighting([lantern], observer.id)
        const lit = await captureExit(run)
        position = { x: 328, y: 96 }
        const left = await captureExit(run)
        position = { x: 376, y: 96 }
        const right = await captureExit(run)
        return { ...run.contextStatus(), art, dark, lit, left, right }
    } finally {
        await run.owner.cancel()
    }
}

function readExitArt(bitmap: HTMLCanvasElement) {
    const context = bitmap.getContext('2d')
    if (!context) throw new Error('Surface exit readback context is missing')
    const occupied = (x: number, y: number, width: number, height: number) => {
        const { data } = context.getImageData(x, y, width, height)
        let count = 0
        for (let index = 3; index < data.length; index += 4) {
            if (data[index] !== 0) count++
        }
        return count
    }
    const adjacentCap = context.getImageData(320, 60, 16, 4).data
    const matchesWallCap = [336, 352].every((x) =>
        context
            .getImageData(x, 60, 16, 4)
            .data.every((value, index) => value === adjacentCap[index])
    )
    return {
        behind: occupied(320, 48, 64, 12),
        acrossOpening: occupied(336, 60, 32, 4),
        matchesWallCap,
        leftShoulder: occupied(336, 64, 4, 16),
        rightShoulder: occupied(364, 64, 4, 16),
    }
}

async function captureExit(run: TestEngine) {
    const { imageUrl, colorAt } = await dungeonFrame(run)
    const capAt = (x: number) => Math.max(...[60, 61, 62, 63].map((y) => colorAt(x, y)[0]!))
    return {
        imageUrl,
        acrossOpening: [337, 342, 350, 355, 362, 366].map(capAt),
        crown: [348, 355].map((x) => colorAt(x, 66)[0]!),
        jambs: [342, 362].map((x) => colorAt(x, 72)[0]!),
        tread: colorAt(352, 79)[0]!,
        walls: [332, 374].map(capAt),
        above: [328, 350, 376].map((x) => colorAt(x, 55)[0]!),
    }
}

export async function verifyDungeonFixtures(spikes: DungeonRevealSnapshot) {
    const run = mountEngine()
    let position = { x: 288, y: 242 }
    const scene = new SceneMapView(run.engine, () => position)
    run.owner.addCleanup(() => scene.dispose())
    try {
        const map = await loadRenderedTiledMap('/game/map', 'debug-fixtures.json')
        await startEngine(run)
        scene.setMap(map)
        run.engine.currentScene.camera.pos = vec(288, 240)
        const observer = characterFixture('dungeon-fixtures-observer', { facing: 'up' })
        scene.updateLighting([observer], observer.id)
        const torch = await captureFixtures(run)
        advanceFrames(run, 12)
        const spring = await captureFixtures(run)
        advanceFrames(run, 12)
        const springLast = await captureFixtures(run)
        const depleted: WorldObjectSnapshot = {
            id: 'dungeon-debug-shallow:wall-torch:16:13',
            kind: 'wall_torch',
            bounds: { x: 256, y: 208, width: 16, height: 16 },
            position: { x: 264, y: 227 },
            depleted: true,
        }
        scene.syncDungeonFixtures(100_000, [depleted])
        const dark = await captureFixtures(run)
        // The carried torch points left so its halo is centered on the removed wall source.
        const beforePickup = position
        position = { x: 280, y: 227 }
        scene.updateLighting([{ ...observer, facing: 'left', lightSource: 'torch' }], observer.id)
        const held = await captureFixtures(run)
        position = beforePickup
        scene.updateLighting([{ ...observer, lightSource: 'lantern' }], observer.id)
        const holder = await captureFixtures(run)
        position = { x: 168, y: 312 }
        run.engine.currentScene.camera.pos = vec(168, 295)
        scene.revealDungeon([spikes])
        const strike = await captureStrikes(run, scene, spikes.id)
        return { ...run.contextStatus(), torch, spring, springLast, dark, held, holder, strike }
    } finally {
        await run.owner.cancel()
    }
}

async function captureFixtures(run: TestEngine) {
    const { imageUrl, colorAt } = await dungeonFrame(run)
    return {
        imageUrl,
        flow: colorAt(312, 215),
        masonry: colorAt(305, 215),
        flame: colorAt(264, 221),
        holder: colorAt(263, 222),
        halo: colorAt(264, 241),
        haloProfile: [36, 54, 65, 68].map((distance) => colorAt(264, 227 + distance)[0]!),
    }
}

async function captureStrikes(run: TestEngine, scene: SceneMapView, objectId: string) {
    const dormant = await dungeonFrame(run)
    const activatedAt = 110_000
    const event = {
        kind: 'dungeon_spikes',
        objectId,
        locationId: 'dungeon-debug-shallow',
        position: { x: 168, y: 296 },
        activatedAt,
    } as const
    scene.receiveDungeonEvent(event)
    advanceFrames(run, 10)
    const raised = await dungeonFrame(run)
    scene.syncDungeonFixtures(111_000)
    const retracted = await dungeonFrame(run)
    scene.receiveDungeonEvent(event)
    const replay = await dungeonFrame(run)
    const tile = (frame: Awaited<ReturnType<typeof dungeonFrame>>) =>
        Array.from({ length: 256 }, (_, index) =>
            frame.colorAt(160 + (index % 16), 288 + Math.floor(index / 16))
        )
    return {
        imageUrl: raised.imageUrl,
        dormant: tile(dormant),
        raised: tile(raised),
        retracted: tile(retracted),
        replay: tile(replay),
    }
}

function advanceFrames(run: TestEngine, frames: number): void {
    for (let frame = 0; frame < frames; frame++) run.clock.step(16)
}
