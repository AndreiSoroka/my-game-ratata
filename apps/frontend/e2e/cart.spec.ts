import {
    cartApproachPoint,
    CENTER_LOCATION_ID,
    MARKET_CART_ANCHOR,
    MARKET_CART_ID,
    type Vector2,
    type WorldObjectBounds,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import { joinSocial } from './social-helpers'
import { selectedWorldTarget } from './world-target-ui'

test('opens the cart actions, tows close to the player between snapshots, and parks on dash', async ({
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
        layers: Array<{ name: string; objects?: Array<WorldObjectBounds & { name: string }> }>
    }
    const berth = city.layers
        .find((layer) => layer.name === 'City anchors')
        ?.objects?.find((object) => object.name === MARKET_CART_ANCHOR)
    expect(berth, 'The city map has an authored cart berth').toBeDefined()
    await walk(page, cartApproachPoint(berth!, 'right', 'rear'))
    await expect.poll(() => cartState(page)).toMatchObject({ facing: 'right' })
    const cart = (await cartState(page))!
    expect(cart.position).toEqual({ x: berth!.x, y: berth!.y })
    expect(cart.bounds).toBeDefined()
    const occupied = city.layers
        .filter((layer) => ['World interactions', 'Depth props'].includes(layer.name))
        .flatMap((layer) => layer.objects ?? [])
    expect(occupied.filter((object) => overlaps(cart.bounds!, object))).toEqual([])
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
    const steps = await captureTow(page, playerId)
    await expect
        .poll(async () => (await cartState(page))?.position.x)
        .toBeGreaterThan(cart.position.x)
    await expect
        .poll(() =>
            page.evaluate((id) => {
                const { player, snapshot } = window.__ratataTest!.getState()
                const position = snapshot!.chests.find((chest) => chest.id === id)!.position
                return Math.hypot(player!.position.x - position.x, player!.position.y - position.y)
            }, MARKET_CART_ID)
        )
        .toBeLessThanOrEqual(18)

    expect(steps.length).toBeGreaterThanOrEqual(2)
    for (const { cartStep, playerStep } of steps) {
        expect(cartStep).toBeGreaterThan(0)
        expect(Math.abs(cartStep - playerStep)).toBeLessThanOrEqual(0.6)
    }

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

function overlaps(a: WorldObjectBounds, b: WorldObjectBounds): boolean {
    return (
        a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
    )
}

function captureTow(page: Page, playerId: string) {
    return page.evaluate(
        async ({ cartId, playerId }) => {
            const debug = window.__ratataGameDebug!
            let previous: { cartX: number; confirmedCartX: number; playerX: number } | undefined
            const steps: { cartStep: number; playerStep: number }[] = []
            const movement = window.__ratataTest!.moveFor({ x: 1, y: 0 }, 450)
            const started = performance.now()
            do {
                await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
                const cartX = debug.renderedCartPosition!(cartId)?.x
                const confirmedCartX = window.__ratataGameDebug!.lastSnapshot?.chests.find(
                    (chest) => chest.id === cartId
                )?.position.x
                const playerX = debug.renderedCharacters!().find(
                    (character) => character.id === playerId
                )?.position.x
                if (cartX === undefined || confirmedCartX === undefined || playerX === undefined)
                    continue
                if (previous && confirmedCartX === previous.confirmedCartX) {
                    const playerStep = playerX - previous.playerX
                    if (playerStep > 0.5)
                        steps.push({ cartStep: cartX - previous.cartX, playerStep })
                }
                previous = { cartX, confirmedCartX, playerX }
            } while (performance.now() - started < 600)
            await movement
            return steps
        },
        { cartId: MARKET_CART_ID, playerId }
    )
}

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
