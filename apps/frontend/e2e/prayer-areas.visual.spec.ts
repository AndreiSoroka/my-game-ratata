import { expect, test } from '@playwright/test'

for (const width of [390, 1280]) {
    test(`shows all five prayer circles against three terrains at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await page.goto('/iframe.html?id=combat-prayer-areas--default&viewMode=story')
        const gallery = page.getByRole('region', { name: 'Зоны молитв' })
        const sprites = gallery.locator('img')
        await expect(sprites).toHaveCount(15)
        await expect
            .poll(() =>
                sprites.evaluateAll((images) =>
                    images.every(
                        (image) => image instanceof HTMLImageElement && image.naturalWidth > 0
                    )
                )
            )
            .toBe(true)
        const sources = await sprites.evaluateAll((images) =>
            images.map((image) => image.getAttribute('src'))
        )
        expect(new Set(sources).size).toBe(5)
        const layers = gallery.locator('.prayer-areas-preview__effect')
        const angles = await layers.evaluateAll(async (effects) => {
            const animations = effects.flatMap((effect) => effect.getAnimations())
            for (const animation of animations) animation.pause()
            await Promise.all(animations.map((animation) => animation.ready))
            for (const animation of animations) animation.currentTime = 2400
            return effects.map((effect) => {
                const matrix = new DOMMatrixReadOnly(getComputedStyle(effect).transform)
                return Math.round((Math.atan2(matrix.b, matrix.a) * 180) / Math.PI)
            })
        })
        for (let start = 0; start < angles.length; start += 5)
            expect(angles.slice(start, start + 5)).toEqual([72, 72, 0, -72, 72])
        await expect(layers.first()).toHaveCSS('opacity', '0.4')
        await expect(gallery).toHaveScreenshot(`prayer-areas-${width}.png`, {
            animations: 'allow',
        })
    })
}

test('keeps the prayer circles static with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/iframe.html?id=combat-prayer-areas--default&viewMode=story')
    const layers = page.locator('.prayer-areas-preview__effect')
    await expect(layers).toHaveCount(15)
    const animations = await layers.evaluateAll((effects) =>
        effects.flatMap((effect) => effect.getAnimations().map((animation) => animation.playState))
    )
    expect(animations).toHaveLength(0)
    await expect(layers.first()).toHaveCSS('transform', 'none')
})

test('shows the white-gold impact of the Mother prayer', async ({ page }) => {
    await page.goto(
        '/iframe.html?id=combat-authoritative-effect-shapes--holy-impact&viewMode=story'
    )
    const impact = page.getByRole('img', { name: 'Вспышка Кары Матери' })
    await expect(impact).toHaveScreenshot('mother-prayer-impact.png')
})
