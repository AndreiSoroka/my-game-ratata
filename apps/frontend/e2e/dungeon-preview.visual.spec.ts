import {
    CENTER_LOCATION_ID,
    DEBUG_PROCEDURAL_CAVE_ID,
    type DungeonRevealCell,
    REGION_NAME,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import type { DungeonFloorPointReport } from '../../../scripts/generate-dungeon-features.mjs'
import { buildDungeonFloorMaps } from '../../backend/src/game/dungeonCollapseData'
import { readDungeonSecrets } from '../../backend/src/game/dungeonSecretData'
import { NavigationService } from '../../backend/src/game/navigation'
import { buildGrid, type TiledMap } from '../../backend/src/game/navigationGrid'
import { createWorldChests } from '../../backend/src/game/worldChestPlacement'

const markerColors = {
    skeleton: [83, 181, 255],
    fat_zombie: [204, 148, 255],
    spikes: [255, 195, 76],
    collapse: [255, 98, 103],
    chest: [118, 229, 161],
} as const
type MarkerKind = keyof typeof markerColors
type MarkerPoint = { x: number; y: number; type: MarkerKind }

test('regenerates the dungeon overview when the seed, size and floor Controls change', async ({
    page,
}, info) => {
    await page.goto('/?path=/story/game-dungeons--default')
    const preview = page.frameLocator('#storybook-preview-iframe')
    const canvas = preview.locator('canvas[data-gallery-ready=true]')
    await expect(canvas).toHaveAttribute('data-seed', 'dungeon-9')
    await expect(preview.getByRole('status')).toContainText('Этаж 1 из 5')

    await page.getByRole('tab', { name: /^Controls/ }).click()
    await page.locator('#control-seed').fill('masonry-preview-42')
    await expect(canvas).toHaveAttribute('data-seed', 'masonry-preview-42')
    await page.locator('#control-floor').fill('2')
    await expect(canvas).toHaveAttribute('data-dungeon-floor', '2')
    await expect(preview.getByRole('status')).toContainText('Этаж 2 из 5')
    await info.attach('generated floor overview', {
        body: await canvas.screenshot(),
        contentType: 'image/png',
    })
    const legend = preview.getByRole('list', { name: 'Обозначения на карте' })
    const toggleMarkers = page.locator('label[for="control-showEncounters"]')
    await toggleMarkers.click()
    await expect(legend).toHaveCount(0)
    await expect(preview.getByRole('region', { name: 'Бюджет этажа' })).toBeVisible()
    await toggleMarkers.click()
    await expect(legend).toBeVisible()
    await page.locator('#control-size').selectOption('medium')
    await expect(preview.getByRole('status')).toContainText('Базовый размер: Средний')
})

test('clamps a small base dungeon to two floors', async ({ page }) => {
    const story = '/iframe.html?id=game-dungeons--default&args=depth:1;floor:5'
    const ready = page.locator('canvas[data-gallery-ready=true]')
    await page.goto(`${story};size:small`)
    await expect(ready).toHaveAttribute('data-dungeon-floor', '2')
    await expect(page.getByRole('status')).toContainText('Этаж 2 из 2 · Базовый размер: Малый')
    await page.goto(`${story};size:medium`)
    await expect(ready).toHaveAttribute('data-dungeon-floor', '1')
    await expect(page.getByRole('status')).toContainText('Этаж 1 из 1 · Базовый размер: Средний')
})

test('joins the side rail to the brick shoulder beside the wide stairs', async ({ page }, info) => {
    await page.goto('/iframe.html?id=game-dungeons--default&args=seed:1;size:small;depth:4;floor:5')
    const ready = page.locator('canvas[data-gallery-ready=true]')
    await expect(ready).toHaveAttribute('data-dungeon-floor', '4')
    await expect(page.getByRole('status')).toContainText('Этаж 4 из 4')

    // At overview zoom this point is the lower-east masonry shoulder at tile (28, 49).
    await ready.click({ position: { x: 673, y: 446 } })
    await expect(ready).toHaveAttribute('data-dungeon-focus', '28,49')
    const zoom = page.getByRole('button', { name: 'Приблизить' })
    await zoom.click()
    await zoom.click()
    await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    )

    const screenshot = await ready.screenshot()
    const { cap, shoulder } = await stairShoulderColors(page, screenshot)
    expect(cap.maximum).toBeGreaterThan(150)
    expect(shoulder.maximum).toBeGreaterThan(70)
    expect(shoulder.maximum).toBeLessThan(140)
    expect(shoulder.minimum).toBeLessThan(60)
    await info.attach('wide staircase and brick shoulder', {
        body: screenshot,
        contentType: 'image/png',
    })
})

test('marks generated encounters and hazards across the three floor types', async ({
    page,
}, info) => {
    const overview = '/iframe.html?id=game-dungeons--default'
    await page.goto(overview)
    const ready = page.locator('canvas[data-gallery-ready=true]')
    const legend = page.getByRole('list', { name: 'Обозначения на карте' })
    await expect(page.getByRole('status')).toContainText('Тип: Скелеты')
    await expect(legend).toContainText(/Скелеты [1-9]\d*/)
    const skeletons = await ready.screenshot()
    expect(await hasMarkerColor(page, skeletons, [83, 181, 255])).toBe(true)
    await info.attach('skeleton floor', { body: skeletons, contentType: 'image/png' })

    await page.goto(`${overview}&args=floor:2`)
    await expect(ready).toHaveAttribute('data-dungeon-floor', '2')
    await expect(page.getByRole('status')).toContainText('Тип: Ловушки')
    await expect(legend).toContainText(/Шипы [1-9]\d*/)
    await expect(legend).toContainText(/Обвалы [1-9]\d*/)
    const traps = await ready.screenshot()
    expect(await hasMarkerColor(page, traps, [255, 195, 76])).toBe(true)
    expect(await hasMarkerColor(page, traps, [255, 98, 103])).toBe(true)
    await info.attach('trap floor', { body: traps, contentType: 'image/png' })

    await page.goto(`${overview}&args=floor:3`)
    await expect(ready).toHaveAttribute('data-dungeon-floor', '3')
    await expect(page.getByRole('status')).toContainText('Тип: Смешанный')
    await expect(legend).toContainText(/Скелеты [1-9]\d*/)
    await expect(legend).toContainText(/Шипы [1-9]\d*/)
    const mixed = await ready.screenshot()
    expect(await hasMarkerColor(page, mixed, [83, 181, 255])).toBe(true)
    await info.attach('mixed floor', { body: mixed, contentType: 'image/png' })

    await page.goto(`${overview}&args=floor:3;showEncounters:!false`)
    await expect(ready).toHaveAttribute('data-dungeon-floor', '3')
    await expect(legend).toHaveCount(0)
    const hidden = await ready.screenshot()
    expect(await hasMarkerColor(page, hidden, [83, 181, 255])).toBe(false)
    expect(await hasMarkerColor(page, hidden, [118, 229, 161])).toBe(false)
})

test('shows mixed floor sizes with backend budgets and encounter locations', async ({
    page,
}, info) => {
    const seed = 'dungeon-3'
    const { floors, collapseDefinitions, spikeDefinitions, dungeonEncounters } = buildPreviewFloors(
        seed,
        'large',
        5,
        false
    )
    const sizeLabels = ['Средний', 'Большой', 'Большой', 'Большой', 'Малый']
    const observedKinds = new Set<MarkerKind>()
    expect(
        floors[1]!.map.layers.find(({ name }) => name === 'Dungeon rooms')?.objects
    ).toHaveLength(2)
    for (const [index, { id, map }] of floors.entries()) {
        const floor = index + 1

        await test.step(`Check generated placements and accounting on floor ${floor}`, async () => {
            await page.goto(
                `/iframe.html?id=game-dungeons--default&args=seed:${seed};floor:${floor};maximumRooms:!false;doorsOpen:!true`
            )
            const ready = page.locator('canvas[data-gallery-ready=true]')
            await expect(ready).toHaveAttribute('data-dungeon-floor', String(floor))
            const status = page.getByRole('status')
            await expect(status).toContainText(
                `Базовый размер: Большой · Размер этажа: ${sizeLabels[index]}`
            )
            const roomCount = map.layers.find(({ name }) => name === 'Dungeon rooms')?.objects
                ?.length
            await expect(status).toContainText(`Комнат: ${roomCount}`)
            const report = dungeonEncounters.pointReport(id)!
            const budget = page.getByRole('region', { name: 'Бюджет этажа' })
            await expect(budget.locator('dd')).toHaveText(budgetEntries(report))
            expect(report.trapYieldPercent).toBe(100 + index * 15)
            expect(report.spentMobPoints + report.unusedMobPoints).toBe(report.mobPoints)
            expect(report.spentTrapPoints + report.unusedTrapPoints).toBe(report.trapPoints)
            expect(report.bonusPoints).toBe(report.unusedMobPoints + report.unusedTrapPoints)
            const floorSpikes = spikeDefinitions(id)
            const floorCollapses = collapseDefinitions(id)
            expect(floorSpikes.length + floorCollapses.length).toBe(report.placedTraps)
            const chests = runtimeChestMarkers(id, map, dungeonEncounters.hazardCells(id))
            expect(chests.length).toBeGreaterThan(0)
            const distances = chests.flatMap(({ x, y }, index) =>
                chests
                    .slice(index + 1)
                    .map((other) =>
                        Math.max(
                            Math.abs(x - other.x) / map.tilewidth,
                            Math.abs(y - other.y) / map.tileheight
                        )
                    )
            )
            expect(Math.min(...distances), 'Minimum chest spacing in tiles').toBeGreaterThan(3)
            await expect(page.getByRole('listitem').filter({ hasText: 'Сундуки' })).toHaveText(
                `Сундуки ${chests.length}`
            )
            const markers: MarkerPoint[] = [
                ...(
                    map.layers.find(({ name }) => name === 'Dungeon spawns')?.objects ?? []
                ).flatMap(({ type, x, y }) =>
                    type === 'skeleton' || type === 'fat_zombie' ? [{ type, x, y }] : []
                ),
                ...floorSpikes.map(({ position }) => ({ ...position, type: 'spikes' as const })),
                ...floorCollapses.map(({ position }) => ({
                    ...position,
                    type: 'collapse' as const,
                })),
                ...chests,
            ]
            for (const { type } of markers) observedKinds.add(type)
            const probes = overviewMarkerProbes(map, markers)
            expect(await missingMarkerPixels(page, await ready.screenshot(), probes)).toEqual([])
        })
    }
    expect(observedKinds).toEqual(new Set(Object.keys(markerColors)))
    await info.attach('small floor in a large dungeon', {
        body: await page.locator('.dungeon-preview').screenshot(),
        contentType: 'image/png',
    })
})

test('marks corridor spikes and collapses at their server positions', async ({ page }, info) => {
    const seed = 'dungeon-9'
    const floor = 3
    const { floors, spikeDefinitions, collapseDefinitions } = buildPreviewFloors(seed)
    const { id, map } = floors[floor - 1]!
    const rooms = map.layers.find(({ name }) => name === 'Dungeon rooms')!.objects!
    const corridorTraps: MarkerPoint[] = [
        ...spikeDefinitions(id).map(({ position }) => ({ ...position, type: 'spikes' as const })),
        ...collapseDefinitions(id).map(({ position }) => ({
            ...position,
            type: 'collapse' as const,
        })),
    ].filter(
        ({ x, y }) =>
            !rooms.some(
                (room) =>
                    x >= room.x &&
                    x < room.x + room.width &&
                    y >= room.y &&
                    y < room.y + room.height
            )
    )
    expect(new Set(corridorTraps.map(({ type }) => type))).toEqual(new Set(['spikes', 'collapse']))
    const probes = overviewMarkerProbes(map, corridorTraps)
    const overview = `/iframe.html?id=game-dungeons--default&args=seed:${seed};floor:${floor};doorsOpen:!true`
    const ready = page.locator('canvas[data-gallery-ready=true]')
    await page.goto(overview)
    await expect(ready).toHaveAttribute('data-dungeon-floor', String(floor))
    const screenshot = await ready.screenshot()
    expect(await missingMarkerPixels(page, screenshot, probes)).toEqual([])
    await info.attach('corridor traps', { body: screenshot, contentType: 'image/png' })

    await page.goto(`${overview};showEncounters:!false`)
    await expect(ready).toHaveAttribute('data-dungeon-floor', String(floor))
    const hidden = await ready.screenshot()
    expect(await missingMarkerPixels(page, hidden, probes)).toEqual(
        probes.map(({ label }) => label)
    )
})

test('marks a secret chest only after revealing its room', async ({ page }) => {
    const seed = 'dungeon-9'
    const { floors, dungeonEncounters } = buildPreviewFloors(seed)
    const floor = floors.find(({ id, map }) => readDungeonSecrets(map, id).length > 0)!
    const { id, map, definition } = floor
    const secrets = readDungeonSecrets(map, id)
    const chest = { ...secrets.at(-1)!.reward!.chest, type: 'chest' as const }
    const regular = runtimeChestMarkers(id, map, dungeonEncounters.hazardCells(id))
    const story = `/iframe.html?id=game-dungeons--default&args=seed:${seed};floor:${definition.floor};doorsOpen:!true`
    const ready = page.locator('canvas[data-gallery-ready=true]')
    const legend = page.getByRole('listitem').filter({ hasText: 'Сундуки' })

    await page.goto(story)
    await expect(ready).toBeVisible()
    await expect(legend).toHaveText(`Сундуки ${regular.length}`)

    await page.goto(`${story};revealSecrets:!true`)
    await expect(ready).toBeVisible()
    await expect(legend).toHaveText(`Сундуки ${regular.length + 1}`)
    const probes = overviewMarkerProbes(
        map,
        [...regular, chest],
        secrets.flatMap(({ cells }) => cells)
    )
    expect(await missingMarkerPixels(page, await ready.screenshot(), probes)).toEqual([])
})

test('shows unspent trap points and the bonus on a narrow small-dungeon preview', async ({
    page,
}, info) => {
    const { floors, dungeonEncounters } = buildPreviewFloors('dungeon-9', 'small')
    const report = dungeonEncounters.pointReport(floors[1]!.id)!
    expect(report.unusedTrapPoints).toBeGreaterThan(0)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/iframe.html?id=game-dungeons--default&args=size:small;floor:2')
    const ready = page.locator('canvas[data-gallery-ready=true]')
    const legend = page.getByRole('list', { name: 'Обозначения на карте' })
    await expect(ready).toBeVisible()
    await expect(legend.getByRole('listitem')).toHaveCount(5)
    const budget = page.getByRole('region', { name: 'Бюджет этажа' })
    await expect(budget.locator('dd')).toHaveText(budgetEntries(report))
    const canvasBounds = (await ready.boundingBox())!
    expect(canvasBounds.width / canvasBounds.height).toBeCloseTo(1024 / 640)
    const canvas = await ready.screenshot()
    expect(await hasMarkerColor(page, canvas, [83, 181, 255])).toBe(true)
    expect(await hasMarkerColor(page, canvas, [118, 229, 161])).toBe(true)
    const screenshot = await page.locator('.dungeon-preview').screenshot()
    await info.attach('small dungeon overview', { body: screenshot, contentType: 'image/png' })
})

test('inspects light separately and moves the preview observer', async ({ page }, info) => {
    await page.goto('/?path=/story/game-dungeons--lighting&args=wallLights:!false')
    const preview = page.frameLocator('#storybook-preview-iframe')
    const ready = preview.locator('canvas[data-gallery-ready=true]')
    await expect(ready).toHaveAttribute('data-dungeon-floor', '1')
    await expect(preview.getByRole('list', { name: 'Обозначения на карте' })).toHaveCount(0)
    await expect(preview.getByRole('region', { name: 'Бюджет этажа' })).toHaveCount(0)
    await page.getByRole('tab', { name: /^Controls/ }).click()
    const lantern = await ready.screenshot()
    await page.locator('#control-portableLight').selectOption('none')
    await expect(ready).toHaveAttribute('data-dungeon-light', 'none')
    const reflectedLight = await ready.screenshot()
    const withLantern = await lightLevel(page, lantern)
    expect(withLantern).toBeGreaterThan((await lightLevel(page, reflectedLight)) + 15)
    await info.attach('lighting with lantern', { body: lantern, contentType: 'image/png' })
    await info.attach('lighting without lantern', {
        body: reflectedLight,
        contentType: 'image/png',
    })

    const focus = await ready.getAttribute('data-dungeon-focus')
    await ready.press('ArrowDown')
    await expect(ready).not.toHaveAttribute('data-dungeon-focus', focus!)
})

for (const story of ['default', 'lighting']) {
    test(`switches between open and authored doors in the ${story} dungeon preview`, async ({
        page,
    }) => {
        await page.goto(`/?path=/story/game-dungeons--${story}`)
        const preview = page.frameLocator('#storybook-preview-iframe')
        const ready = preview.locator('canvas[data-gallery-ready=true]')
        await expect(ready).toHaveAttribute('data-dungeon-doors', 'authored')
        await page.getByRole('tab', { name: /^Controls/ }).click()
        const toggle = page.locator('label[for="control-doorsOpen"]')
        await toggle.click()
        await expect(ready).toHaveAttribute('data-dungeon-doors', 'open')
        await toggle.click()
        await expect(ready).toHaveAttribute('data-dungeon-doors', 'authored')
    })
}

function buildPreviewFloors(
    seed: string,
    size: 'small' | 'large' = 'large',
    floorCount = 5,
    maximumRooms = true
) {
    return buildDungeonFloorMaps(
        [
            {
                id: DEBUG_PROCEDURAL_CAVE_ID,
                name: 'Сгенерированное подземелье',
                size,
                surfaceLocationId: CENTER_LOCATION_ID,
                dangerLevel: 0,
                towerVariant: 0,
                floorCount,
                ...(maximumRooms ? { useMaximumRooms: true } : {}),
            },
        ],
        seed,
        REGION_NAME,
        false
    )
}

function runtimeChestMarkers(id: string, map: TiledMap, hazardCells?: ReadonlySet<number>) {
    const grid = buildGrid(id, map)
    if (hazardCells !== undefined) grid.dungeonHazardCells = hazardCells
    const navigation = new NavigationService(grid)
    return [...createWorldChests(navigation, id, () => 0, true).values()].map(({ position }) => ({
        ...position,
        type: 'chest' as const,
    }))
}

function budgetEntries(report: DungeonFloorPointReport): string[] {
    return [
        `${report.spentMobPoints} из ${report.mobPoints} оч., остаток ${report.unusedMobPoints}`,
        `${report.spentTrapPoints} из ${report.trapPoints} оч., остаток ${report.unusedTrapPoints}`,
        `${report.placedTraps} из ${report.targetTraps}`,
        `${report.trapYieldPercent}%`,
        `${report.bonusPoints} оч.`,
    ]
}

function overviewMarkerProbes(
    map: TiledMap,
    markers: readonly MarkerPoint[],
    reveals: readonly DungeonRevealCell[] = []
) {
    const { width, tilewidth, tileheight } = map
    const collision = map.layers.find(({ name }) => name === 'Collision')!.data!
    const revealedCollision = new Map(reveals.map(({ index, solid }) => [index, solid]))
    const free = collision.flatMap((gid, index) =>
        (revealedCollision.get(index) ?? gid !== 0) ? [] : [index]
    )
    const columns = free.map((index) => index % width)
    const rows = free.map((index) => Math.floor(index / width))
    const left = Math.min(...columns)
    const right = Math.max(...columns) + 1
    const top = Math.min(...rows)
    const bottom = Math.max(...rows) + 1
    const centerX = ((left + right) * tilewidth) / 2
    const centerY = ((top + bottom) * tileheight) / 2
    const zoom = Math.min(
        1024 / ((right - left + 6) * tilewidth),
        640 / ((bottom - top + 6) * tileheight),
        3
    )
    return markers.map(({ x, y, type }) => ({
        x: Math.round(512 + (x - centerX) * zoom),
        y: Math.round(320 + (y - centerY) * zoom),
        label: `${type} (${x}, ${y})`,
        color: markerColors[type],
    }))
}

async function missingMarkerPixels(
    page: Page,
    screenshot: Buffer,
    probes: ReturnType<typeof overviewMarkerProbes>
): Promise<string[]> {
    return page.evaluate(
        async ({ source, probes }) => {
            const image = new Image()
            image.src = source
            await image.decode()
            const canvas = document.createElement('canvas')
            canvas.width = image.width
            canvas.height = image.height
            const context = canvas.getContext('2d')!
            context.drawImage(image, 0, 0)
            return probes.flatMap(({ x, y, label, color: [red, green, blue] }) => {
                const { data } = context.getImageData(x - 2, y - 2, 5, 5)
                for (let index = 0; index < data.length; index += 4) {
                    if (
                        data[index] === red &&
                        data[index + 1] === green &&
                        data[index + 2] === blue
                    ) {
                        return []
                    }
                }
                return [label]
            })
        },
        { source: `data:image/png;base64,${screenshot.toString('base64')}`, probes }
    )
}

async function hasMarkerColor(
    page: Page,
    screenshot: Buffer,
    rgb: [number, number, number]
): Promise<boolean> {
    return page.evaluate(
        async ({ source, rgb: [red, green, blue] }) => {
            const image = new Image()
            image.src = source
            await image.decode()
            const canvas = document.createElement('canvas')
            canvas.width = image.width
            canvas.height = image.height
            const context = canvas.getContext('2d')!
            context.drawImage(image, 0, 0)
            const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
            for (let index = 0; index < data.length; index += 4) {
                if (data[index] === red && data[index + 1] === green && data[index + 2] === blue) {
                    return true
                }
            }
            return false
        },
        { source: `data:image/png;base64,${screenshot.toString('base64')}`, rgb }
    )
}

async function stairShoulderColors(page: Page, screenshot: Buffer) {
    return page.evaluate(
        async (source) => {
            const image = new Image()
            image.src = source
            await image.decode()
            const sample = document.createElement('canvas')
            sample.width = image.width
            sample.height = image.height
            const context = sample.getContext('2d')!
            context.drawImage(image, 0, 0)
            const reds = (y: number, height: number) => {
                const { data } = context.getImageData(530, y, 14, height)
                const values = data.filter((_, index) => index % 4 === 0)
                return { minimum: Math.min(...values), maximum: Math.max(...values) }
            }
            return { cap: reds(270, 14), shoulder: reds(301, 55) }
        },
        `data:image/png;base64,${screenshot.toString('base64')}`
    )
}

async function lightLevel(page: Page, screenshot: Buffer): Promise<number> {
    return page.evaluate(
        async (source) => {
            const image = new Image()
            image.src = source
            await image.decode()
            const sample = document.createElement('canvas')
            sample.width = sample.height = 1
            const context = sample.getContext('2d')!
            // Average a patch of room floor near the center, beside the hero.
            context.drawImage(image, image.width * 0.53, image.height * 0.5, 48, 48, 0, 0, 1, 1)
            return context.getImageData(0, 0, 1, 1).data[0]!
        },
        `data:image/png;base64,${screenshot.toString('base64')}`
    )
}
