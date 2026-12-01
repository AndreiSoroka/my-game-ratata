import { writeFile } from 'node:fs/promises'

import { CENTER_LOCATION_ID, REGION_NAME } from '@my-game-ratata/contracts'
import { expect, test, type TestInfo } from '@playwright/test'

import {
    debugDungeonDefinitions,
    generateDebugDungeonMap,
} from '../../../../scripts/generate-debug-dungeons.mjs'
import {
    generateDungeonFloors,
    generateDungeonMap,
} from '../../../../scripts/generate-dungeons.mjs'
import { readDungeonSecrets } from '../../../backend/src/game/dungeonSecretData'
import type { TiledMap } from '../../../backend/src/game/navigationGrid'
import type {} from './harness'

const webgl2 = { webgl2: true, lost: false, lostEvents: 0, preserve: false }
const [first, second] = generateDungeonFloors(debugDungeonDefinitions(CENTER_LOCATION_ID)[1]!)
const seed = 'ratata-debug'
const publicMap = (map: TiledMap) => ({
    ...map,
    layers: map.layers.filter(
        ({ name }) => name !== 'Dungeon secrets' && name !== 'Dungeon lights'
    ),
})

test.beforeEach(async ({ page }) => {
    await page.goto('/e2e/engine/')
    await page.getByRole('button', { name: 'Enable engine audio' }).click()
})

test('joins the native corners and corridor shoulders before and after the shadow mask', async ({
    page,
}, info) => {
    const rectangle = generateDebugDungeonMap(first!, seed, REGION_NAME)
    const passage = generateDungeonMap({ ...first!, floorCount: 1 }, seed, REGION_NAME, {
        width: 23,
        height: 22,
        rooms: [
            { x: 5, y: 11, width: 14, height: 7, centerX: 12, centerY: 14 },
            { x: 7, y: 3, width: 10, height: 4, centerX: 12, centerY: 5 },
        ],
        corridors: [{ x: 11, y: 7, width: 2, height: 4 }],
    })
    for (const [asset, map] of [
        ['native-masonry-rectangle', rectangle],
        ['native-masonry-passage', passage],
    ] as const) {
        await page.route(`**/game/map/${asset}.json`, (route) =>
            route.fulfill({ json: publicMap(map) })
        )
    }

    const result = await page.evaluate(() => window.engineHarness.nativeMasonry())
    expect(result).toMatchObject(webgl2)
    for (const [area, { bare, lit }] of Object.entries({
        corner: result.cornerShots,
        shoulder: result.shoulderShots,
    })) {
        for (const [pass, frames] of Object.entries({ bare, lit })) {
            for (const { name, imageUrl } of frames) {
                await saveFrame(info, `${area}-${name}-${pass}`, imageUrl)
            }
        }
        for (const [index, raw] of bare.entries()) {
            const light = lit[index]!
            const label = `${area} ${raw.name}`
            expect.soft(visibleRows(raw.rail, 45), `${label} raw rail`).toBeGreaterThan(10)
            expect.soft(visibleRows(light.rail, 45), `${label} lit rail`).toBeGreaterThan(8)
            expect.soft(Math.max(...raw.cap), `${label} raw cap`).toBeGreaterThan(130)
            expect.soft(Math.max(...light.cap), `${label} lit cap`).toBeGreaterThan(70)
            expect.soft(visibleRows(raw.bricks, 45), `${label} raw brickwork`).toBeGreaterThan(9)
            expect.soft(visibleRows(light.bricks, 40), `${label} lit brickwork`).toBeGreaterThan(7)
            expect.soft(light.void, `${label} beyond wall`).toBeLessThan(15)
        }
    }
    await saveFrame(info, 'hero-in-upper-corner', result.hero.imageUrl)
    expect(visibleRows(result.hero.cornerRail, 40)).toBeGreaterThan(5)
    expect(Math.min(...result.hero.shirt)).toBeGreaterThan(10)
})

test('reveals both isolated blocks as full columns and restores them on map reload', async ({
    page,
}, info) => {
    const map = generateDebugDungeonMap(second!, seed, REGION_NAME) as TiledMap
    const reveals = readDungeonSecrets(map, second!.id).map(({ id, cells }) => ({ id, cells }))
    await page.route('**/game/map/native-masonry-secret.json', (route) =>
        route.fulfill({ json: publicMap(map) })
    )
    const result = await page.evaluate(
        (patches) => window.engineHarness.nativeMasonryColumns(patches),
        reveals
    )
    expect(result).toMatchObject(webgl2)
    await saveFrame(info, 'secret-columns-after-reveal', result.first.imageUrl)
    await saveFrame(info, 'secret-columns-after-reload', result.reloaded.imageUrl)
    expect(result.initiallyHidden).toBe(true)
    expect(result.solid).toEqual([true, true])
    expect(result.footprints).toEqual([
        { x: 242, y: 100, width: 12, height: 4 },
        { x: 306, y: 100, width: 12, height: 4 },
    ])
    for (const [red, , , alpha] of result.floor) {
        expect(alpha).toBe(255)
        expect(red).toBeGreaterThan(25)
    }
    for (const [index, head] of result.first.heads.entries()) {
        expect(Math.max(...head)).toBeGreaterThan(70)
        expect(Math.max(...result.first.shafts[index]!)).toBeGreaterThan(40)
    }
    expect(result.reloaded.pillars).toEqual(result.first.pillars)
})

function visibleRows(rows: number[], threshold: number): number {
    return rows.filter((red) => red > threshold).length
}

async function saveFrame(info: TestInfo, name: string, imageUrl: string): Promise<void> {
    const path = info.outputPath(`${name}.png`)
    await writeFile(path, Buffer.from(imageUrl.split(',')[1]!, 'base64'))
    await info.attach(name, { path, contentType: 'image/png' })
}
