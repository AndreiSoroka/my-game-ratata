import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    type ServerMessage,
    WORLD_LOCATION_DEFINITIONS,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import {
    type DungeonFloorDefinition,
    generateDungeonFloors,
    generateDungeonRegion,
} from '../../../scripts/generate-dungeons.mjs'
import {
    currentPassage,
    expectAwayFromThreshold,
    expectViewportFor,
    playerLocation,
    property,
} from './dungeon-navigation'
import { crossDungeonPassage, generatedDungeonHazards } from './dungeon-route'
import { walkTo } from './world-navigation'

const branId = 'npc_veteran_1'
const seed = process.env['GAME_WORLD_SEED'] ?? 'fortifications-browser-2026'
const dungeon = generateDungeonRegion(seed, WORLD_LOCATION_DEFINITIONS).reduce(
    (nearest, location) => (location.dangerLevel < nearest.dangerLevel ? location : nearest)
)
const floors = generateDungeonFloors(dungeon, { seed })

// The primary stair routes here leave safe paths for both the player and Bran.
if (seed === 'companion-cave-50001') {
    test('walks through a tower and every floor with Bran and a working viewport', async ({
        page,
    }) => {
        test.setTimeout(240_000)
        expect(floors).toHaveLength(3)
        const { playerId, returnedPlayerId } = await walkWithBran(page, floors)
        expect(returnedPlayerId).toBe(playerId)
    })
} else {
    test('enters a tower with Bran and returns to the surface', async ({ page }) => {
        test.setTimeout(240_000)
        const { playerId, returnedPlayerId } = await walkWithBran(page, floors.slice(0, 1))
        expect(returnedPlayerId).toBe(playerId)
    })
}

async function walkWithBran(page: Page, visitedFloors: readonly DungeonFloorDefinition[]) {
    let branAccepted = false
    page.on('websocket', (socket) => {
        if (new URL(socket.url()).pathname !== '/ws') return
        socket.on('framereceived', ({ payload }) => {
            const message = JSON.parse(String(payload)) as ServerMessage
            if (
                message.type === 'event' &&
                message.event.kind === 'chat' &&
                message.event.actorId === branId &&
                message.event.text === 'Согласен идти вместе.'
            ) {
                branAccepted = true
            }
        })
    })
    await page.goto('/?test=1')
    await page.waitForFunction(() => Boolean(window.__ratataTest))
    await page.evaluate(() => window.__ratataTest!.join('Dungeon explorer', 'vanguard'))
    await expect.poll(() => playerLocation(page)).toBe(CENTER_LOCATION_ID)
    const playerId = await page.evaluate(() => window.__ratataTest!.getState().player!.id)
    await inviteBran(page)
    await expect.poll(() => branAccepted).toBe(true)

    const surface = WORLD_LOCATION_DEFINITIONS.find(({ id }) => id === dungeon.surfaceLocationId)!
    const city = WORLD_LOCATION_DEFINITIONS.find((entry) => entry.id === CENTER_LOCATION_ID)!
    for (const [steps, negative, positive] of [
        [surface.row - city.row, 'north', 'south'],
        [surface.column - city.column, 'west', 'east'],
    ] as const) {
        for (let step = 0; step < Math.abs(steps); step++) {
            const result = await page.evaluate(
                (direction) => window.__ratataTest!.travel(direction, { timeoutMs: 30_000 }),
                steps < 0 ? negative : positive
            )
            expect(result, result.reason).toMatchObject({ status: 'arrived' })
            await expectBranInLocation(page, (await playerLocation(page))!)
        }
    }

    const tower = await currentPassage(page, dungeon.id)
    await walkTo(
        page,
        { x: Number(property(tower, 'arrivalX')), y: Number(property(tower, 'arrivalY')) },
        3
    )
    await expect
        .poll(
            () =>
                page.evaluate((id) => {
                    const { player, snapshot } = window.__ratataTest!.getState()
                    const bran = snapshot?.characters.find(
                        (actor) => actor.id === id && actor.alive
                    )
                    return player && bran
                        ? Math.hypot(
                              player.position.x - bran.position.x,
                              player.position.y - bran.position.y
                          )
                        : Infinity
                }, branId),
            { timeout: 30_000, message: 'Bran catches up at the tower entrance' }
        )
        .toBeLessThan(48)

    const hazards = generatedDungeonHazards(floors, seed)
    const route = [
        ...visitedFloors.map(({ id }) => id),
        ...visitedFloors
            .slice(0, -1)
            .reverse()
            .map(({ id }) => id),
    ]
    for (const destination of route) {
        const previous = (await playerLocation(page))!
        await crossDungeonPassage(
            page,
            await currentPassage(page, destination),
            hazards.get(previous)
        )
        await expectViewportFor(page, destination)
        await expectBranInLocation(page, destination)
        expect(await page.evaluate(() => window.__ratataTest!.observe().exits)).toEqual([])
        await expectAwayFromThreshold(page, await currentPassage(page, previous))
    }
    await crossDungeonPassage(
        page,
        await currentPassage(page, surface.id),
        hazards.get(floors[0]!.id)
    )
    await expectViewportFor(page, surface.id)
    await expectBranInLocation(page, surface.id)
    const returnedPlayerId = await page.evaluate(() => window.__ratataTest!.getState().player!.id)
    return { playerId, returnedPlayerId }
}

async function inviteBran(page: Page): Promise<void> {
    const tavern = await page.waitForFunction(() =>
        window
            .__ratataTest!.observe()
            .targets.find(
                (target) => target.kind === 'building' && target.name.includes('Три дороги')
            )
    )
    const entrance = await tavern.jsonValue()
    assert(entrance, 'The tavern has an authored entrance')
    await walkTo(page, entrance.position, 4)
    const nearbyBran = await page.waitForFunction(
        (id) => window.__ratataTest!.observe().targets.find((target) => target.id === id),
        branId
    )
    const target = await nearbyBran.jsonValue()
    assert(target, 'Bran is visible at the tavern')
    await walkTo(page, target.position, 18)
    await page.evaluate(
        (targetId) =>
            window.__ratataTest!.send({
                type: 'chat',
                targetId,
                text: 'я хочу отправится в подземелье, пойдем со мной',
            }),
        branId
    )
}

async function expectBranInLocation(page: Page, locationId: string): Promise<void> {
    await expect
        .poll(
            () =>
                page.evaluate(
                    ({ branId, locationId }) => {
                        const { snapshot } = window.__ratataTest!.getState()
                        return (
                            snapshot?.location?.id === locationId &&
                            snapshot.characters.some((actor) => actor.id === branId && actor.alive)
                        )
                    },
                    { branId, locationId }
                ),
            { timeout: 30_000, message: `Bran follows into ${locationId}` }
        )
        .toBe(true)
}
