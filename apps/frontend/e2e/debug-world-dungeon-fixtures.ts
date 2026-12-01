import { DEBUG_MERCHANT_ID, type GameEventPayload } from '@my-game-ratata/contracts'
import { expect, type Page } from '@playwright/test'

import { type DungeonMap, mapObjects, property } from './dungeon-navigation'
import { walkTo } from './world-navigation'

export async function exerciseDungeonWallFixtures(page: Page, map: DungeonMap): Promise<void> {
    const objects = mapObjects(map, 'World interactions')
    const torch = objects.find((object) => object.type === 'wall_torch')!
    const spring = objects.find((object) => property(object, 'waterSource') === 'spring')!
    expect(torch).toBeDefined()
    expect(spring).toBeDefined()
    await walkTo(page, { x: torch.x + 8, y: torch.y + 46 }, 1)
    await walkTo(page, { x: torch.x + 8, y: torch.y + 29 }, 1)
    await page.locator('canvas[data-game-canvas=true]').focus()
    await page.keyboard.press('f')
    await expect
        .poll(() => page.evaluate(() => window.__ratataTest!.getState().player?.lightSource))
        .toBe('torch')
    const torchId = property(torch, 'interactionId')
    await expect
        .poll(() =>
            page.evaluate(
                (id) =>
                    window
                        .__ratataTest!.getState()
                        .snapshot?.adventure?.worldObjects?.find((object) => object.id === id)
                        ?.depleted,
                torchId
            )
        )
        .toBe(true)

    await walkTo(page, { x: spring.x + 8, y: spring.y + 29 }, 1)
    await page.evaluate(
        (id) => window.__ratataTest!.send({ type: 'world_interact', objectId: id }),
        String(property(spring, 'interactionId'))
    )
}

export async function captureDungeonAudio(page: Page): Promise<void> {
    await page.addInitScript(() => {
        const tracks: Array<{ duration: number; playing: boolean }> = []
        Object.defineProperty(window, 'dungeonAudioTracks', { value: tracks })
        const start = AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start = function (...args) {
            const duration = this.buffer?.duration ?? 0
            if ((duration > 4.18 && duration < 4.23) || (duration > 9.95 && duration < 10.05)) {
                const track = { duration, playing: true }
                tracks.push(track)
                this.addEventListener('ended', () => (track.playing = false), { once: true })
            }
            return start.apply(this, args)
        }
    })
}

export function playingDungeonAudio(page: Page, duration: number): Promise<number> {
    return page.evaluate((expected) => {
        const { dungeonAudioTracks } = window as Window & {
            dungeonAudioTracks: Array<{ duration: number; playing: boolean }>
        }
        return dungeonAudioTracks.filter(
            (track) => Math.abs(track.duration - expected) < 0.05 && track.playing
        ).length
    }, duration)
}

export async function prepareSpringSlimeFight(page: Page, hasSpringSlime: boolean): Promise<void> {
    if (!hasSpringSlime) return
    await walkTo(page, { x: 184, y: 120 }, 12)
    await page.evaluate((npcId) => {
        window.__ratataTest!.send({
            type: 'market_trade',
            npcId,
            requestId: 'spring-slime-sword',
            expectedTotal: 0,
            side: 'buy',
            quantity: 1,
            itemId: 'simple_sword',
        })
    }, DEBUG_MERCHANT_ID)
    const sword = await page.waitForFunction(
        () =>
            window
                .__ratataTest!.getState()
                .player?.inventory.find((item) => item.itemId === 'simple_sword')?.instanceId
    )
    await page.evaluate(
        (itemInstanceId) =>
            window.__ratataTest!.send({
                type: 'inventory_action',
                action: 'equip',
                itemInstanceId: itemInstanceId!,
            }),
        await sword.jsonValue()
    )
    await expect
        .poll(() =>
            page.evaluate(() => window.__ratataTest!.getState().player?.equipment.weapon?.itemId)
        )
        .toBe('simple_sword')
}

export async function stageMarkedSecret(
    page: Page,
    events: GameEventPayload[],
    hasSpringSlime: boolean
): Promise<void> {
    const south = { x: 280, y: 248 }
    await walkTo(page, south, 1)
    if (hasSpringSlime) {
        await defeatSpringSlime(page, events)
        await walkTo(page, south, 1)
    }
    await walkTo(page, { x: 280, y: 231 }, 1)
}

async function defeatSpringSlime(page: Page, events: GameEventPayload[]): Promise<void> {
    const enemy = await page.waitForFunction(
        () =>
            window
                .__ratataTest!.getState()
                .snapshot?.characters.find(
                    (actor) =>
                        actor.archetype === 'slime' &&
                        actor.alive &&
                        actor.relationship === 'hostile'
                )?.id
    )
    const targetId = await enemy.jsonValue()
    if (targetId === undefined) throw new Error('Expected the spring slime to be visible')
    await expect
        .poll(
            async () => {
                if (events.some((event) => event.kind === 'death' && event.targetId === targetId))
                    return true
                return page.evaluate((id) => {
                    const api = window.__ratataTest!
                    const { player, snapshot } = api.getState()
                    const slime = snapshot?.characters.find((actor) => actor.id === id)
                    if (slime?.alive === false) return true
                    if (!player?.alive) throw new Error('The spring slime defeated the player')
                    if (
                        slime &&
                        player.cooldowns.stunMsLeft === 0 &&
                        player.control?.mode === 'none'
                    )
                        api.send({ type: 'auto_action', action: { kind: 'attack', targetId: id } })
                    return false
                }, targetId)
            },
            { timeout: 35_000, intervals: [150] }
        )
        .toBe(true)
}
