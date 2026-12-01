import { writeFile } from 'node:fs/promises'

import {
    CENTER_LOCATION_ID,
    DEBUG_PROCEDURAL_CAVE_ID,
    REGION_NAME,
    type WorldObjectSnapshot,
} from '@my-game-ratata/contracts'
import { expect, test } from '@playwright/test'

import {
    type DungeonDefinition,
    generateDungeonFloors,
    generateDungeonMap,
} from '../../../../scripts/generate-dungeons.mjs'
import type { TiledMap } from '../../src/game/runtime/tiledMap'
import type {} from './harness'

test('preserves the native arch between two brick jambs and lights the open threshold', async ({
    page,
}, info) => {
    const definition: DungeonDefinition = {
        id: DEBUG_PROCEDURAL_CAVE_ID,
        name: 'Door art',
        size: 'large',
        surfaceLocationId: CENTER_LOCATION_ID,
        dangerLevel: 0,
        towerVariant: 0,
        floorCount: 5,
        useMaximumRooms: true,
    }
    const [floor] = generateDungeonFloors(definition)
    const map = generateDungeonMap(floor!, 'ratata-debug', REGION_NAME) as TiledMap
    const doors = readDoors(map)
    const corridor = doors.find((door) => door.id.includes(':door:corridor-'))
    expect(corridor).toBeDefined()
    await page.route('**/game/map/generated-door-art.json', (route) => route.fulfill({ json: map }))
    await page.goto('/e2e/engine/')
    await page.getByRole('button', { name: 'Enable engine audio' }).click()
    const { closed, open, closedLit, openLit, ...context } = await page.evaluate(
        ({ doors, id }) => window.engineHarness.dungeonDoorArt(doors, id),
        { doors, id: corridor!.id }
    )
    expect(context).toEqual({ webgl2: true, lost: false, lostEvents: 0, preserve: false })
    for (const [name, frame] of Object.entries({ closed, open, closedLit, openLit })) {
        const path = info.outputPath(`${name}.png`)
        await writeFile(path, Buffer.from(frame.imageUrl.split(',')[1]!, 'base64'))
        await info.attach(name, {
            path,
            contentType: 'image/png',
        })
    }
    for (const jamb of closed.jambs) {
        expect(jamb.cap).toBeGreaterThan(130)
        expect(Math.max(...jamb.bricks)).toBeGreaterThan(95)
        expect(Math.max(...jamb.bricks)).toBeLessThan(145)
    }
    expect(open.jambs).toEqual(closed.jambs)
    expect(Math.max(...open.jambEdges)).toBeLessThan(145)
    expect(Math.max(...closed.aboveArch, ...open.aboveArch)).toBeLessThan(100)
    expect(Math.max(...open.aperture)).toBeLessThan(95)
    expect(closed.leaf).not.toEqual(open.leaf)
    expect(closed.arch).toBeGreaterThan(120)
    expect(open.arch).toBeGreaterThan(95)
    for (const lit of [closedLit, openLit]) {
        expect(lit.arch).toBeGreaterThan(50)
        for (const jamb of lit.jambs) expect(jamb.cap).toBeGreaterThan(60)
    }
    expect(closedLit.lineOfSight).toEqual([false, false])
    expect(openLit.lineOfSight).toEqual([true, true])
    expect(openLit.jambLineOfSight).toEqual([false, false])
    expect(closedLit.far).toBeLessThan(20)
    expect(openLit.far).toBeGreaterThan(25)
})

function readDoors(map: TiledMap): WorldObjectSnapshot[] {
    return (map.layers.find(({ name }) => name === 'World interactions')?.objects ?? []).flatMap(
        ({ type, properties, x, y, width = 16, height = 16 }) => {
            const id = properties?.find(({ name }) => name === 'interactionId')?.value
            if (type !== 'door' || typeof id !== 'string') return []
            return [
                {
                    id,
                    kind: 'door',
                    door: { state: 'closed' },
                    bounds: { x, y, width, height },
                    position: { x, y },
                    depleted: false,
                },
            ]
        }
    )
}
