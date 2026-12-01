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
        run.engine.currentScene.camera.pos = vec(336, 111)
        const observer = characterFixture('dungeon-exit-observer', { facing: 'up' })
        scene.updateLighting([observer], observer.id)
        const dark = await captureExit(run)
        position = { x: 352, y: 113 }
        scene.updateLighting([{ ...observer, lightSource: 'lantern' }], observer.id)
        const lit = await captureExit(run)
        return { ...run.contextStatus(), dark, lit }
    } finally {
        await run.owner.cancel()
    }
}

async function captureExit(run: TestEngine) {
    const { imageUrl, colorAt } = await dungeonFrame(run)
    return {
        imageUrl,
        arch: colorAt(352, 63)[0]!,
        tread: colorAt(352, 79)[0]!,
        wall: colorAt(384, 63)[0]!,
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
        scene.updateLighting([{ ...observer, lightSource: 'lantern' }], observer.id)
        const holder = await captureFixtures(run)
        position = { x: 168, y: 312 }
        run.engine.currentScene.camera.pos = vec(168, 295)
        scene.revealDungeon([spikes])
        const strike = await captureStrikes(run, scene, spikes.id)
        return { ...run.contextStatus(), torch, spring, springLast, dark, holder, strike }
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
