import { expect, test } from '@playwright/test'

for (const { side, width } of [
    { side: 'front', width: 1280 },
    { side: 'rear', width: 390 },
]) {
    test(`shows cart actions from the ${side} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 })
        await page.goto(
            `/iframe.html?id=pages-gameplay-nearbyactionmenu--cart-${side}&viewMode=story`
        )
        const menu = page.getByRole('menu')
        const items = menu.getByRole('menuitem', { name: /^Вещи/u })
        const control = menu.getByRole('menuitem', { name: /^Управление/u })
        await expect(items).toBeInViewport()
        await expect(control).toBeInViewport()
        await expect(side === 'front' ? items : control).toBeDisabled()
        await expect(side === 'front' ? control : items).toBeEnabled()
        await page.evaluate(() => document.fonts.ready)
        await expect(page.locator('.nearby-action-panel')).toHaveScreenshot(
            `cart-${side}-${width}.png`
        )
    })
}
