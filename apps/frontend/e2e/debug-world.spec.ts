import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    type GameEventPayload,
    HERB_ITEM_IDS,
    HERB_KINDS,
    HERBALIST_MERCHANT_ID,
    type ServerMessage,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import { WorldMaps } from '../../backend/src/game/worldMaps'
import { exerciseDebugBellAndMerchant } from './debug-world-merchant'
import {
    cross,
    type DungeonMap,
    expectViewportFor,
    mapObjects,
    openDungeonContainer,
    property,
} from './dungeon-navigation'
import { joinSocial, socialMenu } from './social-helpers'
import { walkTo } from './world-navigation'

test('shares the debug surface and completes the Bell using the free shop', async ({
    browser,
    page,
}) => {
    test.setTimeout(180_000)
    const playerId = await joinSocial(page, 'debug-shopper')
    await expectViewportFor(page, CENTER_LOCATION_ID)
    const map = await debugMap(page)
    expect(map).toMatchObject({ width: 50, height: 50 })
    expect(await page.evaluate(() => window.__ratataTest!.observe().exits)).toEqual([])

    const peer = await browser.newContext()
    try {
        const observer = await peer.newPage()
        await joinSocial(observer, 'debug-observer')
        await expectViewportFor(observer, CENTER_LOCATION_ID)
        const seesShopper = () =>
            observer.evaluate(
                (id) =>
                    window
                        .__ratataTest!.getState()
                        .snapshot?.characters.some((npc) => npc.id === id),
                playerId
            )
        await expect.poll(seesShopper).toBe(true)
    } finally {
        await peer.close()
    }
    await exerciseDebugBellAndMerchant(page)
})

test('walks to the open corner and stays on the debug map', async ({ page }) => {
    await joinSocial(page, 'debug-boundary')
    await expectViewportFor(page, CENTER_LOCATION_ID)
    const corner = { x: 792, y: 792 }
    await walkTo(page, corner, 1)
    await page.evaluate(() => window.__ratataTest!.moveFor({ x: 1, y: 1 }, 650))
    const state = await page.evaluate(() => {
        const { player, location } = window.__ratataTest!.getState()
        return { position: player?.position, locationId: location?.id }
    })
    expect(state).toEqual({ position: corner, locationId: CENTER_LOCATION_ID })
})

test('collects four kinds, learns from Zlata and harvests after regrowth', async ({ page }) => {
    await joinSocial(page, 'debug-herbalist')
    const world = new WorldMaps({ profile: 'debug', seed: 'ratata-debug' })
    const plants = world.adventureData().resourceNodes ?? []
    expect(plants).toHaveLength(32)
    const samples = HERB_KINDS.map((kind) => {
        const matching = plants.filter(({ herbKind }) => herbKind === kind)
        expect(matching).toHaveLength(8)
        return matching[0]!
    })
    for (const [index, node] of samples.entries()) {
        await walkTo(page, node.position, 6)
        const result = await page.evaluate(
            async ({ nodeId, atLeast }) => {
                const api = window.__ratataTest!
                const result = await api.act(
                    { type: 'auto_action', action: { kind: 'gather', nodeId } },
                    { until: { type: 'inventory', itemId: 'unknown_herb', atLeast } }
                )
                api.stop()
                return result.status
            },
            { nodeId: node.id, atLeast: index + 1 }
        )
        expect(result).toBe('condition_met')
    }

    await walkTo(page, { x: 344, y: 104 }, 20)
    await socialMenu(page, HERBALIST_MERCHANT_ID, /^Объяснить травы$/u)
    await page
        .getByRole('dialog', { name: /^Разговор:/u })
        .getByRole('button', { name: 'Да', exact: true })
        .click()
    const sample = samples[0]!
    const itemId = HERB_ITEM_IDS[sample.herbKind!]
    await walkTo(page, sample.position, 6)
    await expect
        .poll(
            () =>
                page.evaluate(
                    (id) =>
                        window.__ratataTest!.observe().targets.find((target) => target.id === id)
                            ?.name,
                    sample.id
                ),
            { timeout: 12_000 }
        )
        .toBe('Лечебные травы')
    const repeated = await page.evaluate(
        ({ nodeId, itemId }) =>
            window.__ratataTest!.act(
                { type: 'gather', nodeId },
                { until: { type: 'inventory', itemId, atLeast: 2 } }
            ),
        { nodeId: sample.id, itemId }
    )
    expect(repeated.status, repeated.reason).toBe('condition_met')
})

for (const [depth, floors] of [
    ['shallow', 1],
    ['deep', 2],
    ['deepest', 3],
] as const) {
    test(`reaches and opens the ${depth} cave's marked secret and returns`, async ({ page }) => {
        await joinSocial(page, `debug-cave-${depth}`)
        const firstId = `dungeon-debug-${depth}`
        const route = [
            firstId,
            ...Array.from(
                { length: floors - 1 },
                (_, index) => `${firstId}-floor-${String(index + 2)}`
            ),
        ]
        for (const destination of route) {
            await crossDebugPassage(page, destination)
        }
        const floorId = route.at(-1)!
        const secretId = `${floorId}:secret`
        const chestId = `${secretId}:chest`
        const map = await debugMap(page)
        expect(map.layers.some(({ name }) => name === 'Dungeon secrets')).toBe(false)
        expect(
            mapObjects(map, 'World interactions').some(
                (sign) => property(sign, 'text') === 'Тут скрытый проход'
            )
        ).toBe(true)
        await walkTo(page, { x: 280, y: 248 }, 1)
        await walkTo(page, { x: 280, y: 231 }, 1)
        await expect
            .poll(() => page.evaluate(() => window.__ratataTest!.getState().snapshot?.dungeonDraft))
            .toBe(true)
        const hotbar = page.locator('.hotbar')
        const signKey = `world:${floorId}:secret-sign`
        await expect(hotbar).toHaveAttribute('data-focused-target-key', signKey)
        await attackFromHotbar(page, depth === 'shallow')
        await expect
            .poll(() =>
                page.evaluate(
                    (id) =>
                        window
                            .__ratataTest!.getState()
                            .snapshot?.dungeonReveals?.some((secret) => secret.id === id),
                    secretId
                )
            )
            .toBe(true)
        await expect(hotbar).toHaveAttribute('data-focused-target-key', signKey)
        await walkTo(page, { x: 280, y: 168 }, 1)
        const chest = await openDungeonContainer(page, chestId)
        expect(chest.items.map(({ itemId }) => itemId)).toEqual([
            'food',
            'torch',
            expect.stringMatching(/^(lantern|boots|scrap|simple_sword)$/u),
        ])
        for (const destination of [...route.slice(0, -1).reverse(), CENTER_LOCATION_ID]) {
            await crossDebugPassage(page, destination)
        }
    })
}

test('opens the combat pen and fights an ordinary hostile skeleton', async ({ page }) => {
    const events = recordEvents(page)
    const playerId = await joinSocial(page, 'debug-fighter')
    const gateId = 'debug:combat-gate'
    const gateState = () =>
        page.evaluate(
            (id) =>
                window
                    .__ratataTest!.getState()
                    .snapshot?.adventure?.worldObjects?.find((object) => object.id === id)?.door
                    ?.state,
            gateId
        )
    await walkTo(page, { x: 136, y: 264 }, 3)
    await expect.poll(gateState).toBe('closed')
    await page.evaluate(
        (objectId) =>
            window.__ratataTest!.send({ type: 'world_interact', objectId, doorAction: 'open' }),
        gateId
    )
    await expect.poll(gateState).toBe('open')
    await walkTo(page, { x: 136, y: 216 }, 4)
    const enemy = await page.waitForFunction(() =>
        window
            .__ratataTest!.getState()
            .snapshot?.characters.find(
                (actor) =>
                    actor.id.startsWith('mob_skeleton_1_debug_') && actor.relationship === 'hostile'
            )
    )
    const { id } = (await enemy.jsonValue())!
    await page.evaluate(
        (targetId) => window.__ratataTest!.send({ type: 'auto_attack', targetId }),
        id
    )
    await expect
        .poll(
            () =>
                events.some(
                    (event) =>
                        event.kind === 'damage' &&
                        ((event.actorId === playerId &&
                            event.targetId?.startsWith('mob_skeleton_1_debug_') === true) ||
                            (event.targetId === playerId &&
                                event.actorId?.startsWith('mob_skeleton_1_debug_') === true))
                ),
            { timeout: 15_000 }
        )
        .toBe(true)
})

async function attackFromHotbar(page: Page, keyboard: boolean): Promise<void> {
    if (keyboard) {
        await page.locator('canvas[data-game-canvas=true]').focus()
        await page.keyboard.press('Digit1')
        return
    }
    await page.getByRole('button', { name: /^1: Удар ножом/ }).click()
}

async function crossDebugPassage(page: Page, destination: string): Promise<void> {
    const door = mapObjects(await debugMap(page), 'Dungeon passages').find(
        (object) => property(object, 'destinationLocationId') === destination
    )
    assert(door, `Authored passage to ${destination}`)
    await cross(page, door)
    await expectViewportFor(page, destination)
}

async function debugMap(page: Page): Promise<DungeonMap> {
    const asset = await page.evaluate(() => window.__ratataTest!.getState().location!.map.asset.url)
    const host = new URL(page.url()).hostname
    const port = process.env['E2E_BACKEND_PORT'] ?? '3000'
    const response = await page.request.get(`http://${host}:${port}${asset}`)
    expect(response.ok()).toBe(true)
    return (await response.json()) as DungeonMap
}

function recordEvents(page: Page): GameEventPayload[] {
    const events: GameEventPayload[] = []
    page.on('websocket', (socket) => {
        if (new URL(socket.url()).pathname !== '/ws') return
        socket.on('framereceived', ({ payload }) => {
            const message = JSON.parse(String(payload)) as ServerMessage
            if (message.type === 'event') events.push(message.event)
        })
    })
    return events
}
