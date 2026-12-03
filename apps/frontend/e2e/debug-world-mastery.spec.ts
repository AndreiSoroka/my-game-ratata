import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    type ConstellationId,
    constellationIds,
    formatMasteryExperience,
    masteryTotalExperience,
    type Vector2,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import { expectViewportFor } from './dungeon-navigation'
import { collapseTestControls } from './forest-work-helpers'
import { joinSocial } from './social-helpers'
import { captureInitialSnapshot, walkTo } from './world-navigation'
import { selectedWorldTarget } from './world-target-ui'

const stoneId = (id: ConstellationId) => `debug:mastery:${id}`
const canvasSelector = 'canvas[data-game-canvas=true]'

test('grants one constellation level per mastery stone activation', async ({ page }, testInfo) => {
    const initialSnapshot = captureInitialSnapshot(page)
    await joinSocial(page, `xp-stones-${testInfo.project.name.slice(0, 14)}`)
    await expectViewportFor(page, CENTER_LOCATION_ID)
    await collapseTestControls(page)
    const stones = initialSnapshot()?.adventure?.worldObjects?.filter(
        ({ kind }) => kind === 'mastery_stone'
    )
    assert(stones, 'The debug surface has mastery stones')
    expect(stones.map(({ id }) => id).sort()).toEqual(constellationIds.map(stoneId).sort())
    for (const id of constellationIds) {
        expect(
            stones.find((stone) => stone.id === stoneId(id))?.masteryStone?.constellationId
        ).toBe(id)
    }

    const blade = stones.find(({ id }) => id === stoneId('blade'))
    const slime = stones.find(({ id }) => id === stoneId('slime'))
    assert(blade && slime)
    const startingBlade = await masteryProgress(page, 'blade')
    const startingMagic = await masteryProgress(page, 'magic')
    const startingSlime = await masteryProgress(page, 'slime')
    assert(startingBlade && startingMagic)

    await approachStone(page, blade.position)
    await clickStone(page, blade.id)
    await expectNewLevel(page, 'blade', startingBlade.level + 1)
    await clickStone(page, blade.id)
    await expectNewLevel(page, 'blade', startingBlade.level + 2)

    await approachStone(page, slime.position)
    await selectStone(page, slime.id)
    await page.keyboard.press('KeyF')
    await expectNewLevel(page, 'slime', (startingSlime?.level ?? 0) + 1)
    expect(await masteryProgress(page, 'magic')).toEqual(startingMagic)
})

function masteryProgress(page: Page, id: ConstellationId) {
    return page.evaluate((id) => {
        const mastery = window
            .__ratataTest!.getState()
            .player?.progression?.masteries.find((entry) => entry.id === id)
        if (mastery === undefined) return undefined
        const { level, experience, totalExperience } = mastery
        return { level, experience, totalExperience }
    }, id)
}

async function expectNewLevel(page: Page, id: ConstellationId, level: number): Promise<void> {
    await expect
        .poll(() => masteryProgress(page, id))
        .toEqual({
            level,
            experience: '0',
            totalExperience: formatMasteryExperience(masteryTotalExperience(level)),
        })
    await expect(page.locator('.game-notice')).toContainText(
        new RegExp(`\\+\\d+(?:\\.\\d+)? XP, (?:уровень|level) ${String(level)}\\.`, 'u')
    )
}

async function approachStone(page: Page, position: Vector2): Promise<void> {
    await walkTo(page, { x: position.x, y: position.y + 16 }, 2)
}

async function clickStone(page: Page, id: string): Promise<void> {
    const target = await page.waitForFunction(
        ({ id, canvasSelector }) => {
            const stone = window.__ratataTest!.observe().targets.find((target) => target.id === id)
            const point = stone && window.__ratataTest!.worldToPage(stone.position)
            if (point && document.elementFromPoint(point.x, point.y)?.matches(canvasSelector)) {
                return point
            }
            return undefined
        },
        { id, canvasSelector },
        { timeout: 5000 }
    )
    const { x, y } = await target.jsonValue()
    if (await page.evaluate(() => navigator.maxTouchPoints > 0)) {
        await page.touchscreen.tap(x, y)
    } else {
        await page.mouse.click(x, y)
    }
}

async function selectStone(page: Page, id: string): Promise<void> {
    await page.locator(canvasSelector).focus()
    const key = `world:${id}`
    const hotbar = page.locator('.hotbar')
    const attempts = await page.evaluate(() => window.__ratataTest!.observe().targets.length + 1)
    for (let attempt = 0; attempt < attempts; attempt++) {
        if ((await hotbar.getAttribute('data-selected-target-key')) === key) break
        await page.keyboard.press('Tab')
    }
    await expect(selectedWorldTarget(page)).toHaveAttribute('data-selected-target-key', key)
}
