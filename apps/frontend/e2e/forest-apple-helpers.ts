import type { Vector2, WorldSnapshot } from '@my-game-ratata/contracts'
import { errors, expect, type Page } from '@playwright/test'

import { borrowStarterApple, buyTestAxe, collapseTestControls } from './forest-work-helpers'
import { joinSocial } from './social-helpers'
import { captureInitialSnapshot } from './world-navigation'

export async function prepareForestAppleDrop(page: Page, other: Page) {
    const initial = captureInitialSnapshot(page)
    await page.bringToFront()
    await joinSocial(page, 'Apple grove woodcutter')
    await collapseTestControls(page)
    await buyTestAxe(page, initial())
    const helperInitial = captureInitialSnapshot(other)
    await other.bringToFront()
    const helperId = await joinSocial(other, 'Apple grove helper')
    const { instanceId: apple, position: chestPosition } = await borrowStarterApple(
        other,
        helperInitial()
    )
    const sample = await dropTestApple(other, apple)
    await takeLooseApple(other, sample.id)

    // Loose items scatter in eight directions. The observed prior drop gives the
    // next offset so ordinary movement can stage the apple in front of the cutter.
    const angle = (((Number(sample.id.split('_').at(-1)) + 1) % 8) * Math.PI) / 4
    const offset = { x: Math.cos(angle) * 18, y: Math.sin(angle) * 18 }
    await page.bringToFront()
    const { key, position, axis } = await faceTestTree(page, offset, initial())
    const destination = {
        x: position.x + axis.x * 3 - offset.x,
        y: position.y + axis.y * 3 - offset.y,
    }
    await stageAppleCarrier(other, destination, axis)
    return { apple, chestPosition, key, helperId, destination }
}

async function stageAppleCarrier(page: Page, destination: Vector2, axis: Vector2): Promise<void> {
    const map = await page.evaluate(() => window.__ratataTest!.getState().location!.map)
    for (const sideways of [32, -32, 0]) {
        const target = {
            x: Math.max(
                16,
                Math.min(map.worldWidth - 16, destination.x - axis.x * 56 + axis.y * sideways)
            ),
            y: Math.max(
                16,
                Math.min(map.worldHeight - 16, destination.y - axis.y * 56 - axis.x * sideways)
            ),
        }
        await page.evaluate(
            (target) => window.__ratataTest!.send({ type: 'move_to', target }),
            target
        )
        try {
            await page.waitForFunction(
                (target) => {
                    const { position } = window.__ratataTest!.getState().player!
                    return Math.hypot(position.x - target.x, position.y - target.y) <= 8
                },
                target,
                { polling: 100, timeout: 18_000 }
            )
            return
        } catch (error) {
            if (!(error instanceof errors.TimeoutError)) throw error
        }
    }
    throw new Error('No staging route for the apple carrier')
}

export async function dropForestApple(
    page: Page,
    other: Page,
    fixture: Awaited<ReturnType<typeof prepareForestAppleDrop>>
) {
    const { apple, key, helperId, destination } = fixture
    await other.evaluate(
        (target) => window.__ratataTest!.send({ type: 'move_to', target }),
        destination
    )
    await expect
        .poll(() =>
            page.evaluate(
                ({ helperId, destination }) => {
                    const helper = window
                        .__ratataTest!.getState()
                        .snapshot?.characters.find(({ id }) => id === helperId)
                    return helper
                        ? Math.hypot(
                              helper.position.x - destination.x,
                              helper.position.y - destination.y
                          )
                        : Infinity
                },
                { helperId, destination }
            )
        )
        .toBeLessThanOrEqual(4)
    const dropped = await dropTestApple(other, apple)
    await assertAppleCompetesForFocus(page, key, dropped.id)
    return dropped.id
}

async function dropTestApple(page: Page, itemInstanceId: string) {
    const prior = await page.evaluate(async (itemInstanceId) => {
        const api = window.__ratataTest!
        const ids = api.getState().snapshot!.items.map(({ id }) => id)
        await api.act({ type: 'inventory_action', action: 'drop', itemInstanceId })
        return ids
    }, itemInstanceId)
    const item = await page.waitForFunction(
        (prior) =>
            window
                .__ratataTest!.getState()
                .snapshot!.items.find(({ id, itemId }) => itemId === 'food' && !prior.includes(id)),
        prior,
        { polling: 100, timeout: 10_000 }
    )
    return item.jsonValue()
}

async function takeLooseApple(page: Page, worldItemId: string): Promise<void> {
    const result = await page.evaluate(
        (worldItemId) =>
            window.__ratataTest!.act(
                { type: 'pickup_item', worldItemId },
                { until: { type: 'inventory', itemId: 'food', atLeast: 1 } }
            ),
        worldItemId
    )
    expect(result.status, result.reason).toBe('condition_met')
}

async function faceTestTree(page: Page, offset: Vector2, initial: WorldSnapshot | undefined) {
    const resources = initial?.adventure?.resourceNodes ?? []
    return page.evaluate(
        async ({ offset, resources }) => {
            const api = window.__ratataTest!
            const start = api.getState().player!.position
            const axis =
                Math.abs(offset.x) >= Math.abs(offset.y)
                    ? { x: Math.sign(offset.x), y: 0 }
                    : { x: 0, y: Math.sign(offset.y) }
            const facingAxes = {
                up: { x: 0, y: -1 },
                down: { x: 0, y: 1 },
                left: { x: -1, y: 0 },
                right: { x: 1, y: 0 },
            }
            const trees = resources
                .filter(
                    (node) =>
                        node.source === 'tree' && node.remaining >= 2 && node.bounds !== undefined
                )
                .sort(
                    (a, b) =>
                        Math.hypot(a.position.x - start.x, a.position.y - start.y) -
                        Math.hypot(b.position.x - start.x, b.position.y - start.y)
                )
            const attempts: unknown[] = []
            for (const tree of trees.slice(0, 5)) {
                const bounds = tree.bounds!
                const point = {
                    x: bounds.x + bounds.width / 2 - axis.x * (bounds.width / 2 + 26),
                    y: bounds.y + bounds.height / 2 - axis.y * (bounds.height / 2 + 26),
                }
                const reached = await api.navigate(point, { timeoutMs: 22_000, tolerance: 6 })
                if (reached.status !== 'arrived') {
                    attempts.push({ tree: tree.id, point, reached })
                    continue
                }
                api.send({ type: 'move_input', axis })
                await new Promise((resolve) => setTimeout(resolve, 125))
                api.send({ type: 'release_input' })
                await api.waitFor({ type: 'tick', after: api.getState().snapshot!.tick + 1 })
                const key = `resource:${tree.id}`
                const { facing, position } = api.getState().player!
                const focus = document
                    .querySelector('.hotbar')
                    ?.getAttribute('data-focused-target-key')
                if (focus === key) return { key, axis: facingAxes[facing], position }
                attempts.push({ tree: tree.id, point, position, facing, focus })
            }
            throw new Error(`No tree suitable for a facing drop: ${JSON.stringify(attempts)}`)
        },
        { offset, resources }
    )
}

async function assertAppleCompetesForFocus(page: Page, key: string, id: string): Promise<void> {
    const fixture = await page.waitForFunction(
        ({ key, id }) => {
            const observation = window.__ratataTest!.observe()
            const apple = observation.targets.find((target) => target.key === `item:${id}`)
            const tree = observation.targets.find((target) => target.key === key)
            const player = observation.player
            if (!apple || !tree || !player) return
            const dx = apple.position.x - player.position.x
            const dy = apple.position.y - player.position.y
            const forward = { up: -dy, down: dy, left: -dx, right: dx }[player.facing]
            const sideways = Math.abs(player.facing === 'up' || player.facing === 'down' ? dx : dy)
            return {
                closer: apple.distance < tree.distance,
                facing: apple.distance <= 4 || (forward > 0 && sideways <= forward + 1),
                reachable: apple.actions.length > 0,
            }
        },
        { key, id }
    )
    expect(await fixture.jsonValue()).toEqual({ closer: true, facing: true, reachable: true })
}
