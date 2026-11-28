import {
    type AdventureResourceNode,
    interactionApproachPoints,
    type MarketItemId,
    quoteMarketTrade,
    type WorldSnapshot,
} from '@my-game-ratata/contracts'
import { expect, type Page } from '@playwright/test'

import { approachForestMarket } from './forest-work-helpers'

const merchantId = 'npc_merchant_1'
const mineralFinancing = ['scrap', 'fiber', 'herbs'] as const

export async function buyMiningPickaxe(page: Page, world: WorldSnapshot): Promise<void> {
    const supplies = world.adventure!.resourceNodes.filter(
        (node) => mineralFinancing.some((itemId) => itemId === node.kind) && node.remaining > 0
    )
    for (const source of supplies) await gatherMiningSupplies(page, source)
    await approachForestMarket(page)
    for (const itemId of mineralFinancing) await tradeMiningItem(page, itemId, 'sell')
    await tradeMiningItem(page, 'pickaxe', 'buy')
    await page.evaluate(() => {
        const api = window.__ratataTest!
        const tool = api.getState().player!.inventory.find(({ itemId }) => itemId === 'pickaxe')!
        api.send({ type: 'inventory_action', action: 'equip', itemInstanceId: tool.instanceId })
    })
    await expect
        .poll(() =>
            page.evaluate(() => window.__ratataTest!.getState().player?.equipment.weapon?.itemId)
        )
        .toBe('pickaxe')
}

async function gatherMiningSupplies(page: Page, source: AdventureResourceNode): Promise<void> {
    const result = await page.evaluate(async (source) => {
        const api = window.__ratataTest!
        const reached = await api.navigate(source.position, { tolerance: 26, timeoutMs: 30_000 })
        if (reached.status !== 'arrived') throw new Error(JSON.stringify(reached))
        const node = api
            .getState()
            .snapshot!.adventure!.resourceNodes.find(({ id }) => id === source.id)
        if (node === undefined || node.remaining === 0) return null
        const outcome = await api.act(
            { type: 'auto_action', action: { kind: 'gather', nodeId: source.id } },
            {
                until: { type: 'inventory', itemId: source.kind, atLeast: node.remaining },
                timeoutMs: 12_000,
            }
        )
        api.stop()
        return outcome
    }, source)
    if (result !== null) expect(result.status, result.reason).toBe('condition_met')
}

async function tradeMiningItem(
    page: Page,
    itemId: MarketItemId,
    side: 'sell' | 'buy'
): Promise<void> {
    const before = await page.evaluate((itemId) => {
        const state = window.__ratataTest!.getState()
        const adventure = state.snapshot!.adventure!
        const row = adventure.market!.rows.find((entry) => entry.itemId === itemId)!
        const carried = state
            .player!.inventory.filter((item) => item.itemId === itemId)
            .reduce((total, item) => total + (item.quantity ?? 1), 0)
        return { row, carried, gold: adventure.gold, noticeId: adventure.noticeId ?? -1 }
    }, itemId)
    const quantity =
        side === 'buy' ? 1 : Math.min(before.carried, before.row.capacity - before.row.stock)
    if (quantity <= 0) return
    const expectedTotal = quoteMarketTrade(before.row, side, quantity)
    expect(expectedTotal, `${side} quote for ${itemId}`).not.toBeNull()
    if (side === 'buy')
        expect(before.gold, 'Real sale proceeds cover the pickaxe').toBeGreaterThanOrEqual(
            expectedTotal!
        )
    const traded = await page.evaluate(
        ({ command, after }) =>
            window.__ratataTest!.act(command, { until: { type: 'notice', after } }),
        {
            command: {
                type: 'market_trade',
                npcId: merchantId,
                side,
                itemId,
                quantity,
                expectedTotal: expectedTotal!,
                requestId: `mining-${side}-${itemId}`,
            },
            after: before.noticeId,
        }
    )
    expect(traded.status, traded.reason).toBe('condition_met')
    await expect
        .poll(() => page.evaluate(() => window.__ratataTest!.getState().snapshot?.adventure?.gold))
        .toBe(before.gold + (side === 'sell' ? expectedTotal! : -expectedTotal!))
}

export async function reachMiningDeposit(
    page: Page,
    world: WorldSnapshot
): Promise<AdventureResourceNode> {
    const position = await page.evaluate(() => window.__ratataTest!.getState().player!.position)
    const worker = world.characters.find(({ id }) => id === 'npc_miner_1')?.position ?? position
    const workerDistance = ({ x, y }: { x: number; y: number }) =>
        Math.hypot(worker.x - x, worker.y - y)
    const deposits = world
        .adventure!.resourceNodes.filter(
            ({ source, phase, remaining, bounds }) =>
                source === 'stone' && phase === 'ready' && remaining >= 2 && bounds !== undefined
        )
        .sort((a, b) => workerDistance(b.position) - workerDistance(a.position))
    for (const deposit of deposits) {
        const point = interactionApproachPoints(position, [deposit.bounds!], 16)[0]!
        const reached = await page.evaluate(
            async ({ point, nodeId }) => {
                const api = window.__ratataTest!
                const result = await api.navigate(point, { tolerance: 8, timeoutMs: 30_000 })
                if (result.status !== 'arrived') return undefined
                return api
                    .getState()
                    .snapshot!.adventure!.resourceNodes.find(
                        (node) =>
                            node.id === nodeId && node.phase === 'ready' && node.remaining >= 2
                    )
            },
            { point, nodeId: deposit.id }
        )
        if (reached !== undefined) return reached
    }
    throw new Error('No reachable stone deposit with at least two stones')
}
