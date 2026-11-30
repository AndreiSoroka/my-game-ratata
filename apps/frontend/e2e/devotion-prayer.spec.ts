import { type CharacterControlSnapshot, healthNeedsRestoration } from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import { joinSocial } from './social-helpers'

for (const mobile of [false, true]) {
    test(`prays without a target using the keyboard (${mobile ? 'mobile' : 'desktop'})`, async ({
        page,
    }, info) => {
        await page.setViewportSize(
            mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }
        )
        await page.goto('/?test=1')
        await page.waitForFunction(() => Boolean(window.__ratataTest))
        await page.evaluate(
            async (name) => window.__ratataTest!.join(name, 'cleric'),
            `prayer-${info.project.name}-${mobile}`
        )
        await expect(page.locator('canvas[data-game-canvas=true]')).toBeVisible()
        await page.keyboard.press('KeyQ')
        await page.keyboard.press('Shift+Digit1')
        await expect(page.getByRole('dialog', { name: 'Назначить слот 1' })).toBeVisible()
        await page.keyboard.press('Enter')
        const slot = page.getByLabel('Быстрые действия').getByRole('button', { name: /^1:/ })
        await expect(slot).toHaveAccessibleName(/1: Молитва/)
        await expect(slot).toHaveAccessibleDescription('Помолиться · 0 MP · Без эффекта')
        await expect(page.locator('.prayer-preview')).toHaveCount(0)

        const before = await page.evaluate(() => window.__ratataTest!.getState().player!)
        await page.keyboard.press('Digit1')
        await expect
            .poll(() =>
                page.evaluate(
                    () => window.__ratataTest!.getState().player?.abilities?.cooldowns.pray
                )
            )
            .toBeGreaterThan(0)
        await expect(slot.locator('.hotbar-cooldown')).toBeVisible()
        const after = await page.evaluate(() => window.__ratataTest!.getState().player!)
        expect(after.health).toEqual(before.health)
        expect(after.resources.mana.kind).toBe('percent')
        expect(after.resourceChecks?.prayers.pray.devotion).toBe('ready')
        expect(after.position).toEqual(before.position)
        expect(after.progression?.masteries).toEqual(before.progression?.masteries)
        expect(
            await page.evaluate(
                (id) =>
                    window.__ratataGameDebug?.prayerAreas?.().some((area) => area.actorId === id),
                after.id
            )
        ).toBe(false)
        await expect(
            page.getByText('Нет подходящей цели для молитвы.', { exact: true })
        ).toHaveCount(0)
    })
}

test('keeps repeating prayer while healthy, then casts on a new wound and stops on movement', async ({
    page,
    browser,
}, info) => {
    test.setTimeout(60_000)
    const peer = await browser.newContext()
    try {
        const attacker = await peer.newPage()
        const clericId = await joinCleric(page, `repeat-cleric-${info.workerIndex}`)
        await joinSocial(attacker, `repeat-attacker-${info.workerIndex}`)
        await approachCleric(attacker, clericId)
        await page.bringToFront()
        await page.locator('canvas[data-game-canvas=true]').focus()

        await page.getByRole('button', { name: /^2: Молитва/u }).dblclick()
        const control = () => currentControl(page)
        await expect.poll(control).toMatchObject({
            action: { kind: 'prayer', abilityId: 'pray', targeting: { mode: 'triage' } },
            waiting: 'target',
        })
        await expect(page.getByText(/Ждём подходящую цель/u)).toBeVisible()

        await page.locator('canvas[data-game-canvas=true]').focus()
        await page.keyboard.press('KeyQ')
        await expect.poll(control).toMatchObject({
            action: { targeting: { preferredTargetId: clericId } },
            waiting: 'target',
        })

        await woundCleric(attacker, page, clericId)
        await expect.poll(() => castingTarget(page)).toBe(clericId)
        await expect.poll(control, { timeout: 20_000 }).toMatchObject({
            action: { targeting: { preferredTargetId: clericId } },
            waiting: 'target',
        })

        await page.keyboard.press('KeyW')
        await expect.poll(control).toMatchObject({ mode: 'none' })
    } finally {
        await peer.close()
    }
})

async function joinCleric(page: Page, nickname: string): Promise<string> {
    await page.goto('/?test=1')
    await page.waitForFunction(() => Boolean(window.__ratataTest))
    await page.evaluate((name) => window.__ratataTest!.join(name, 'cleric'), nickname)
    await expect(page.locator('canvas[data-game-canvas=true]')).toBeVisible()
    return page.evaluate(() => window.__ratataTest!.getState().localPlayerId!)
}

async function approachCleric(attacker: Page, clericId: string): Promise<void> {
    const result = await attacker.evaluate((id) => {
        const api = window.__ratataTest!
        return api.navigate({ targetKey: `character:${id}` }, { tolerance: 8, timeoutMs: 15_000 })
    }, clericId)
    expect(result.status).toBe('arrived')
    await attacker.evaluate((id) => {
        window.__ratataTest!.send({ type: 'set_personal_hostility', targetId: id, hostile: true })
    }, clericId)
    await expect
        .poll(() =>
            attacker.evaluate(
                (id) =>
                    window
                        .__ratataTest!.getState()
                        .snapshot?.characters.find((actor) => actor.id === id)?.personalHostile,
                clericId
            )
        )
        .toBe(true)
}

async function woundCleric(attacker: Page, cleric: Page, targetId: string): Promise<void> {
    await expect
        .poll(
            async () => {
                const health = await cleric.evaluate(
                    () => window.__ratataTest!.getState().player!.health
                )
                if (healthNeedsRestoration(health)) return true
                await attacker.evaluate((id) => {
                    window.__ratataTest!.send({ type: 'attack', targetId: id })
                }, targetId)
                return false
            },
            { intervals: [750], timeout: 8000 }
        )
        .toBe(true)
}

function currentControl(page: Page): Promise<CharacterControlSnapshot | undefined> {
    return page.evaluate(() => window.__ratataTest!.getState().player?.control)
}

function castingTarget(page: Page): Promise<string | undefined> {
    return page.evaluate(() => window.__ratataTest!.getState().player?.abilities?.casting?.targetId)
}
