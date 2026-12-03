import { writeFile } from 'node:fs/promises'

import { CENTER_LOCATION_ID, REGION_NAME } from '@my-game-ratata/contracts'
import { expect, test } from '@playwright/test'

import { debugDungeonDefinitions } from '../../../../scripts/generate-debug-dungeons.mjs'
import {
    generateDungeonFloors,
    generateDungeonMap,
} from '../../../../scripts/generate-dungeons.mjs'
import type { TiledMap } from '../../../backend/src/game/navigationGrid'
import type {} from './harness'

test('lights both faces of an interior room partition from its walkable sides', async ({
    page,
}, info) => {
    const [floor] = generateDungeonFloors(debugDungeonDefinitions(CENTER_LOCATION_ID)[0]!)
    for (const [file, x] of [
        ['debug-partition.json', 79],
        ['debug-partition-north.json', 45],
    ] as const) {
        // Carve the floor around and inside a one-tile partition with a southern door.
        const map = generateDungeonMap(floor!, 'wall-partition', REGION_NAME, {
            width: 116,
            height: 72,
            rooms: [{ x, y: 34, width: 30, height: 10, centerX: x + 15, centerY: 39 }],
            corridors: [
                { x, y: 44, width: 8, height: 9 },
                { x: x + 22, y: 44, width: 8, height: 9 },
                { x: x + 9, y: 45, width: 12, height: 7 },
                { x: x + 14, y: 52, width: 2, height: 1 },
                { x, y: 53, width: 30, height: 11 },
            ],
        }) as TiledMap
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

test('keeps straight masonry visible from either walkable side without lighting through it', async ({
    page,
}, info) => {
    const [floor] = generateDungeonFloors(debugDungeonDefinitions(CENTER_LOCATION_ID)[0]!)
    const map = generateDungeonMap({ ...floor!, floorCount: 1 }, 'ratata-debug', REGION_NAME, {
        width: 24,
        height: 22,
        rooms: [{ x: 4, y: 5, width: 10, height: 7, centerX: 9, centerY: 8 }],
        corridors: [
            { x: 8, y: 13, width: 4, height: 4 },
            { x: 11, y: 12, width: 1, height: 2 },
            { x: 15, y: 7, width: 4, height: 5 },
            { x: 13, y: 6, width: 4, height: 1 },
        ],
    })
    await page.route('**/game/map/debug-wall-strips.json', (route) =>
        route.fulfill({
            json: { ...map, layers: map.layers.filter(({ name }) => name !== 'Dungeon lights') },
        })
    )
    await page.goto('/e2e/engine/')
    await page.getByRole('button', { name: 'Enable engine audio' }).click()
    const result = await page.evaluate(() => window.engineHarness.dungeonWallStrips())
    expect(result).toMatchObject({ webgl2: true, lost: false, lostEvents: 0, preserve: false })
    for (const { name, imageUrl } of [...result.horizontal, ...result.vertical]) {
        const path = info.outputPath(`wall-${name}.png`)
        await writeFile(path, Buffer.from(imageUrl.split(',')[1]!, 'base64'))
        await info.attach(name, { path, contentType: 'image/png' })
    }
    for (const { name, cap, masonry, far } of result.horizontal) {
        expect.soft(Math.min(...cap), `${name} cap: ${cap}`).toBeGreaterThan(75)
        expect.soft(Math.min(...masonry), `${name} masonry: ${masonry}`).toBeGreaterThan(45)
        expect.soft(Math.max(...far), `${name} far side`).toBeLessThan(15)
    }
    for (const { name, edge, far } of result.vertical) {
        expect.soft(Math.min(...edge), `${name} rail: ${edge}`).toBeGreaterThan(65)
        expect.soft(far, `${name} far floor`).toBeLessThan(15)
    }
})
