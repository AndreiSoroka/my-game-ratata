import {
    type AdventureResourceNode,
    quoteMarketTrade,
    type Vector2,
    type WorldSnapshot,
} from '@my-game-ratata/contracts'
import { expect, type Page } from '@playwright/test'

const appleChestId = 'chest_forest_1'
// A shared branch can leave the player on the far side of the city buildings.
export const forestNavigationTimeoutMs = 40_000

export async function collapseTestControls(page: Page): Promise<void> {
    const toggle = page
        .getByRole('complementary', { name: 'Game test controls' })
        .getByRole('button', { name: /Test controls/ })
    if ((await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
}

export async function findForestBranch(
    page: Page,
    initial: WorldSnapshot | undefined,
    { mobile, harvestedId }: { mobile?: boolean; harvestedId?: string } = {}
): Promise<AdventureResourceNode> {
    if (mobile) {
        expect(await page.evaluate(() => window.__ratataGameDebug?.setCameraZoom?.(1))).toBe(true)
    }
    const known = await page.evaluate(() => {
        const state = window.__ratataTest!.getState()
        return { position: state.player!.position, nodes: state.snapshot!.adventure!.resourceNodes }
    })
    const distance = ({ x, y }: Vector2) => Math.hypot(x - known.position.x, y - known.position.y)
    const nearestFirst = (nodes: AdventureResourceNode[]) =>
        nodes
            .filter(
                ({ id, source, phase }) =>
                    id !== harvestedId && source === 'branches' && phase === 'ready'
            )
            .sort((first, second) => distance(first.position) - distance(second.position))
    const visible = nearestFirst(known.nodes)[0]
    if (visible) return visible

    // Shared branches can be exhausted in the spawn viewport by earlier scenarios.
    const visibleIds = new Set(known.nodes.map(({ id }) => id))
    const candidates = nearestFirst(initial?.adventure?.resourceNodes ?? []).filter(
        ({ id }) => !visibleIds.has(id)
    )
    for (const candidate of candidates) {
        const found = await page.evaluate(async ({ id, position }) => {
            const api = window.__ratataTest!
            await api.navigate(position, { timeoutMs: 20_000, tolerance: 24 })
            return api
                .getState()
                .snapshot!.adventure!.resourceNodes.find(
                    (node) => node.id === id && node.phase === 'ready'
                )
        }, candidate)
        if (found) return found
    }
    throw new Error(`No ready forest branch found after checking ${candidates.length} sources`)
}

export async function approachForestMarket(page: Page): Promise<void> {
    const shop = await page.evaluate(() =>
        window
            .__ratataTest!.observe()
            .targets.find((target) => target.kind === 'building' && target.name.includes('Лавка'))!
    )
    expect(shop).toBeDefined()
    const approach = await page.evaluate(
        ({ targetKey, timeoutMs }) => window.__ratataTest!.navigate({ targetKey }, { timeoutMs }),
        { targetKey: shop.key, timeoutMs: forestNavigationTimeoutMs }
    )
    expect(approach.status, JSON.stringify(approach)).toBe('arrived')
    const merchant = await page.evaluate(() =>
        window
            .__ratataTest!.getState()
            .snapshot!.characters.find((actor) => actor.id === 'npc_merchant_1')!
    )
    expect(merchant).toBeDefined()
    expect(
        (
            await page.evaluate(
                (position) =>
                    window.__ratataTest!.navigate(position, { timeoutMs: 10_000, tolerance: 20 }),
                merchant.position
            )
        ).status
    ).toBe('arrived')
}

export async function buyTestAxe(page: Page, initial: WorldSnapshot | undefined): Promise<void> {
    const scrap = initial?.adventure?.resourceNodes.find(
        ({ kind, remaining }) => kind === 'scrap' && remaining >= 7
    )
    expect(scrap, 'Seven available scrap units finance a stone axe').toBeDefined()
    const gathered = await page.evaluate(async ({ id, position }) => {
        const api = window.__ratataTest!
        const reached = await api.navigate(position, { tolerance: 20, timeoutMs: 30_000 })
        if (reached.status !== 'arrived')
            throw new Error(
                JSON.stringify({ reached, position, player: api.getState().player?.position })
            )
        const result = await api.act(
            { type: 'auto_action', action: { kind: 'gather', nodeId: id } },
            { until: { type: 'inventory', itemId: 'scrap', atLeast: 7 }, timeoutMs: 10_000 }
        )
        api.stop()
        return result
    }, scrap!)
    expect(gathered.status, gathered.reason).toBe('condition_met')
    await approachForestMarket(page)
    const rows = await page.evaluate(
        () => window.__ratataTest!.getState().snapshot!.adventure!.market!.rows
    )
    const sale = quoteMarketTrade(
        rows.find(({ itemId }) => itemId === 'scrap')!,
        'sell',
        7
    )
    expect(sale).toBeGreaterThanOrEqual(10)
    const bought = await page.evaluate(async (expectedTotal) => {
        const api = window.__ratataTest!
        const after = api.getState().snapshot!.adventure!.noticeId ?? -1
        await api.act(
            {
                type: 'market_trade',
                npcId: 'npc_merchant_1',
                side: 'sell',
                itemId: 'scrap',
                quantity: 7,
                expectedTotal,
                requestId: 'forest-apple-scrap',
            },
            { until: { type: 'notice', after } }
        )
        const price = api
            .getState()
            .snapshot!.adventure!.market!.rows.find(
                ({ itemId }) => itemId === 'stone_axe'
            )!.buyPrice!
        return api.act(
            {
                type: 'market_trade',
                npcId: 'npc_merchant_1',
                side: 'buy',
                itemId: 'stone_axe',
                quantity: 1,
                expectedTotal: price,
                requestId: 'forest-apple-axe',
            },
            { until: { type: 'inventory', itemId: 'stone_axe', atLeast: 1 } }
        )
    }, sale!)
    expect(bought.status, bought.observation.notice).toBe('condition_met')
    await page.evaluate(() => {
        const api = window.__ratataTest!
        const axe = api.getState().player!.inventory.find(({ itemId }) => itemId === 'stone_axe')!
        api.send({ type: 'inventory_action', action: 'equip', itemInstanceId: axe.instanceId })
    })
    await expect
        .poll(() =>
            page.evaluate(() => window.__ratataTest!.getState().player?.equipment.weapon?.itemId)
        )
        .toBe('stone_axe')
}

async function openStarterChest(page: Page, position: Vector2): Promise<void> {
    const result = await page.evaluate(
        async ({ chestId, position }) => {
            const api = window.__ratataTest!
            const reached = await api.navigate(position, { tolerance: 20, timeoutMs: 30_000 })
            if (reached.status !== 'arrived') throw new Error(reached.reason)
            return api.act({ type: 'open_chest', chestId }, { until: { type: 'chest', chestId } })
        },
        { chestId: appleChestId, position }
    )
    expect(result.status, result.reason).toBe('condition_met')
}

export async function borrowStarterApple(page: Page, initial: WorldSnapshot | undefined) {
    const chest = initial?.chests.find(({ id }) => id === appleChestId)
    expect(chest).toBeDefined()
    const position = chest!.position
    await openStarterChest(page, position)
    const borrowed = await page.evaluate(async (chestId) => {
        const api = window.__ratataTest!
        const apple = api.getState().snapshot!.chest!.items.find(({ itemId }) => itemId === 'food')!
        const taken = await api.act(
            { type: 'take_chest_item', chestId, itemInstanceId: apple.instanceId },
            { until: { type: 'inventory', itemId: 'food', atLeast: 1 } }
        )
        if (taken.status !== 'condition_met') throw new Error(taken.reason)
        await api.act({ type: 'close_chest', chestId }, { until: { type: 'chest', chestId: null } })
        return apple.instanceId
    }, appleChestId)
    return { instanceId: borrowed, position }
}

export async function returnStarterApple(
    page: Page,
    itemInstanceId: string,
    position: Vector2
): Promise<void> {
    await openStarterChest(page, position)
    await page.evaluate(
        ({ chestId, itemInstanceId }) =>
            window.__ratataTest!.send({
                type: 'put_chest_item',
                chestId,
                itemInstanceId,
            }),
        { chestId: appleChestId, itemInstanceId }
    )
    await expect
        .poll(() =>
            page.evaluate(
                (id) =>
                    window
                        .__ratataTest!.getState()
                        .snapshot!.chest?.items.some(({ instanceId }) => instanceId === id),
                itemInstanceId
            )
        )
        .toBe(true)
}
