import { expect, test } from '@playwright/test'

for (const width of [1280, 390, 320]) {
    for (const { state, equipped } of [
        { state: 'user-inventory', equipped: 0 },
        { state: 'equipment', equipped: 1 },
    ]) {
        test(`production inventory ${state} at ${width}px`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 })
            await page.goto(
                `/iframe.html?id=pages-gameplay-inventoryoverlay--${state}&viewMode=story`
            )
            const dialog = page.getByRole('dialog', {
                name: 'Инвентарь и снаряжение',
                exact: true,
            })
            await expect(dialog).toBeVisible()
            const body = dialog.locator('[data-equipment-slot="body"]')
            await expect(body).toBeVisible()
            await expect(body.getByRole('img', { name: 'Стёганка' })).toHaveCount(equipped)
            await expect(body.getByText(/\+2.*брони/u)).toHaveCount(equipped)
            await expect(body.getByRole('meter')).toHaveCount(equipped)
            const slots = dialog.locator('.inventory-slot')
            await expect(slots).toHaveCount(50)
            await slots.first().focus()
            await expect(slots.first()).toBeFocused()
            const bounds = await dialog.boundingBox()
            expect(bounds!.x).toBeGreaterThanOrEqual(0)
            expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
            expect(
                await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)
            ).toBe(true)
            await page.evaluate(async () => {
                await document.fonts.ready
                await Promise.all(Array.from(document.images, (image) => image.decode()))
            })
            await expect(dialog).toHaveScreenshot(`inventory-${state}-${width}.png`)
        })
    }
}

for (const width of [1280, 390]) {
    const labels = {
        'unidentified-herbs': Array<string>(5).fill('Какая-то трава'),
        'identified-herbs': [
            'Лечебные травы × 2',
            'Ядовитая трава',
            'Простая трава',
            'Магическая трава',
        ],
    }

    for (const [state, names] of Object.entries(labels)) {
        test(`inventory shows ${state} at ${width}px`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 })
            await page.goto(
                `/iframe.html?id=pages-gameplay-inventoryoverlay--${state}&viewMode=story`
            )
            const dialog = page.getByRole('dialog', { name: 'Инвентарь и снаряжение' })
            const occupied = dialog.locator('.inventory-slot[data-filled="true"]')
            await expect(occupied).toHaveCount(names.length)
            for (const [index, name] of names.entries()) {
                await expect(occupied.nth(index)).toHaveAccessibleName(name)
            }
            await page.evaluate(async () => {
                await document.fonts.ready
                await Promise.all(Array.from(document.images, (image) => image.decode()))
            })
            await expect(dialog).toHaveScreenshot(`inventory-${state}-${width}.png`)
        })
    }
}
