import {
    type AdventureResourceNode,
    interactionApproachPoints,
    type WorldSnapshot,
} from '@my-game-ratata/contracts'
import type { Page } from '@playwright/test'

import { buyStarterTool } from './starter-market'

export async function buyMiningPickaxe(page: Page, world: WorldSnapshot): Promise<void> {
    await buyStarterTool(page, world, 'pickaxe')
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
