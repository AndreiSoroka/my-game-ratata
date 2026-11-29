import {
    type AdventureResourceNode,
    CENTER_LOCATION_ID,
    HERB_ITEM_IDS,
    HERB_KINDS,
    HERBALIST_MERCHANT_ID,
    type Vector2,
    type WorldDirection,
    worldLocationNeighbor,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import { WorldMaps } from '../../backend/src/game/worldMaps'
import { joinSocial, socialMenu } from './social-helpers'
import { captureInitialSnapshot, enterBuilding, walkTo } from './world-navigation'

test('learns from Zlata and reveals herbs only to the trained observer', async ({
    page,
    browser,
}) => {
    test.setTimeout(180_000)
    const initial = captureInitialSnapshot(page)
    await joinSocial(page, 'herb-learner')
    await page.addStyleTag({ content: '.test-panel { display: none !important }' })
    const plants = initial()!.adventure!.resourceNodes.filter(
        (node) => node.kind === 'herbs' && node.remaining > 0
    )
    expect(plants).toHaveLength(9)
    expect(plants.every((node) => node.herbKind === undefined)).toBe(true)
    const peer = await browser.newPage()
    try {
        await joinSocial(peer, 'herb-observer')
        const { count, samplePlant } = await gatherSamples(page, plants)
        await openBag(page)
        const bag = page.getByRole('dialog', { name: 'Инвентарь и снаряжение' })
        await expect(bag.getByRole('button', { name: 'Какая-то трава', exact: true })).toHaveCount(
            count
        )
        await page.keyboard.press('Escape')

        await enterBuilding(page, 'Дом травницы')
        const teacher = await page.evaluate(
            (id) =>
                window.__ratataTest!.getState().snapshot!.characters.find((npc) => npc.id === id),
            HERBALIST_MERCHANT_ID
        )
        expect(teacher?.interactions?.herbalismLesson).toBe(true)
        await walkTo(page, teacher!.position, 20)

        await socialMenu(page, HERBALIST_MERCHANT_ID, /^Объяснить травы$/u)
        const lesson = page.getByRole('dialog', { name: /^Разговор:/u })
        await expect(lesson.getByText('Вы готовы получить знания?')).toBeVisible()
        await lesson.getByRole('button', { name: 'Нет', exact: true }).click()
        await expect(lesson).toHaveCount(0)

        await socialMenu(page, HERBALIST_MERCHANT_ID, /^Шёпот:/u)
        const whisper = page.getByRole('dialog', { name: /^Шёпот:/u })
        const input = whisper.getByPlaceholder('Сообщение собеседнику')
        await input.fill('Объясни, пожалуйста, как различать травы.')
        await input.press('Enter')
        await expect(lesson.getByText('Вы готовы получить знания?')).toBeVisible()
        await expect(whisper).toBeHidden()
        await lesson.getByRole('button', { name: 'Да', exact: true }).click()
        await expect(lesson).toHaveCount(0)
        await expect(whisper).toBeVisible()
        await page.keyboard.press('Escape')

        await openBag(page)
        await expect(bag.getByRole('button', { name: 'Какая-то трава', exact: true })).toHaveCount(
            0
        )
        const knownStacks = await page.evaluate((itemIds) => {
            const inventory = window.__ratataTest!.getState().player!.inventory
            return inventory.filter((item) => itemIds.some((id) => id === item.itemId))
        }, Object.values(HERB_ITEM_IDS))
        expect(knownStacks).toHaveLength(4)
        expect(knownStacks.reduce((sum, { quantity }) => sum + (quantity ?? 1), 0)).toBe(count)
        await page.keyboard.press('Escape')

        await walkTo(page, samplePlant.position, 20)
        await walkTo(peer, samplePlant.position, 20)
        const viewedLabel = (viewer: Page) =>
            viewer.evaluate(
                (id) =>
                    window.__ratataTest!.observe().targets.find((target) => target.id === id)?.name,
                samplePlant.id
            )
        await expect
            .poll(() => viewedLabel(page))
            .toMatch(/^(Лечебные травы|Ядовитая трава|Простая трава|Магическая трава)$/u)
        await expect.poll(() => viewedLabel(peer)).toBe('Какая-то трава')
    } finally {
        await peer.close()
    }
})

async function openBag(page: Page): Promise<void> {
    await page.locator('canvas[data-game-canvas=true]').focus()
    await page.keyboard.press('KeyI')
}

async function gatherSamples(page: Page, plants: AdventureResourceNode[]) {
    // Compute fixture targets outside the browser. The player's view stays unidentified.
    const seed = process.env['GAME_WORLD_SEED'] ?? 'fortifications-browser-2026'
    const authored = new WorldMaps({ seed }).adventureData().resourceNodes!
    const city = authored.filter((node) => plants.some(({ id }) => id === node.id))
    expect(city.some((node) => node.herbKind === 'poisonous')).toBe(false)
    const samples = HERB_KINDS.filter((kind) => kind !== 'poisonous').map((kind) =>
        city.find(({ herbKind }) => herbKind === kind)!
    )
    const duplicate = city.find((node) => !samples.includes(node))!
    samples.push(duplicate)
    for (const [index, node] of samples.entries()) await gatherSample(page, node, index + 1)

    await travel(page, 'south')
    const forestId = worldLocationNeighbor(CENTER_LOCATION_ID, 'south')!.id
    const position = await page.evaluate(() => window.__ratataTest!.getState().player!.position)
    const distance = (point: Vector2) => Math.hypot(point.x - position.x, point.y - position.y)
    const poison = authored
        .filter((node) => node.locationId === forestId && node.herbKind === 'poisonous')
        .sort((a, b) => distance(a.position) - distance(b.position))[0]!
    const count = samples.length + 1
    await gatherSample(page, poison, count)
    await expect(page.getByRole('button', { name: /^Отравление · /u })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ядовитые травы в сумке' })).toBeVisible()
    await travel(page, 'north')
    const samplePlant = city.find((node) => !samples.includes(node))!
    return { count, samplePlant }
}

async function gatherSample(page: Page, plant: AdventureResourceNode, count: number) {
    await walkTo(page, plant.position, 20)
    const observed = await page.evaluate(
        (id) =>
            window
                .__ratataTest!.getState()
                .snapshot!.adventure!.resourceNodes.find((node) => node.id === id),
        plant.id
    )
    expect(observed?.kind).toBe('herbs')
    expect(observed?.herbKind).toBeUndefined()
    const result = await page.evaluate(
        async ({ nodeId, quantity }) => {
            const api = window.__ratataTest!
            const outcome = await api.act(
                { type: 'auto_action', action: { kind: 'gather', nodeId } },
                {
                    until: { type: 'inventory', itemId: 'unknown_herb', atLeast: quantity },
                    timeoutMs: 12_000,
                }
            )
            api.stop()
            return {
                status: outcome.status,
                plantStillVisible: api.observe().targets.some((target) => target.id === nodeId),
            }
        },
        { nodeId: plant.id, quantity: count }
    )
    expect(result).toEqual({ status: 'condition_met', plantStillVisible: false })
}

async function travel(page: Page, direction: WorldDirection) {
    const arrived = await page.evaluate(
        (edge) => window.__ratataTest!.travel(edge, { timeoutMs: 35_000 }),
        direction
    )
    expect(arrived.status, arrived.reason).toBe('arrived')
}
