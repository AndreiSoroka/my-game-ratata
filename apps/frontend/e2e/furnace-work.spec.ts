import {
    type AdventureResourceNode,
    CENTER_LOCATION_ID,
    getWorldLocationDefinition,
    interactionApproachPoints,
    ironMineLocation,
    type Vector2,
    type WorldDirection,
    type WorldObjectBounds,
    type WorldObjectSnapshot,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import { WorldMaps } from '../../backend/src/game/worldMaps'
import { currentMap, mapObjects, property } from './dungeon-navigation'
import { collapseTestControls } from './forest-work-helpers'
import { joinSocial } from './social-helpers'
import {
    approachForestMarket,
    buyStarterTool,
    gatherStarterMaterial,
    materialCount,
    tradeStarterItem,
} from './starter-market'
import { captureInitialSnapshot, enterBuilding, walkTo } from './world-navigation'

const seed = process.env['GAME_WORLD_SEED'] ?? 'fortifications-browser-2026'
const furnaceId = `${CENTER_LOCATION_ID}:furnace:smithy`

test.use({ actionTimeout: 10_000 })

test('buys the first pickaxe, mines ore and shares the furnace result through F', async ({
    page,
    browser,
}) => {
    test.setTimeout(540_000)
    await page.setViewportSize({ width: 1280, height: 800 })
    const initial = captureInitialSnapshot(page)
    await joinSocial(page, 'Плавильщик')
    await collapseTestControls(page)
    const world = initial()!

    await test.step('Pay for both tools with ordinary starter materials', async () => {
        expect(world.adventure!.resourceNodes.some(({ kind }) => kind === 'scrap')).toBe(false)
        await buyStarterTool(page, world, 'pickaxe', true)
    })

    await test.step('Gather fuel and mine at the exterior ore face', async () => {
        await collectFurnaceMaterials(page, world.adventure!.resourceNodes)
    })

    await test.step('Smelt after using the furnace interaction and collect automatically', async () => {
        await approachFurnace(page)
        await startSmelt(page)
        await expect.poll(async () => (await furnace(page))?.furnace?.status).toBe('working')
        await expect
            .poll(() =>
                page.evaluate(() => window.__ratataTest!.getState().player?.control?.furnace?.id)
            )
            .toBe(furnaceId)
        await expect.poll(() => materialCount(page, 'scrap'), { timeout: 40_000 }).toBe(1)
        await expect.poll(() => materialCount(page, 'wood')).toBe(5)
        await expect.poll(() => materialCount(page, 'brushwood')).toBe(1)
    })

    const other = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    try {
        await test.step('Leave the second batch for another player to collect', async () => {
            await joinSocial(other, 'Подмастерье')
            await collapseTestControls(other)
            await startSmelt(page)
            await expect.poll(async () => (await furnace(page))?.furnace?.status).toBe('working')
            await page.evaluate(() => {
                const api = window.__ratataTest!
                api.send({ type: 'move_input', axis: { x: -1, y: 0 } })
            })
            await expect
                .poll(() =>
                    page.evaluate(() => window.__ratataTest!.getState().player?.control?.furnace)
                )
                .toBeUndefined()
            await page.evaluate(() =>
                window.__ratataTest!.send({ type: 'move_input', axis: { x: 0, y: 0 } })
            )
            await approachFurnace(other)
            await expect
                .poll(async () => (await furnace(other))?.furnace?.status, { timeout: 40_000 })
                .toBe('ready')
            await useByKey(other, `world:${furnaceId}`)
            const panel = other.getByRole('dialog', { name: 'Печь' })
            await panel.getByRole('button', { name: 'Забрать железо' }).click()
            await expect.poll(() => materialCount(other, 'scrap')).toBe(1)
            await expect.poll(() => materialCount(page, 'scrap')).toBe(1)
            await expect.poll(async () => (await furnace(other))?.furnace?.status).toBe('idle')
        })

        await test.step('Ignat smelts sold ore in the same furnace and stocks the iron', async () => {
            const before = await ironDeliveries(other)
            await approachForestMarket(page)
            await tradeStarterItem(page, 'iron_ore', 'sell', 1)
            await expect
                .poll(async () => (await furnace(other))?.furnace?.status, { timeout: 60_000 })
                .toBe('working')
            await expect
                .poll(() => ironDeliveries(other), { timeout: 45_000 })
                .toBeGreaterThan(before)
            await expect.poll(async () => (await furnace(other))?.furnace?.status).toBe('idle')
            await expect.poll(() => materialCount(other, 'scrap')).toBe(1)
        })
    } finally {
        await other.close()
    }
})

async function equip(page: Page, itemId: 'pickaxe' | 'stone_axe'): Promise<void> {
    await page.evaluate((id) => {
        const api = window.__ratataTest!
        if (api.getState().player!.equipment.weapon?.itemId === id) return
        const item = api.getState().player!.inventory.find(({ itemId }) => itemId === id)!
        api.send({ type: 'inventory_action', action: 'equip', itemInstanceId: item.instanceId })
    }, itemId)
    await expect
        .poll(() =>
            page.evaluate(() => window.__ratataTest!.getState().player?.equipment.weapon?.itemId)
        )
        .toBe(itemId)
}

async function gatherWood(page: Page, resources: readonly AdventureResourceNode[]): Promise<void> {
    await equip(page, 'stone_axe')
    const position = await page.evaluate(() => window.__ratataTest!.getState().player!.position)
    const distance = (point: Vector2) => Math.hypot(position.x - point.x, position.y - point.y)
    const trees = resources
        .filter(
            ({ source, treeSize, bounds }) => source === 'tree' && treeSize !== 'small' && bounds
        )
        .sort((a, b) => distance(a.position) - distance(b.position))
    for (const tree of trees) {
        const carried = await materialCount(page, 'wood')
        if (carried >= 10) break
        if (!(await approachBounds(page, tree.bounds!))) continue
        await chopTree(page, tree.id, carried)
    }
    await expect.poll(() => materialCount(page, 'wood')).toBe(10)
}

async function approachBounds(page: Page, bounds: WorldObjectBounds): Promise<boolean> {
    const position = await page.evaluate(() => window.__ratataTest!.getState().player!.position)
    const point = interactionApproachPoints(position, [bounds], 16)[0]!
    return page.evaluate(
        async (target) =>
            (await window.__ratataTest!.navigate(target, { tolerance: 8, timeoutMs: 25_000 }))
                .status === 'arrived',
        point
    )
}

async function chopTree(page: Page, nodeId: string, carried: number): Promise<void> {
    const harvest = await page.evaluate((nodeId) => {
        const api = window.__ratataTest!
        const snapshot = api.getState().snapshot!
        const tree = snapshot.adventure!.resourceNodes.find(({ id }) => id === nodeId)
        if (tree?.phase !== 'ready') return undefined
        api.send({ type: 'auto_action', action: { kind: 'gather', nodeId } })
        return { tick: snapshot.tick, remaining: tree.remaining }
    }, nodeId)
    if (!harvest) return

    const goal = Math.min(10, carried + harvest.remaining)
    try {
        await page.waitForFunction(
            ({ tick, goal, nodeId }) => {
                const state = window.__ratataTest!.getState()
                if (!state.snapshot || state.snapshot.tick <= tick + 3) return false
                const action = state.player?.control?.action
                return (
                    (state.snapshot.adventure?.materials.wood ?? 0) >= goal ||
                    action?.kind !== 'gather' ||
                    action.nodeId !== nodeId
                )
            },
            { tick: harvest.tick, goal, nodeId },
            { timeout: 60_000 }
        )
    } finally {
        await page.evaluate(() => window.__ratataTest!.stop())
    }
}

async function collectBarrelWood(page: Page): Promise<void> {
    const barrels = new WorldMaps({ seed })
        .navigation(CENTER_LOCATION_ID)
        .grid.containers?.filter(({ contents }) => contents.some(({ itemId }) => itemId === 'wood'))
    for (const barrel of barrels ?? []) {
        if ((await materialCount(page, 'wood')) >= 6) break
        if (!(await approachBounds(page, barrel.bounds))) continue
        await page.evaluate(async (chestId) => {
            const api = window.__ratataTest!
            const opened = await api.act(
                { type: 'open_chest', chestId },
                { until: { type: 'chest', chestId } }
            )
            if (opened.status !== 'condition_met') return
            const state = api.getState().snapshot!
            const wood = state.chest?.items.find(({ itemId }) => itemId === 'wood')
            if (wood) {
                await api.act(
                    { type: 'take_chest_item', chestId, itemInstanceId: wood.instanceId },
                    {
                        until: {
                            type: 'inventory',
                            itemId: 'wood',
                            atLeast: state.adventure!.materials.wood + 1,
                        },
                    }
                )
            }
            await api.act(
                { type: 'close_chest', chestId },
                { until: { type: 'chest', chestId: null } }
            )
        }, barrel.id)
    }
}

async function collectFurnaceMaterials(
    page: Page,
    cityResources: readonly AdventureResourceNode[]
): Promise<void> {
    const locationId = ironMineLocation(seed)
    const city = getWorldLocationDefinition(CENTER_LOCATION_ID)!
    const site = getWorldLocationDefinition(locationId)!
    const direction: WorldDirection =
        site.column < city.column
            ? 'west'
            : site.column > city.column
              ? 'east'
              : site.row < city.row
                ? 'north'
                : 'south'
    const back = { west: 'east', east: 'west', north: 'south', south: 'north' } as const
    await collectBarrelWood(page)
    await gatherWood(page, cityResources)
    await gatherStarterMaterial(page, cityResources, 'brushwood', 2)
    await equip(page, 'pickaxe')
    await travel(page, direction)
    await travel(page, direction)
    const nodeId = `${locationId}:mine:iron`
    const face = mapObjects(await currentMap(page), 'Harvest sources').find(
        (object) => property(object, 'sourceId') === nodeId
    )
    expect(face).toBeDefined()
    await walkTo(page, { x: face!.x + 8, y: face!.y + 25 }, 7)
    await useByKey(page, `resource:${nodeId}`)
    await expect
        .poll(() => materialCount(page, 'iron_ore'), { timeout: 125_000 })
        .toBeGreaterThanOrEqual(3)
    await page.evaluate(() => window.__ratataTest!.stop())
    for (let leg = 0; leg < 2; leg += 1) await travel(page, back[direction])
}

async function travel(page: Page, direction: WorldDirection): Promise<void> {
    const result = await page.evaluate(
        (step) => window.__ratataTest!.travel(step, { timeoutMs: 35_000 }),
        direction
    )
    expect(result.status, result.reason).toBe('arrived')
}

async function useByKey(page: Page, key: string): Promise<void> {
    await page.bringToFront()
    await page.locator('canvas[data-game-canvas=true]').focus()
    const hotbar = page.locator('.hotbar')
    for (let count = 0; count < 20; count += 1) {
        if ((await hotbar.getAttribute('data-focused-target-key')) === key) break
        await page.keyboard.press('Tab')
    }
    await expect(hotbar).toHaveAttribute('data-focused-target-key', key)
    await page.keyboard.press('KeyF')
}

async function furnace(page: Page): Promise<WorldObjectSnapshot | undefined> {
    return page.evaluate(
        (id) =>
            window
                .__ratataTest!.getState()
                .snapshot?.adventure?.worldObjects?.find((object) => object.id === id),
        furnaceId
    )
}

async function ironDeliveries(page: Page): Promise<number> {
    return page.evaluate(
        () =>
            window
                .__ratataTest!.getState()
                .snapshot!.adventure!.market!.rows.find(({ itemId }) => itemId === 'scrap')!
                .deliveredLast10Minutes
    )
}

async function approachFurnace(page: Page): Promise<void> {
    await enterBuilding(page, 'Кузница')
    const oven = mapObjects(await currentMap(page), 'World interactions').find(
        (object) => object.type === 'furnace'
    )
    expect(oven).toBeDefined()
    await walkTo(page, { x: oven!.x + 16, y: oven!.y + 27 }, 6)
    await expect.poll(async () => (await furnace(page))?.id).toBe(furnaceId)
}

async function startSmelt(page: Page): Promise<void> {
    await useByKey(page, `world:${furnaceId}`)
    const panel = page.getByRole('dialog', { name: 'Печь' })
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('combobox', { name: 'Сырьё' })).toHaveValue('iron_ore')
    await panel.getByRole('button', { name: 'Начать плавку' }).click()
}
