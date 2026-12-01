import { expect, type Page, test } from '@playwright/test'

test('regenerates the dungeon overview when the seed and floor Controls change', async ({
    page,
}, info) => {
    await page.goto('/?path=/story/game-dungeons--default')
    const preview = page.frameLocator('#storybook-preview-iframe')
    const canvas = preview.locator('canvas[data-gallery-ready=true]')
    await expect(canvas).toHaveAttribute('data-seed', 'ratata-debug')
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
})

test('inspects light separately and moves the preview observer', async ({ page }, info) => {
    await page.goto('/?path=/story/game-dungeons--lighting&args=wallLights:!false')
    const preview = page.frameLocator('#storybook-preview-iframe')
    const ready = preview.locator('canvas[data-gallery-ready=true]')
    await expect(ready).toHaveAttribute('data-dungeon-floor', '1')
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
