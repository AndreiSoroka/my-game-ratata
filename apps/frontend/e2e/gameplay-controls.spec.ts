import {
    type CharacterSnapshot,
    type GameEventPayload,
    healthNeedsRestoration,
    healthPercent,
    type ServerMessage,
} from '@my-game-ratata/contracts'
import { expect, type Locator, type Page, test } from '@playwright/test'

import { selectSocialTarget } from './social-helpers'
import { selectedWorldTarget } from './world-target-ui'

test.describe('shared gameplay controls', () => {
    test.setTimeout(60_000)
    for (const mobile of [false, true]) {
        test(`rebinds default slots and casts with the keyboard (${mobile ? 'mobile' : 'desktop'})`, async ({
            page,
        }, info) => {
            await page.setViewportSize(
                mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }
            )
            await join(page, `keys-${info.workerIndex}-${mobile}`, 'arcanist')
            const hud = page.locator('.game-player-status')
            await expect(hud.locator('.hud-frame')).toBeVisible()
            await expect(hud.getByRole('list', { name: 'Эффекты игрока' })).toHaveCount(0)
            await expect(hud.getByText('Всё в порядке', { exact: true })).toHaveCount(0)
            const slots = page
                .getByLabel('Быстрые действия')
                .getByRole('button', { name: /^[1-4]:/ })
            await expect(slots).toHaveCount(4)
            await expect(slots.nth(0)).toHaveAccessibleName(/1: Удар ножом/)
            await expect(slots.nth(2)).toHaveAccessibleName(/3: Барьер/)
            await page.keyboard.press('Shift+Digit1')
            await expect(page.getByRole('dialog', { name: 'Назначить слот 1' })).toBeVisible()
            // Mage order: spark, barrier. WASD is handled by the picker.
            const position = await page.evaluate(
                () => window.__ratataTest?.getState().player?.position
            )
            await page.keyboard.press('KeyS')
            await page.keyboard.press('Enter')
            await expect(slots.nth(0)).toHaveAccessibleName(/1: Барьер/)
            expect(
                await page.evaluate(() => window.__ratataTest?.getState().player?.position)
            ).toEqual(position)
            await page.keyboard.press('Digit1')
            await expectPrivateBarrier(page)
            await expectDisclosedBarrier(hud, mobile)
            await expectSelfSelection(page, hud, mobile)
            await expect(slots.nth(0).locator('.hotbar-cooldown')).toBeVisible()
            await page.keyboard.press('Shift+Digit4')
            await page.keyboard.press('ArrowDown')
            await page.keyboard.press('ArrowDown')
            await page.keyboard.press('ArrowDown')
            await page.keyboard.press('Enter')
            await expect(slots.nth(3)).toHaveAccessibleName(/4: Яблоко/)
            const box = await page.getByLabel('Быстрые действия').boundingBox()
            expect(box?.x).toBeGreaterThanOrEqual(0)
            expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(mobile ? 390 : 1280)
        })
    }
})

test('forms a party, cancels follow on manual input and allows a deliberate hit on an ally', async ({
    browser,
}, info) => {
    test.setTimeout(60_000)
    const firstContext = await browser.newContext()
    const secondContext = await browser.newContext()
    const first = await firstContext.newPage()
    const second = await secondContext.newPage()
    const misses = observeMisses(first)
    try {
        await join(first, `party-a-${info.workerIndex}`, 'cleric')
        await join(second, `party-b-${info.workerIndex}`, 'vanguard')
        const firstId = await first.evaluate(() => window.__ratataTest!.getState().localPlayerId!)
        const secondId = await second.evaluate(() => window.__ratataTest!.getState().localPlayerId!)
        await first.evaluate(
            (targetId) => window.__ratataTest!.send({ type: 'party_invite', targetId }),
            secondId
        )
        await expect
            .poll(() =>
                second.evaluate(
                    () => window.__ratataTest!.getState().snapshot?.party?.invitations.length
                )
            )
            .toBe(1)
        await second.evaluate(
            (targetId) => window.__ratataTest!.send({ type: 'party_invite', targetId }),
            firstId
        )
        await expect
            .poll(() =>
                second.evaluate(
                    () => window.__ratataTest!.getState().snapshot?.party?.invitations.length
                )
            )
            .toBe(1)
        await second.evaluate(() => {
            const invitationId = window.__ratataTest!.getState().snapshot!.party!.invitations[0]!.id
            window.__ratataTest!.send({ type: 'party_answer', invitationId, accept: true })
        })
        const party = first.getByLabel('Мой отряд')
        await expect(party.getByRole('button', { pressed: false })).toHaveCount(2)
        await expect(first.getByRole('img', { name: 'Лидер', exact: true })).toHaveCount(1)
        await expect(party).not.toContainText('100%')
        await expect(party.locator('.party-member__health').first()).toHaveAttribute(
            'aria-valuenow',
            '100'
        )
        await first.evaluate(
            (targetId) => window.__ratataTest!.send({ type: 'follow', targetId }),
            secondId
        )
        await expect
            .poll(() => first.evaluate(() => window.__ratataTest!.getState().player?.control?.mode))
            .toBe('follow')
        await first.keyboard.press('KeyW')
        await expect
            .poll(() => first.evaluate(() => window.__ratataTest!.getState().player?.control?.mode))
            .toBe('none')
        await hitPartyMember(first, second, firstId, secondId, party, misses)
        await leaveParty(first)
    } finally {
        await firstContext.close()
        await secondContext.close()
    }
})

test('basic attack swings with self selected and hits after selecting a declared enemy', async ({
    page,
}, info) => {
    test.setTimeout(60_000)
    const resident = 'npc_merchant_1'
    const initiallyObserved = initialCharacter(page, resident)
    const misses = observeMisses(page)
    await join(page, `city-combat-${info.workerIndex}`, 'vanguard')
    const snapshot = () =>
        page.evaluate(
            (id) =>
                window
                    .__ratataTest!.getState()
                    .snapshot?.characters.find((actor) => actor.id === id),
            resident
        )
    const initial = initiallyObserved()
    expect(initial).toBeDefined()
    expect(
        await page.evaluate(
            (position) => window.__ratataTest!.navigate(position, { tolerance: 22 }),
            initial!.position
        )
    ).toMatchObject({ status: 'arrived' })
    await expect.poll(snapshot).toMatchObject({ id: resident, relationship: 'friendly' })
    const before = (await snapshot())!
    await page.locator('canvas[data-game-canvas=true]').focus()
    await selectSocialTarget(page, resident)
    await page.keyboard.press('KeyF')
    await page.getByRole('menuitem', { name: 'Объявить врагом', exact: true }).click()
    await expect.poll(snapshot).toMatchObject({ personalHostile: true })
    await page.evaluate((position) => {
        const api = window.__ratataTest!
        const player = api.getState().player!.position
        const dx = player.x - position.x
        const dy = player.y - position.y
        const away =
            Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) }
        return api.moveFor(away, 100)
    }, before.position)
    await page.locator('canvas[data-game-canvas=true]').focus()
    await page.keyboard.press('KeyQ')
    const playerId = await page.evaluate(() => window.__ratataTest!.getState().localPlayerId!)
    await expect(selectedWorldTarget(page)).toHaveAttribute(
        'data-selected-target-key',
        `character:${playerId}`
    )
    await page.keyboard.press('Digit1')
    await expectForwardMiss(page, playerId, playerId, misses)
    expect(healthPercent((await snapshot())!.health)).toBe(healthPercent(before.health))
    await page.keyboard.press('Escape')
    await expect(selectedWorldTarget(page)).toHaveCount(0)
    await page.keyboard.press('KeyE')
    await expect(selectedWorldTarget(page)).toHaveAttribute(
        'data-selected-target-key',
        `character:${resident}`
    )
    const targetPanel = page.getByRole('region', { name: 'Выбранная цель' })
    await expect(targetPanel).toHaveAttribute('data-target-key', `character:${resident}`)
    await expect(targetPanel).toHaveAttribute('data-selection-source', 'manual')
    await expect(targetPanel.getByRole('progressbar')).not.toHaveAttribute(
        'aria-valuetext',
        /\d+\/\d+/
    )
    await page.keyboard.press('Digit1')
    await expect
        .poll(async () => healthPercent((await snapshot())!.health), { timeout: 10_000 })
        .toBeLessThan(healthPercent(before.health))
    await page.keyboard.press('Escape')
    await expect(targetPanel).toHaveCount(0)
})

/** Retain a position the server initially disclosed before the moving camera narrows interest. */
function initialCharacter(page: Page, id: string): () => CharacterSnapshot | undefined {
    let observed: CharacterSnapshot | undefined
    page.on('websocket', (socket) => {
        if (new URL(socket.url()).pathname !== '/ws') return
        socket.on('framereceived', ({ payload }) => {
            const message = JSON.parse(String(payload)) as ServerMessage
            if (message.type === 'world_init')
                observed = message.snapshot.characters.find((character) => character.id === id)
        })
    })
    return () => observed
}

async function hitPartyMember(
    first: Page,
    second: Page,
    playerId: string,
    targetId: string,
    party: Locator,
    misses: GameEventPayload[]
) {
    await first.bringToFront()
    expect(
        await first.evaluate(
            (id) =>
                window.__ratataTest!.navigate(
                    { targetKey: `character:${id}` },
                    { tolerance: 24, timeoutMs: 15_000 }
                ),
            targetId
        )
    ).toMatchObject({ status: 'arrived' })
    const ally = party.getByRole('button', { name: /party-b-/u })
    await ally.click()
    await expect(selectedWorldTarget(first)).toHaveAttribute(
        'data-selected-target-key',
        `character:${targetId}`
    )
    const target = () =>
        first.evaluate(
            (id) =>
                window
                    .__ratataTest!.getState()
                    .snapshot?.characters.find((actor) => actor.id === id),
            targetId
        )
    await first.locator('canvas[data-game-canvas=true]').focus()
    expect(await target()).toMatchObject({ relationship: 'friendly' })
    await first.keyboard.press('Digit1')
    await expectForwardMiss(first, playerId, targetId, misses)
    expect(healthNeedsRestoration((await target())!.health)).toBe(false)
    await first.keyboard.press('KeyF')
    const declare = first.getByRole('menuitem', { name: 'Объявить врагом', exact: true })
    await expect(declare).toBeVisible()
    expect(await target()).toMatchObject({ relationship: 'friendly' })
    await declare.click()
    await expect.poll(target).toMatchObject({ personalHostile: true, relationship: 'hostile' })

    await first.keyboard.press('KeyF')
    await first.getByRole('menuitem', { name: 'Снять свою враждебность', exact: true }).click()
    await expect.poll(target).toMatchObject({ relationship: 'friendly' })
    await first.keyboard.press('KeyF')
    await declare.click()
    await expect.poll(target).toMatchObject({ personalHostile: true })

    const wounded = async () =>
        healthNeedsRestoration(
            await second.evaluate(() => window.__ratataTest!.getState().player!.health)
        )
    expect(await wounded()).toBe(false)
    await first.keyboard.press('Digit1')
    await first.keyboard.press('Digit1')
    await expect.poll(wounded, { timeout: 10_000 }).toBe(true)
    await first.keyboard.press('Escape')
    await expect(party.getByRole('button', { name: /party-b-/u })).toBeVisible()
}

function observeMisses(page: Page): GameEventPayload[] {
    const misses: GameEventPayload[] = []
    page.on('websocket', (socket) => {
        if (new URL(socket.url()).pathname !== '/ws') return
        socket.on('framereceived', ({ payload }) => {
            const message = JSON.parse(String(payload)) as ServerMessage
            if (message.type === 'event' && message.event.kind === 'miss')
                misses.push(message.event)
        })
    })
    return misses
}

async function expectForwardMiss(
    page: Page,
    actorId: string,
    selectedId: string,
    misses: GameEventPayload[]
): Promise<void> {
    await expect
        .poll(() => misses.find((event) => event.actorId === actorId))
        .toMatchObject({ kind: 'miss', hitQuality: 'miss' })
    expect(misses.find((event) => event.actorId === actorId)).not.toHaveProperty('targetId')
    await expect(selectedWorldTarget(page)).toHaveAttribute(
        'data-selected-target-key',
        `character:${selectedId}`
    )
    await page.waitForFunction(
        () => window.__ratataTest!.getState().player?.cooldowns.attackMsLeft === 0
    )
}

async function leaveParty(page: Page): Promise<void> {
    const party = page.getByLabel('Мой отряд')
    await party.getByRole('button', { name: 'Покинуть отряд', exact: true }).click()
    await expect(party).toHaveCount(0)
    await expect
        .poll(() => page.evaluate(() => window.__ratataTest!.getState().snapshot?.party?.partyId))
        .toBeNull()
}

async function expectDisclosedBarrier(hud: Locator, mobile: boolean): Promise<void> {
    const strip = hud.locator('.player-effects-strip')
    const effects = strip.getByRole('list', { name: 'Эффекты игрока' })
    const barrier = effects.getByRole('button', { name: /Магический барьер/ })
    const detail = strip.locator('[data-player-effect-detail]')
    await expect(barrier).toHaveAttribute('data-player-effect', 'barrier')
    await expect(barrier).toBeVisible()
    await expect(barrier).toHaveAttribute('aria-expanded', 'false')
    await expect(detail).toHaveCount(0)
    await barrier.press('Enter')
    await expect(barrier).toHaveAttribute('aria-expanded', 'true')
    await expect(detail).toContainText('Магический барьер')

    const frameBounds = (await hud.locator('.game-player-status__vitals').boundingBox())!
    const stripBounds = (await strip.boundingBox())!
    const stripRight = stripBounds.x + stripBounds.width
    if (mobile) {
        expect(stripBounds.y).toBeGreaterThanOrEqual(frameBounds.y + frameBounds.height)
        expect(stripRight).toBeCloseTo(frameBounds.x + frameBounds.width, 1)
    } else {
        expect(stripRight).toBeLessThanOrEqual(frameBounds.x)
        expect(stripBounds.y).toBeCloseTo(frameBounds.y, 1)
    }
}

async function expectSelfSelection(page: Page, hud: Locator, mobile: boolean): Promise<void> {
    const selfId = await page.evaluate(() => window.__ratataTest!.getState().localPlayerId)
    const selected = selectedWorldTarget(page)
    const target = hud.getByRole('region', { name: 'Выбранная цель' })
    const playerFrame = hud.locator('.game-player-status__vitals')
    await page.locator('canvas[data-game-canvas=true]').focus()
    await expect(target).toHaveCount(0)
    await page.keyboard.press('KeyQ')
    await expect(hud.locator('[data-player-effect-detail="barrier"]')).toBeVisible()
    await expect(selected).toHaveAttribute('data-selected-target-key', `character:${selfId}`)
    await expect(target).toHaveAttribute('data-target-key', `character:${selfId}`)
    await expect(target).toHaveAttribute('data-selection-source', 'manual')
    const targetBox = (await target.boundingBox())!
    const playerBox = (await playerFrame.boundingBox())!
    if (mobile) {
        expect(targetBox.y).toBeGreaterThanOrEqual(playerBox.y + playerBox.height)
    } else {
        expect(targetBox.x + targetBox.width).toBeLessThanOrEqual(playerBox.x)
    }
    await page.keyboard.press('KeyQ')
    await expect(selected).toHaveCount(0)
    await expect(target).toHaveCount(0)
}

async function expectPrivateBarrier(page: Page): Promise<void> {
    await expect
        .poll(() =>
            page.evaluate(
                () => window.__ratataTest?.getState().player?.abilities?.barrier?.expiresAt ?? 0
            )
        )
        .toBeGreaterThan(0)
    expect(
        await page.evaluate(() => window.__ratataTest!.getState().player?.abilities?.barrier)
    ).not.toHaveProperty('remaining')
}

async function join(page: Page, name: string, heroClass: 'arcanist' | 'cleric' | 'vanguard') {
    await page.goto('/?test=1')
    await page.waitForFunction(() => Boolean(window.__ratataTest))
    await page.evaluate(async ({ name, heroClass }) => window.__ratataTest!.join(name, heroClass), {
        name,
        heroClass,
    })
    await expect(page.locator('canvas[data-game-canvas=true]')).toBeVisible()
}
