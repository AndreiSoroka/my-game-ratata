import {
    CENTER_LOCATION_ID,
    type HeroClass,
    readTrainingMapData,
    type Vector2,
} from '@my-game-ratata/contracts'
import { expect, type Locator, type Page } from '@playwright/test'

import { selectedWorldTarget } from './world-target-ui'

export const areaId = 'map-2-2:training:yard-1'
export const dummyId = 'map-2-2:training:dummy-1'

export async function pressSlot(canvas: Locator, slot: '1' | '2', count: 2 | 3): Promise<void> {
    await canvas.focus()
    // Keep rapid taps in one browser task so runner latency cannot exceed the repeat window.
    await canvas.evaluate(
        (element, { slot, count }) => {
            const key = { code: `Digit${slot}`, key: slot, bubbles: true, cancelable: true }
            for (let press = 0; press < count; press += 1) {
                element.dispatchEvent(new KeyboardEvent('keydown', key))
                element.dispatchEvent(new KeyboardEvent('keyup', key))
            }
        },
        { slot, count }
    )
}

export async function waitForAttackIdle(page: Page): Promise<void> {
    await page.waitForFunction(() => {
        const player = window.__ratataTest!.getState().player
        return player?.control?.mode === 'none' && player.cooldowns.attackMsLeft === 0
    })
}

export async function waitForTrainingFrame(page: Page, position: Vector2): Promise<void> {
    await page.waitForFunction(
        ({ position, dummyId }) => {
            const owner = window.__ratataGameDebug?.lastDrawnOwnerPose?.()?.position
            return (
                owner &&
                Math.hypot(owner.x - position.x, owner.y - position.y) <= 3 &&
                window
                    .__ratataTest!.observe()
                    .targets.some(({ key }) => key === `character:${dummyId}`)
            )
        },
        { position, dummyId }
    )
}

export async function joinTrainingGround(
    page: Page,
    name: string,
    heroClass: HeroClass = 'ranger'
) {
    await page.goto('/?test=1')
    await page.waitForFunction(() => Boolean(window.__ratataTest))
    await page.addStyleTag({ content: '.test-panel { display: none !important }' })
    const cityMap = page.waitForResponse((response) => {
        const path = new URL(response.url()).pathname
        return path.startsWith('/world/maps/') && path.endsWith(`/${CENTER_LOCATION_ID}.json`)
    })
    await page.evaluate(({ name, heroClass }) => window.__ratataTest!.join(name, heroClass), {
        name,
        heroClass,
    })
    await expect(page.locator('canvas[data-game-canvas=true]')).toBeVisible()
    const map = (await (await cityMap).json()) as Parameters<typeof readTrainingMapData>[0]
    const training = readTrainingMapData(map, CENTER_LOCATION_ID)
    const area = training.areas.find((candidate) => candidate.id === areaId)!
    const dummy = training.targets.find((candidate) => candidate.id === dummyId)!
    // The yard's west entrance is aligned with the dummy. A diagonal inside
    // the pen reaches the expanded close shot zone from beyond the usual width.
    return {
        inside: { x: dummy.position.x - map.tilewidth * 3.5, y: dummy.position.y },
        closeDiagonal: {
            x: dummy.position.x - map.tilewidth * 0.8,
            y: dummy.position.y - map.tileheight * 0.8,
        },
        outside: { x: area.bounds.x - map.tilewidth / 2, y: dummy.position.y },
        lateralOffset: map.tileheight * 2.5,
    }
}

export async function selectTrainingTarget(page: Page): Promise<void> {
    const selected = selectedWorldTarget(page)
    const targetCount = await page.evaluate(() => window.__ratataTest!.observe().targets.length)
    for (let count = 0; count <= targetCount; count += 1) {
        await page.keyboard.press('Tab')
        if ((await selected.getAttribute('data-selected-target-key')) === `character:${dummyId}`)
            return
    }
}

export async function navigate(page: Page, position: { x: number; y: number }): Promise<void> {
    const outcome = await page.evaluate(
        (position) => window.__ratataTest!.navigate(position, { timeoutMs: 25_000, tolerance: 1 }),
        position
    )
    expect(outcome.status, JSON.stringify(outcome)).toBe('arrived')
}

export async function dummyState(page: Page) {
    return page.evaluate((id) => {
        const target = window
            .__ratataTest!.getState()
            .snapshot!.characters.find((actor) => actor.id === id)!
        return { position: target.position, alive: target.alive, health: target.health }
    }, dummyId)
}
