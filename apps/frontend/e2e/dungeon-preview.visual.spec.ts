import { expect, type Page, test } from '@playwright/test'

test('regenerates the dungeon overview when the seed and floor Controls change', async ({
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
    await toggleMarkers.click()
    await expect(legend).toBeVisible()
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
})

test('fits the legend and markers on a narrow small-dungeon preview', async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/iframe.html?id=game-dungeons--default&args=size:small')
    const ready = page.locator('canvas[data-gallery-ready=true]')
    const legend = page.getByRole('list', { name: 'Обозначения на карте' })
    await expect(ready).toBeVisible()
    await expect(legend.getByRole('listitem')).toHaveCount(4)
    const canvasBounds = (await ready.boundingBox())!
    expect(canvasBounds.width / canvasBounds.height).toBeCloseTo(1024 / 640)
    expect(await hasMarkerColor(page, await ready.screenshot(), [83, 181, 255])).toBe(true)
    const screenshot = await page.locator('.dungeon-preview').screenshot()
    await info.attach('small dungeon overview', { body: screenshot, contentType: 'image/png' })
})

test('inspects light separately and moves the preview observer', async ({ page }, info) => {
    await page.goto('/?path=/story/game-dungeons--lighting&args=wallLights:!false')
    const preview = page.frameLocator('#storybook-preview-iframe')
    const ready = preview.locator('canvas[data-gallery-ready=true]')
    await expect(ready).toHaveAttribute('data-dungeon-floor', '1')
    await expect(preview.getByRole('list', { name: 'Обозначения на карте' })).toHaveCount(0)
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
