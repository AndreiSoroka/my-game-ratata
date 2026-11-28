import {
    ARTISAN_MINING_RULES,
    type GameEventPayload,
    type ServerMessage,
    type WorldSnapshot,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import { collapseTestControls } from './forest-work-helpers'
import { buyMiningPickaxe, reachMiningDeposit } from './mining-work-helpers'
import { joinSocial } from './social-helpers'
import { captureInitialSnapshot, walkTo } from './world-navigation'

test.use({ actionTimeout: 10_000 })

test('mines with a pickaxe and deposits only stone acquired by the saved miner scenario', async ({
    page,
}) => {
    test.setTimeout(300_000)
    await page.setViewportSize({ width: 1280, height: 800 })
    const initial = captureInitialSnapshot(page)
    const events = observeMiningEvents(page)
    const minerId = await joinSocial(page, 'Stone scenario mason')
    await collapseTestControls(page)
    const world = initial()!

    await test.step('Buy and equip a pickaxe with sale proceeds', () =>
        buyMiningPickaxe(page, world))

    const deposit = await reachMiningDeposit(page, world)
    const priorStone = await extractOneStone(page, deposit.id)
    const strikes = () => events.filter((event) => event.objectId === deposit.id)
    await expect
        .poll(() => strikes().map(({ amount }) => amount))
        .toEqual([...Array<number>(ARTISAN_MINING_RULES.baseStrikes - 1).fill(0), 1])
    await createMarker(page, 'Каменная залежь')
    const storage = await visitStorage(page, world)
    await createMarker(page, 'Склад каменщика')

    await test.step('Save and start the full-deposit template', () => startSavedMinerTemplate(page))

    const run = await page.waitForFunction(
        () => {
            const run = window.__ratataTest!.getState().snapshot?.automation?.run
            return run && run.status !== 'running' ? run : undefined
        },
        undefined,
        { timeout: 190_000 }
    )
    expect(await run.jsonValue()).toMatchObject({
        status: 'completed',
        results: Array.from({ length: 4 }, () => expect.objectContaining({ status: 'succeeded' })),
    })
    const mined = strikes()
    expect(mined.every(({ actorId }) => actorId === minerId)).toBe(true)
    expect(mined.filter(({ amount }) => amount === 1)).toHaveLength(deposit.remaining)
    const storageResult = await readStorage(page, storage.id)
    expect(storageResult.stored - storage.stored).toBe(deposit.remaining - 1)
    expect(storageResult.carried).toEqual([priorStone])
})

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

async function visitStorage(page: Page, world: WorldSnapshot) {
    const chest = world.chests.find(({ id }) => id === 'chest_forest_1')!
    await walkTo(page, chest.position, 22)
    const storage = await readStorage(page, chest.id)
    return { id: chest.id, stored: storage.stored }
}

async function readStorage(page: Page, chestId: string) {
    return page.evaluate(async (chestId) => {
        const api = window.__ratataTest!
        const result = await api.act(
            { type: 'open_chest', chestId },
            { until: { type: 'chest', chestId } }
        )
        if (result.status !== 'condition_met') throw new Error(result.reason)
        const { snapshot, player } = api.getState()
        const stored = snapshot!
            .chest!.items.filter(({ itemId }) => itemId === 'stone')
            .reduce((sum, item) => sum + (item.quantity ?? 1), 0)
        await api.act({ type: 'close_chest', chestId }, { until: { type: 'chest', chestId: null } })
        return {
            stored,
            carried: player!.inventory
                .filter(({ itemId }) => itemId === 'stone')
                .map(({ instanceId }) => instanceId),
        }
    }, chestId)
}

async function startSavedMinerTemplate(page: Page): Promise<void> {
    await page.locator('.hotbar-menu').click()
    await page
        .getByRole('dialog', { name: 'Игровое меню', exact: true })
        .getByRole('button', { name: 'Сценарии', exact: true })
        .click()
    const editor = page.getByRole('dialog', { name: 'Сценарии', exact: true })
    await editor.getByRole('button', { name: 'Готовые сценарии' }).click()
    await editor.getByRole('combobox', { name: 'Шаблон', exact: true }).selectOption('miner')
    await expect(editor.getByRole('combobox', { name: 'Сколько добывать' })).toHaveValue('depleted')
    await editor
        .getByRole('combobox', { name: 'Метка работы' })
        .selectOption({ label: '1 · Каменная залежь' })
    await editor
        .getByRole('combobox', { name: 'Метка склада' })
        .selectOption({ label: '2 · Склад каменщика' })
    await editor.getByRole('button', { name: 'Создать копию' }).click()
    await editor.getByRole('combobox', { name: 'Повторение', exact: true }).selectOption('once')
    await editor.getByRole('button', { name: 'Сохранить', exact: true }).click()
    await expect
        .poll(() =>
            page.evaluate(
                () => window.__ratataTest!.getState().snapshot?.automation?.scenarios[0]?.main[1]
            )
        )
        .toMatchObject({ kind: 'gather', resource: 'stone', amount: 'depleted' })
    await editor.getByRole('button', { name: 'Запустить', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(editor).toBeHidden()
}
