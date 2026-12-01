import { writeFile } from 'node:fs/promises'

import { CENTER_LOCATION_ID, DEBUG_COMBAT_CAVE_ID, REGION_NAME } from '@my-game-ratata/contracts'
import { expect, test } from '@playwright/test'

import {
    debugDungeonDefinitions,
    generateDebugDungeonMap,
} from '../../../../scripts/generate-debug-dungeons.mjs'
import { generateDungeonFloors } from '../../../../scripts/generate-dungeons.mjs'
import { readDungeonSecrets } from '../../../backend/src/game/dungeonSecretData'
import type { TiledMap } from '../../../backend/src/game/navigationGrid'
import type {} from './harness'

const webgl2 = { webgl2: true, lost: false, lostEvents: 0, preserve: false }

test.beforeEach(async ({ page }) => {
    await page.goto('/e2e/engine/')
    await page.getByRole('button', { name: 'Enable engine audio' }).click()
})

test('shades the surface exit like the surrounding masonry', async ({ page }, info) => {
    const cave = debugDungeonDefinitions(CENTER_LOCATION_ID).find(
        ({ id }) => id === DEBUG_COMBAT_CAVE_ID
    )!
    const [floor] = generateDungeonFloors(cave)
    const map = generateDebugDungeonMap(floor!, 'ratata-debug', REGION_NAME)
    await page.route('**/game/map/debug-combat-exit.json', (route) => route.fulfill({ json: map }))
    const result = await page.evaluate(() => window.engineHarness.dungeonExit())
    const { dark, lit } = result
    for (const [name, view] of Object.entries({ dark, lit })) {
        const frame = info.outputPath(`surface-exit-${name}.png`)
        await writeFile(frame, Buffer.from(view.imageUrl.split(',')[1]!, 'base64'))
        await info.attach(name, { path: frame, contentType: 'image/png' })
    }
    expect(result).toMatchObject(webgl2)
    expect(Math.max(dark.arch, dark.tread, dark.wall)).toBeLessThan(15)
    expect(Math.min(lit.arch, lit.tread, lit.wall)).toBeGreaterThan(75)
})

test('joins the masonry to both side walls at the wide descent', async ({ page }, info) => {
    const [floor] = generateDungeonFloors(debugDungeonDefinitions(CENTER_LOCATION_ID)[1]!)
    const map = generateDebugDungeonMap(floor!, 'ratata-debug', REGION_NAME)
    await page.route('**/game/map/debug-stair-masonry.json', (route) =>
        route.fulfill({ json: map })
    )
    const result = await page.evaluate(() => window.engineHarness.dungeonStairMasonry())
    const frame = info.outputPath('wide-descent-masonry.png')
    await writeFile(frame, Buffer.from(result.imageUrl.split(',')[1]!, 'base64'))
    await info.attach('wide descent masonry', { path: frame, contentType: 'image/png' })
    expect(result).toMatchObject(webgl2)
    expect(Math.min(...result.leftJoin)).toBeGreaterThan(70)
    expect(Math.min(...result.rightJoin)).toBeGreaterThan(70)
    expect(Math.min(...result.brickwork)).toBeGreaterThan(45)
    expect(Math.min(...result.rails)).toBeGreaterThan(70)
    expect(Math.max(...result.voidBesideRails)).toBeLessThan(15)
})

test('lights a revealed secret corridor from the correct sides of the walls', async ({
    page,
}, info) => {
    const secondFloor = generateDungeonFloors(debugDungeonDefinitions(CENTER_LOCATION_ID)[1]!)[1]!
    const map = generateDebugDungeonMap(secondFloor, 'ratata-debug', REGION_NAME) as TiledMap
    const reveals = readDungeonSecrets(map, secondFloor.id).map(({ id, cells }) => ({ id, cells }))
    await page.route('**/game/map/debug-landing-lighting.json', (route) =>
        route.fulfill({
            json: { ...map, layers: map.layers.filter(({ name }) => name !== 'Dungeon secrets') },
        })
    )
    const result = await page.evaluate(
        (reveals) => window.engineHarness.secretMouth(reveals),
        reveals
    )
    const { north, south, chamber } = result
    for (const [side, view] of Object.entries({ north, south, chamber })) {
        const frame = info.outputPath(`secret-from-${side}.png`)
        await writeFile(frame, Buffer.from(view.imageUrl.split(',')[1]!, 'base64'))
        await info.attach(`secret-from-${side}`, { path: frame, contentType: 'image/png' })
    }
    expect(result).toMatchObject(webgl2)
    expect(Math.max(...north.shoulders)).toBeLessThan(15)
    expect(Math.max(...north.flame)).toBeLessThan(15)
    expect(Math.min(...north.rims)).toBeGreaterThan(70)
    expect(north.corridor).toBeGreaterThan(35)
    expect(Math.min(...south.shoulders)).toBeGreaterThan(35)
    expect(south.flame[0]).toBeGreaterThan(210)
    expect(Math.min(...chamber.joined)).toBeGreaterThan(70)
})

test('animates dungeon springs and spikes, and extinguishes a removed wall torch', async ({
    page,
}, info) => {
    const firstFloor = generateDungeonFloors(debugDungeonDefinitions(CENTER_LOCATION_ID)[0]!)[0]!
    const map = generateDebugDungeonMap(firstFloor, 'ratata-debug', REGION_NAME) as TiledMap
    const index = 18 * map.width + 10
    const spikes = {
        id: `${firstFloor.id}:spikes`,
        cells: [
            {
                index,
                floorGid: 2433,
                wallGid: 0,
                solid: false,
                surfaceGid: map.layers.find(({ name }) => name === 'Footstep surfaces')!.data![
                    index
                ]!,
            },
        ],
    }
    await page.route('**/game/map/debug-fixtures.json', (route) =>
        route.fulfill({
            json: { ...map, layers: map.layers.filter(({ name }) => name !== 'Dungeon secrets') },
        })
    )
    const result = await page.evaluate(
        (spikes) => window.engineHarness.dungeonFixtures(spikes),
        spikes
    )
    const { torch, spring, springLast, dark, holder, strike } = result
    for (const [name, view] of Object.entries({ torch, spring, springLast, holder, strike })) {
        const frame = info.outputPath(`dungeon-${name}.png`)
        await writeFile(frame, Buffer.from(view.imageUrl.split(',')[1]!, 'base64'))
        await info.attach(name, { path: frame, contentType: 'image/png' })
    }
    expect(result).toMatchObject(webgl2)
    expect(torch.flame[0]).toBeGreaterThan(210)
    expect(torch.halo[0]).toBeGreaterThan(45)
    expect(Math.max(...dark.halo, ...dark.flame)).toBeLessThan(15)
    expect(holder.holder[0]).toBeGreaterThan(70)
    expect(holder.flame[0]).toBeLessThan(torch.flame[0]! - 100)
    expect(new Set([torch, spring, springLast].map(({ flow }) => flow.join(','))).size).toBe(3)
    expect(spring.masonry).toEqual(torch.masonry)
    expect(springLast.masonry).toEqual(torch.masonry)
    expect(strike.raised).not.toEqual(strike.dormant)
    expect(strike.retracted).toEqual(strike.dormant)
    expect(strike.replay).toEqual(strike.dormant)
})
