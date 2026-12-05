import {
    ARTISAN_MINING_RULES,
    CENTER_LOCATION_ID,
    type GameEventPayload,
    getWorldLocationDefinition,
    ironMineLocation,
    type ItemId,
    type ServerMessage,
    type WorldDirection,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import { currentMap, mapObjects, property } from './dungeon-navigation'
import { collapseTestControls } from './forest-work-helpers'
import { buyMiningPickaxe, reachMiningDeposit } from './mining-work-helpers'
import { joinSocial } from './social-helpers'
import { captureInitialSnapshot, walkTo } from './world-navigation'

test.use({ actionTimeout: 10_000 })

test('mines ore on mobile and stone on desktop with the saved miner template', async ({ page }) => {
    test.setTimeout(500_000)
    await page.setViewportSize({ width: 390, height: 844 })
    const initial = captureInitialSnapshot(page)
    const events = observeMiningEvents(page)
    const minerId = await joinSocial(page, 'Scenario mason')
    await collapseTestControls(page)
    const world = initial()!

    await test.step('Buy and equip a pickaxe with sale proceeds', () =>
        buyMiningPickaxe(page, world))

    const storage = world.chests.find(({ id }) => id === 'chest_forest_1')!
    await walkTo(page, storage.position, 22)
    await createMarker(page, 'Склад каменщика')

    await test.step('Mine one real ore on mobile and take it to the city chest', async () => {
        const before = await readStorage(page, storage.id, 'iron_ore')
        const vein = await reachIronVein(page)
        await createMarker(page, 'Железная жила')
        const scenarioId = await startSavedMinerTemplate(page, 'iron_ore', '2 · Железная жила')
        await expectCompletedMiningRun(page, scenarioId)

        expect(events.length).toBeGreaterThanOrEqual(ARTISAN_MINING_RULES.baseStrikes)
        expect(
            events.every(({ actorId, objectId }) => actorId === minerId && objectId === vein)
        ).toBe(true)
        const after = await readStorage(page, storage.id, 'iron_ore')
        expect(after.stored - before.stored).toBe(1)
        expect(after.carried).toEqual(before.carried)
    })

    await test.step('Work a whole stone deposit on desktop and keep prior stone', async () => {
        await page.setViewportSize({ width: 1280, height: 800 })
        const deposit = await reachMiningDeposit(page, world)
        const priorStone = await extractOneStone(page, deposit.id)
        await createMarker(page, 'Каменная залежь')
        await walkTo(page, storage.position, 22)
        const before = await readStorage(page, storage.id)
        const scenarioId = await startSavedMinerTemplate(page, 'stone', '3 · Каменная залежь')
        await expectCompletedMiningRun(page, scenarioId)

        // Other actors can work shared deposits. Compare this miner's yields with the chest.
        const yields = events.filter(
            ({ actorId, objectId, amount }) =>
                actorId === minerId && objectId === deposit.id && amount === 1
        ).length
        expect(yields).toBeGreaterThan(1)
        const after = await readStorage(page, storage.id)
        expect(after.stored - before.stored).toBe(yields - 1)
        expect(after.carried).toEqual([priorStone])
    })
})

async function reachIronVein(page: Page): Promise<string> {
    const seed = process.env['GAME_WORLD_SEED'] ?? 'fortifications-browser-2026'
    const locationId = ironMineLocation(seed)
    const city = getWorldLocationDefinition(CENTER_LOCATION_ID)!
    const mine = getWorldLocationDefinition(locationId)!
    const direction: WorldDirection =
        mine.column < city.column
            ? 'west'
            : mine.column > city.column
              ? 'east'
              : mine.row < city.row
                ? 'north'
                : 'south'
    for (let leg = 0; leg < 2; leg += 1) {
        const result = await page.evaluate(
            (direction) => window.__ratataTest!.travel(direction, { timeoutMs: 35_000 }),
            direction
        )
        expect(result.status, result.reason).toBe('arrived')
    }
    const id = `${locationId}:mine:iron`
    const face = mapObjects(await currentMap(page), 'Harvest sources').find(
        (object) => property(object, 'sourceId') === id
    )
    expect(face).toBeDefined()
    // Configure the template within sight of the vein, away from the worksite itself.
    await walkTo(page, { x: face!.x - 136, y: face!.y + 40 }, 7)
    await expect
        .poll(() =>
            page.evaluate(
                (id) =>
                    window
                        .__ratataTest!.getState()
                        .snapshot?.adventure?.resourceNodes.find((node) => node.id === id)?.kind,
                id
            )
        )
        .toBe('iron_ore')
    return id
}

async function expectCompletedMiningRun(page: Page, scenarioId: string): Promise<void> {
    const run = await page.waitForFunction(
        (scenarioId) => {
            const { player, snapshot } = window.__ratataTest!.getState()
            const run = snapshot?.automation?.run
            return run?.scenarioId === scenarioId && (run.status !== 'running' || !player?.alive)
                ? run
                : undefined
        },
        scenarioId,
        { timeout: 190_000 }
    )
    expect(await run.jsonValue()).toMatchObject({
        status: 'completed',
        results: Array.from({ length: 4 }, () => expect.objectContaining({ status: 'succeeded' })),
    })
}

function observeMiningEvents(page: Page): GameEventPayload[] {
    const events: GameEventPayload[] = []
    page.on('websocket', (socket) => {
        if (new URL(socket.url()).pathname !== '/ws') return
        socket.on('framereceived', ({ payload }) => {
            const message = JSON.parse(String(payload)) as ServerMessage
            if (message.type === 'event' && message.event.kind === 'stone_mine') {
                events.push(message.event)
            }
        })
    })
    return events
}

async function extractOneStone(page: Page, nodeId: string): Promise<string> {
    const collected = await page.evaluate(async (nodeId) => {
        const api = window.__ratataTest!
        const result = await api.act(
            { type: 'auto_action', action: { kind: 'gather', nodeId } },
            { until: { type: 'inventory', itemId: 'stone', atLeast: 1 }, timeoutMs: 12_000 }
        )
        api.stop()
        return result
    }, nodeId)
    expect(collected.status, collected.reason).toBe('condition_met')
    return page.evaluate(
        () =>
            window
                .__ratataTest!.getState()
                .player!.inventory.find(({ itemId }) => itemId === 'stone')!.instanceId
    )
}

async function createMarker(page: Page, name: string): Promise<void> {
    await page.evaluate((name) => window.__ratataTest!.send({ type: 'marker_create', name }), name)
    await expect
        .poll(() =>
            page.evaluate(
                (name) =>
                    window
                        .__ratataTest!.getState()
                        .snapshot?.automation?.markers.some((marker) => marker.name === name),
                name
            )
        )
        .toBe(true)
}

async function readStorage(page: Page, chestId: string, material: ItemId = 'stone') {
    return page.evaluate(
        async ({ chestId, material }) => {
            const api = window.__ratataTest!
            const result = await api.act(
                { type: 'open_chest', chestId },
                { until: { type: 'chest', chestId } }
            )
            if (result.status !== 'condition_met') throw new Error(result.reason)
            const { snapshot, player } = api.getState()
            const stored = snapshot!
                .chest!.items.filter(({ itemId }) => itemId === material)
                .reduce((sum, item) => sum + (item.quantity ?? 1), 0)
            await api.act(
                { type: 'close_chest', chestId },
                { until: { type: 'chest', chestId: null } }
            )
            return {
                stored,
                carried: player!.inventory
                    .filter(({ itemId }) => itemId === material)
                    .map(({ instanceId }) => instanceId),
            }
        },
        { chestId, material }
    )
}

async function startSavedMinerTemplate(
    page: Page,
    resource: 'stone' | 'iron_ore',
    workMarker: string
): Promise<string> {
    await page.locator('.hotbar-menu').click()
    await page
        .getByRole('dialog', { name: 'Игровое меню', exact: true })
        .getByRole('button', { name: 'Сценарии', exact: true })
        .click()
    const editor = page.getByRole('dialog', { name: 'Сценарии', exact: true })
    await editor.getByRole('button', { name: 'Готовые сценарии' }).click()
    await editor.getByRole('combobox', { name: 'Шаблон', exact: true }).selectOption('miner')
    const resources = editor.getByRole('combobox', { name: 'Ресурс', exact: true })
    await expect(resources).toHaveValue('stone')
    await resources.selectOption(resource)
    const amount = editor.getByRole('combobox', { name: 'Сколько добывать' })
    await expect(amount).toHaveValue('depleted')
    if (resource === 'iron_ore') {
        await amount.selectOption('count')
        await editor.getByRole('spinbutton', { name: 'Количество' }).fill('1')
    }
    await editor.getByRole('combobox', { name: 'Метка работы' }).selectOption({ label: workMarker })
    await editor
        .getByRole('combobox', { name: 'Метка склада' })
        .selectOption({ label: '1 · Склад каменщика' })
    await editor.getByRole('button', { name: 'Создать копию' }).click()
    const name = resource === 'stone' ? 'Сценарий добычи камня' : 'Сценарий добычи руды'
    await editor.getByLabel('Название сценария', { exact: true }).fill(name)
    await editor.getByRole('combobox', { name: 'Повторение', exact: true }).selectOption('once')
    await editor.getByRole('button', { name: 'Сохранить', exact: true }).click()
    const saved = await page.waitForFunction(
        (name) =>
            window
                .__ratataTest!.getState()
                .snapshot?.automation?.scenarios.find((scenario) => scenario.name === name),
        name
    )
    const definition = await saved.jsonValue()
    expect(definition.main[1]).toMatchObject({
        kind: 'gather',
        resource,
        amount: resource === 'stone' ? 'depleted' : 1,
    })
    await editor.getByRole('button', { name: 'Запустить', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(editor).toBeHidden()
    return definition.id
}
