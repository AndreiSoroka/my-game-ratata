import {
    cartApproachPoint,
    CENTER_LOCATION_ID,
    MARKET_CART_ANCHOR,
    MARKET_CART_ID,
    type Vector2,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import { joinSocial } from './social-helpers'
import { selectedWorldTarget } from './world-target-ui'

test('opens the two cart actions, exposes cargo from the rear, and parks on dash', async ({
    page,
}) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 390, height: 844 })
    const map = page.waitForResponse((response) => {
        const path = new URL(response.url()).pathname
        return path.startsWith('/world/maps/') && path.endsWith(`/${CENTER_LOCATION_ID}.json`)
    })
    const playerId = await joinSocial(page, 'cart-driver')
    const city = (await (await map).json()) as {
        layers: Array<{ name: string; objects?: Array<Vector2 & { name: string }> }>
    }
    const berth = city.layers
        .find((layer) => layer.name === 'City anchors')
        ?.objects?.find((object) => object.name === MARKET_CART_ANCHOR)
    expect(berth, 'The city map has an authored cart berth').toBeDefined()
    await walk(page, cartApproachPoint(berth!, 'right', 'rear'))
    await expect.poll(() => cartState(page)).toMatchObject({ facing: 'right' })
    const cart = (await cartState(page))!
    const facing = cart.facing!
    await selectCart(page)
    await page.keyboard.press('KeyF')
    const menu = page.getByRole('menu')
    await expect(menu.getByRole('menuitem', { name: /^Вещи/u })).toBeEnabled()
    await expect(menu.getByRole('menuitem', { name: /^Управление/u })).toBeDisabled()
    await page.keyboard.press('Enter')
    const cargo = page.getByRole('dialog', { name: 'Рюкзак и тележка' })
    await expect(cargo.getByRole('heading', { name: 'Тележка 0 / 50' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(cargo).toHaveCount(0)

    const front = cartApproachPoint(cart.position, facing, 'front')
    await walk(page, front)
    await selectCart(page)
    await page.keyboard.press('KeyF')
    await expect(menu.getByRole('menuitem', { name: /^Вещи/u })).toBeDisabled()
    await expect(menu.getByRole('menuitem', { name: /^Управление/u })).toBeEnabled()
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await cartState(page))?.carrierId).toBe(playerId)
    await page.evaluate(() => window.__ratataTest!.moveFor({ x: 1, y: 0 }, 300))
    await expect
        .poll(async () => (await cartState(page))?.position.x)
        .toBeGreaterThan(cart.position.x)

    await selectCart(page)
    await page.keyboard.press('KeyF')
    await expect(menu.getByRole('menuitem', { name: /^Управление · Отцепить/u })).toBeEnabled()
    await page.keyboard.press('Escape')
    const beforeDash = await cartState(page)
    expect(beforeDash?.carrierId).toBe(playerId)
    await page.evaluate(() => window.__ratataTest!.send({ type: 'dash' }))
    await expect.poll(async () => (await cartState(page))?.carrierId).toBeUndefined()
    await page.waitForFunction(
        () => window.__ratataTest!.getState().player?.movement?.dashing === false
    )
    expect((await cartState(page))?.position).toEqual(beforeDash?.position)
})

function cartState(page: Page) {
    return page.evaluate(
        (id) => window.__ratataTest!.getState().snapshot?.chests.find((chest) => chest.id === id),
        MARKET_CART_ID
    )
}

async function walk(page: Page, destination: Vector2): Promise<void> {
    const result = await page.evaluate(
        (point) => window.__ratataTest!.navigate(point, { tolerance: 2, timeoutMs: 30_000 }),
        destination
    )
    expect(result.status, result.reason).toBe('arrived')
}

async function selectCart(page: Page): Promise<void> {
    await page.locator('canvas[data-game-canvas=true]').focus()
    const selected = selectedWorldTarget(page)
    const key = `chest:${MARKET_CART_ID}`
    const limit = await page.evaluate(() => window.__ratataTest!.observe().targets.length + 1)
    for (let index = 0; index < limit; index++) {
        if (
            (await selected
                .getAttribute('data-selected-target-key', { timeout: 250 })
                .catch(() => null)) === key
        )
            break
        await page.keyboard.press('Tab')
    }
    await expect(selected).toHaveAttribute('data-selected-target-key', key)
}
