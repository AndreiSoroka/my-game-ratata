import { expect, test } from '@playwright/test'

import { captureInitialSnapshot, walkTo } from './world-navigation'

const kaplyaId = 'npc_magic_slime_1'

test('Kaplya follows a player to forage and exposes the server meal timer on the game scene', async ({
    page,
}, testInfo) => {
    test.setTimeout(100_000)
    const initial = captureInitialSnapshot(page)
    await page.goto('/?test=1')
    await page.waitForFunction(() => Boolean(window.__ratataTest))
    await page.evaluate(() => window.__ratataTest!.join('Следопыт Капли', 'vanguard'))
    const canvas = page.locator('canvas[data-game-canvas=true]')
    await expect(canvas).toBeVisible()
    const world = initial()!
    const kaplya = world.characters.find(({ id }) => id === kaplyaId)!
    expect(kaplya).toBeDefined()
    const plants = world.adventure!.resourceNodes.filter(
        ({ kind, remaining }) => kind === 'herbs' && remaining > 0
    )
    const separation = ({ x, y }: { x: number; y: number }) =>
        Math.hypot(x - kaplya.position.x, y - kaplya.position.y)
    const plant = plants.sort((a, b) => separation(a.position) - separation(b.position))[0]!
    await walkTo(page, kaplya.position, 20)
    await page.evaluate((targetId) => {
        window.__ratataTest!.send({ type: 'companion_request', request: 'follow', targetId })
    }, kaplyaId)
    await expect(page.getByRole('complementary', { name: 'История чата' })).toContainText(
        'Согласен идти вместе.'
    )
    await walkTo(page, plant.position, 6)
    const readFeeding = () =>
        page.evaluate(
            (id) =>
                window
                    .__ratataTest!.getState()
                    .snapshot?.characters.find((actor) => actor.id === id)?.feeding,
            kaplyaId
        )
    await expect.poll(readFeeding, { timeout: 15_000 }).toMatchObject({ kind: 'herb' })
    const meal = await readFeeding()
    expect(meal!.msLeft).toBeGreaterThan(0)
    expect(meal!.msLeft).toBeLessThanOrEqual(5_000)
    const frame = await page.evaluate(() => window.__ratataGameDebug?.captureFrame?.())
    expect(frame).toMatch(/^data:image\/png;base64,/u)
    await testInfo.attach('Kaplya eating on the game scene', {
        body: Buffer.from(frame!.split(',')[1]!, 'base64'),
        contentType: 'image/png',
    })
    await expect
        .poll(
            () =>
                page.evaluate(
                    () =>
                        window
                            .__ratataTest!.getState()
                            .snapshot?.adventure?.resourceNodes.filter(
                                (node) => node.kind === 'herbs'
                            ).length ?? Infinity
                ),
            { timeout: 12_000 }
        )
        .toBeLessThan(plants.length)
})
