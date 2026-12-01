import type {
    DoorState,
    Vector2,
    WorldObjectBounds,
    WorldObjectSnapshot,
} from '@my-game-ratata/contracts'
import { vec } from 'excalibur'

import { DoorViews } from '../../src/game/runtime/doorViews'
import {
    mapHasLineOfSight,
    type MapVisibility,
    updateObstacleVisibility,
} from '../../src/game/runtime/mapVisibility'
import { SceneMapView } from '../../src/game/runtime/sceneMapActor'
import { loadRenderedTiledMap } from '../../src/game/runtime/tiledMap'
import { characterFixture } from '../../src/game/testing/characterFixture'
import { dungeonFrame } from './dungeonLandingProbe'
import { mountEngine, startEngine, type TestEngine } from './engineSupport'

export async function verifyDungeonDoorArt(doors: WorldObjectSnapshot[], id: string) {
    const door = doors.find((object) => object.id === id)
    if (!door?.door) throw new Error('Generated corridor door is missing')
    const { x, y, width, height } = door.bounds
    const origin = { x: x + width / 2, y: y + height + 12 }
    const run = mountEngine()
    const scene = new SceneMapView(run.engine, () => origin)
    const doorViews = new DoorViews(run.engine)
    run.owner.addCleanup(() => {
        doorViews.clear()
        scene.dispose()
    })
    try {
        const map = await loadRenderedTiledMap('/game/map', 'generated-door-art.json')
        await startEngine(run)
        const camera = run.engine.currentScene.camera
        camera.pos = vec(origin.x, y - 5)
        camera.zoom = 1.5
        doorViews.setMap(map.facadeDoorIds, map.dungeonDoorArt)
        const observer = characterFixture('dungeon-door-art-observer', {
            facing: 'up',
            lightSource: 'lantern',
        })
        const showDoor = (state: DoorState) => {
            const objects = doors.map((current) =>
                current.id === id ? { ...current, door: { state } } : current
            )
            doorViews.update(objects, () => true)
            if (updateObstacleVisibility(map.visibility, [], undefined, objects))
                scene.refreshDungeonOcclusion()
        }
        const frame = () => captureDoorArt(run, map.visibility, door.bounds, origin)
        scene.setMap({ ...map, dungeonLights: undefined })
        showDoor('closed')
        const closed = await frame()
        showDoor('open')
        const open = await frame()
        scene.setMap({ ...map, dungeonLights: [] })
        scene.updateLighting([observer], observer.id)
        showDoor('closed')
        const closedLit = await frame()
        showDoor('open')
        const openLit = await frame()
        return { ...run.contextStatus(), closed, open, closedLit, openLit }
    } finally {
        await run.owner.cancel()
    }
}

async function captureDoorArt(
    run: TestEngine,
    visibility: MapVisibility,
    { x, y, width }: WorldObjectBounds,
    origin: Vector2
) {
    run.clock.step(16)
    const { imageUrl, colorAt } = await dungeonFrame(run)
    const target = { x: origin.x, y: y - 34 }
    const brightnessAt = (x: number, y: number) => colorAt(x, y)[0]!
    const brightestAlong = (column: number, rows: number[]) =>
        Math.max(...rows.map((row) => brightnessAt(column, y + row)))
    const throughLane = (lane: number) =>
        mapHasLineOfSight(visibility, { ...origin, x: lane }, { ...target, x: lane })
    const jambCenters = [x - 8, x + width + 7]
    const jambCourses = [4, 5, 6, 8, 9, 10, 12, 13, 14]
    return {
        imageUrl,
        leaf: colorAt(x + 19, y + 3),
        arch: brightestAlong(origin.x, [-17, -16, -15, -14]),
        jambs: jambCenters.map((center) => ({
            cap: brightestAlong(center, [-4, -3, -2, -1]),
            bricks: [center - 2, center, center + 2].map((column) =>
                brightestAlong(column, jambCourses)
            ),
        })),
        jambEdges: [x - 2, x + width + 1].map((column) => brightestAlong(column, jambCourses)),
        aboveArch: [4, 12, 20, 28].map((offset) =>
            brightestAlong(x + offset, [-28, -27, -26, -25, -24, -23, -22, -21])
        ),
        aperture: [-3, 0, 3].map((offset) =>
            brightestAlong(origin.x + offset, [4, 5, 8, 9, 10, 11])
        ),
        far: brightnessAt(target.x, target.y),
        lineOfSight: [x + width / 4, x + (width * 3) / 4].map(throughLane),
        jambLineOfSight: jambCenters.map(throughLane),
    }
}
