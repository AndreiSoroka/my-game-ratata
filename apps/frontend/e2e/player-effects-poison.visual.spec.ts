import { expect, test } from '@playwright/test'

import { readyUiStory } from './ui-story-ready'

test('pond poisoning shows the five-minute timer in the effect tile and details', async ({
    page,
}) => {
    await page.goto(
        '/iframe.html?id=entities-player-effects-playereffectsstrip--pond-poisoning&viewMode=story'
    )
    const strip = page.locator('.player-effects-strip')
    const effect = strip.getByRole('button', { name: 'Отравление · 5:00', exact: true })
    await expect(effect).toBeVisible()
    await readyUiStory(page)
    await effect.click()
    const detail = strip.locator('[data-player-effect-detail]')
    await expect(detail).toHaveAccessibleName('Отравление')
    await expect(detail.getByText('5:00', { exact: true })).toBeVisible()
    await expect(strip).toHaveScreenshot('pond-poisoning.png')
})
