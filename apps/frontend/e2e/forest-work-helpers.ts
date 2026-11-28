import {
    type AdventureResourceNode,
    type Vector2,
    type WorldSnapshot,
} from '@my-game-ratata/contracts'
import { expect, type Page } from '@playwright/test'

import { buyStarterTool } from './starter-market'
export { approachForestMarket, forestNavigationTimeoutMs } from './starter-market'

const appleChestId = 'chest_forest_1'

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

export async function buyTestAxe(page: Page, initial: WorldSnapshot | undefined): Promise<void> {
    expect(initial).toBeDefined()
    await buyStarterTool(page, initial!, 'stone_axe')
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
