import { writeFile } from 'node:fs/promises'

import {
    CENTER_LOCATION_ID,
    DEBUG_PROCEDURAL_CAVE_ID,
    REGION_NAME,
} from '@my-game-ratata/contracts'
import { expect, test } from '@playwright/test'

import {
    debugDungeonDefinitions,
    generateDebugDungeonMap,
} from '../../../../scripts/generate-debug-dungeons.mjs'
import { generateDungeonFloors } from '../../../../scripts/generate-dungeons.mjs'
import type {} from './harness'

test('lights both faces of an interior room partition from its walkable sides', async ({
    page,
}, info) => {
    const cave = debugDungeonDefinitions(CENTER_LOCATION_ID).find(
        ({ id }) => id === DEBUG_PROCEDURAL_CAVE_ID
    )!
    const floors = generateDungeonFloors(cave)
    for (const [file, floor] of [
        ['debug-partition.json', floors[0]!],
        ['debug-partition-north.json', floors[2]!],
    ] as const) {
        const map = generateDebugDungeonMap(floor, 'ratata-debug', REGION_NAME)
        await page.route(`**/game/map/${file}`, (route) =>
            route.fulfill({
                json: {
                    ...map,
                    layers: map.layers.filter(({ name }) => name !== 'Dungeon lights'),
                },
            })
        )
    }
    await page.goto('/e2e/engine/')
    await page.getByRole('button', { name: 'Enable engine audio' }).click()
    const result = await page.evaluate(() => window.engineHarness.dungeonPartition())
    expect(result).toMatchObject({ webgl2: true, lost: false, lostEvents: 0, preserve: false })
    for (const { side, imageUrl, near, far, cap } of result.captures) {
        const path = info.outputPath(`partition-${side}.png`)
        await writeFile(path, Buffer.from(imageUrl.split(',')[1]!, 'base64'))
        await info.attach(side, { path, contentType: 'image/png' })
        expect(Math.min(...near), side).toBeGreaterThan(65)
        expect(Math.max(...far), side).toBeLessThan(15)
        expect(cap, side).toBeGreaterThan(65)
    }
    const top = info.outputPath('partition-top.png')
    await writeFile(top, Buffer.from(result.top.imageUrl.split(',')[1]!, 'base64'))
    await info.attach('upper partition junction', { path: top, contentType: 'image/png' })
    expect(Math.min(...result.top.rail)).toBeGreaterThan(65)
    for (const { side, imageUrl, brickwork, oppositeFloor } of result.facade) {
        const path = info.outputPath(`partition-${side}.png`)
        await writeFile(path, Buffer.from(imageUrl.split(',')[1]!, 'base64'))
        await info.attach(side, { path, contentType: 'image/png' })
        expect(Math.min(...brickwork), side).toBeGreaterThan(45)
        expect(oppositeFloor, side).toBeLessThan(15)
    }
})
