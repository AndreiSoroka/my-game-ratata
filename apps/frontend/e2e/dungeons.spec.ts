import assert from 'node:assert/strict'

import {
    CENTER_LOCATION_ID,
    type GameEventPayload,
    REGION_NAME,
    type ServerMessage,
    type Vector2,
    WORLD_LOCATION_DEFINITIONS,
} from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import {
    generateDungeonFloors,
    generateDungeonMap,
    generateDungeonRegion,
} from '../../../scripts/generate-dungeons.mjs'
import {
    closeDungeonContainer,
    crossDungeon,
    currentDungeonContainer,
    currentMap,
    currentPassage,
    type DungeonMap,
    expectViewportFor,
    mapObjects,
    openDungeonContainer,
    type Passage,
    passageBounds,
    property,
} from './dungeon-navigation'
import { expectZombieShove, recordZombieDamage } from './fat-zombie-encounter'
import { walkTo } from './world-navigation'

const branId = 'npc_veteran_1'
const seed = process.env['GAME_WORLD_SEED'] ?? 'fortifications-browser-2026'
const dungeons = generateDungeonRegion(seed, WORLD_LOCATION_DEFINITIONS)

test('walks through a tower and every floor with Bran and a working viewport', async ({ page }) => {
    test.setTimeout(240_000)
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

    const parents = new Set(dungeons.map((d) => d.surfaceLocationId))
    const nearest = WORLD_LOCATION_DEFINITIONS.filter((entry) => parents.has(entry.id)).sort(
        (a, b) => a.dangerLevel - b.dangerLevel
    )[0]!
    const city = WORLD_LOCATION_DEFINITIONS.find((entry) => entry.id === CENTER_LOCATION_ID)!
    for (const [steps, negative, positive] of [
        [nearest.column - city.column, 'west', 'east'],
        [nearest.row - city.row, 'north', 'south'],
    ] as const) {
        for (let step = 0; step < Math.abs(steps); step++) {
            const result = await page.evaluate(
                (direction) => window.__ratataTest!.travel(direction, { timeoutMs: 30_000 }),
                steps < 0 ? negative : positive
            )
            expect(result, result.reason).toMatchObject({ status: 'arrived' })
        }
    }

    const dungeon = dungeons.find((d) => d.surfaceLocationId === nearest.id)!
    const floors = generateDungeonFloors(dungeon)
    const route = [
        ...floors.map(({ id }) => id),
        ...floors
            .slice(0, -1)
            .reverse()
            .map(({ id }) => id),
    ]
    for (const destination of route) {
        const previous = await playerLocation(page)
        await crossDungeon(page, await currentPassage(page, destination))
        await expectViewportFor(page, destination)
        await expectBranInLocation(page, destination)
        expect(await page.evaluate(() => window.__ratataTest!.observe().exits)).toEqual([])
        await expectAwayFromThreshold(page, await currentPassage(page, previous!))
    }
    await crossDungeon(page, await currentPassage(page, nearest.id))
    await expectViewportFor(page, nearest.id)
    await expectBranInLocation(page, nearest.id)
    expect(await page.evaluate(() => window.__ratataTest!.getState().player!.id)).toBe(playerId)
})

if (seed === 'dungeon-832')
    test('changes floors when walking onto either edge of a staircase', async ({ page }) => {
        test.setTimeout(120_000)
        const [entrance, depth] = generateDungeonFloors(
            dungeons.find(({ surfaceLocationId }) => surfaceLocationId === CENTER_LOCATION_ID)!
        )
        assert(entrance && depth, 'The seeded tower has at least two floors')

        await page.goto('/?test=1')
        await page.waitForFunction(() => Boolean(window.__ratataTest))
        await page.evaluate(() => window.__ratataTest!.join('Stair explorer', 'vanguard'))
        await crossDungeon(page, await currentPassage(page, entrance.id))
        await expectViewportFor(page, entrance.id)

        const axes = {
            north: { x: 0, y: 1 },
            east: { x: -1, y: 0 },
            south: { x: 0, y: -1 },
            west: { x: 1, y: 0 },
        }
        for (const [from, destination, edge] of [
            [entrance.id, depth.id, -1],
            [depth.id, entrance.id, 1],
        ] as const) {
            const stair = await currentPassage(page, destination)
            const bounds = passageBounds(stair)
            assert(bounds, 'Inter-floor stairs cover the whole landing')
            const axis = axes[property(stair, 'entrySide') as keyof typeof axes]
            assert(axis, 'Inter-floor stairs record their approach side')
            const approach = {
                x:
                    bounds.x +
                    bounds.width / 2 -
                    axis.x * (bounds.width / 2 + 4) +
                    edge * axis.y * (bounds.width / 2 - 2),
                y:
                    bounds.y +
                    bounds.height / 2 -
                    axis.y * (bounds.height / 2 + 4) -
                    edge * axis.x * (bounds.height / 2 - 2),
            }
            await walkTo(page, approach, 1)
            await atRest(page, approach)
            expect(await playerLocation(page)).toBe(from)
            await page.evaluate((direction) => window.__ratataTest!.moveFor(direction, 350), axis)
            await expectViewportFor(page, destination)
            await expectAwayFromThreshold(page, await currentPassage(page, from))
        }
    })

if (seed === 'dungeon-832')
    test('hears nested walls and preserves the remaining loot after travel and reload', async ({
        page,
    }) => {
        test.setTimeout(180_000)
        const first = generateDungeonFloors(
            dungeons.find(({ surfaceLocationId }) => surfaceLocationId === CENTER_LOCATION_ID)!
        )[0]!
        const authored = generateDungeonMap(first, seed, REGION_NAME) as DungeonMap
        const secretWalls = mapObjects(authored, 'Dungeon secrets')
        expect(secretWalls).toHaveLength(2)
        const secrets = secretWalls.map((wall) => ({
            x: wall.x,
            y: wall.y,
            id: String(property(wall, 'id')),
        }))
        const finalId = secrets.at(-1)!.id
        const chestId = `${finalId}:chest`
        const { x, y } = JSON.parse(String(property(secretWalls.at(-1)!, 'chest'))) as Vector2
        const chestApproach = { x, y: y + 24 }

        let explorer = ''
        const combat = observeCombat(page, () => explorer)
        await page.goto('/?test=1')
        await page.waitForFunction(() => Boolean(window.__ratataTest))
        await page.evaluate(() => window.__ratataTest!.join('Secret explorer', 'arcanist'))
        explorer = await page.evaluate(() => window.__ratataTest!.getState().localPlayerId!)
        await crossDungeon(page, await currentPassage(page, first.id))
        await expectViewportFor(page, first.id)
        const publicMap = await currentMap(page)
        expect(publicMap.layers.some(({ name }) => name === 'Dungeon secrets')).toBe(false)

        for (const [index, wall] of secrets.entries()) {
            const levelAtWall = await approachWall(page, wall, authored.tileheight)
            await expectNoSecretTarget(page, wall)
            expect(await secretState(page, finalId)).toEqual({
                revealed: secrets.slice(0, index).map(({ id }) => id),
                chest: false,
                guards: 0,
            })
            await page.waitForFunction(
                () => window.__ratataTest!.getState().player?.cooldowns.attackMsLeft === 0
            )
            // Spark follows the explorer's facing even with a spring slime nearby.
            await page.evaluate(() =>
                window.__ratataTest!.send({ type: 'use_ability', abilityId: 'spark' })
            )
            await expectReveal(page, finalId, combat, {
                revealed: secrets.slice(0, index + 1).map(({ id }) => id),
                chest: index === secrets.length - 1,
                guards: index === secrets.length - 1 ? 2 : 0,
            })
            await expect
                .poll(() => currentDraftLevel(page), {
                    message: 'Opening the wall removes its nearby draft',
                })
                .toBeLessThan(levelAtWall)
        }

        // The small chamber puts both guards in reach of the chest approach.
        await walkTo(page, { x, y: y + 96 }, 1)
        await page.evaluate(() =>
            window.__ratataTest!.send({ type: 'use_ability', abilityId: 'barrier' })
        )
        await expect
            .poll(() =>
                page.evaluate(
                    () => window.__ratataTest!.getState().player?.abilities?.barrier?.expiresAt ?? 0
                )
            )
            .toBeGreaterThan(0)
        await walkTo(page, chestApproach, 3)
        const opened = await openDungeonContainer(page, chestId)
        expect(opened.items).toHaveLength(3)
        const [taken, ...remaining] = opened.items
        await page.evaluate(
            ({ chestId, itemInstanceId }) =>
                window.__ratataTest!.send({ type: 'take_chest_item', chestId, itemInstanceId }),
            { chestId, itemInstanceId: taken!.instanceId }
        )
        await expect
            .poll(async () => (await currentDungeonContainer(page))?.items)
            .toEqual(remaining)
        await expectLootInBag(page, taken!.instanceId)
        await closeDungeonContainer(page, chestId)

        await crossDungeon(page, await currentPassage(page, CENTER_LOCATION_ID))
        await expectViewportFor(page, CENTER_LOCATION_ID)
        await crossDungeon(page, await currentPassage(page, first.id))
        await expectViewportFor(page, first.id)
        expect((await secretState(page, finalId)).revealed).toEqual(secrets.map(({ id }) => id))
        const finalWall = secrets.at(-1)!
        const finalWallApproach = { x: finalWall.x, y: finalWall.y + 16 }
        await walkTo(page, finalWallApproach, 3)
        const remainingCount = () =>
            page.evaluate(
                (id) =>
                    window
                        .__ratataTest!.getState()
                        .snapshot?.chests.find((chest) => chest.id === id)?.itemCount,
                chestId
            )
        await expect.poll(remainingCount).toBe(remaining.length)

        await page.reload()
        await page.waitForFunction(() => Boolean(window.__ratataTest))
        await expectViewportFor(page, first.id)
        expect((await secretState(page, finalId)).revealed).toEqual(secrets.map(({ id }) => id))
        await walkTo(page, finalWallApproach, 3)
        await expect.poll(remainingCount).toBe(remaining.length)
        await expectLootInBag(page, taken!.instanceId)
    })

if (seed === 'dungeon-9')
    test('meets a Fat Zombie on floor two and is shoved only after its windup', async ({
        page,
    }) => {
        test.setTimeout(120_000)
        const cityDungeon = dungeons.find(
            ({ surfaceLocationId }) => surfaceLocationId === CENTER_LOCATION_ID
        )!
        const [entrance, depth] = generateDungeonFloors(cityDungeon)
        assert(entrance && depth, 'The seeded tower has at least two floors')
        const authored = generateDungeonMap(depth, seed, REGION_NAME) as DungeonMap
        const spawns = mapObjects(authored, 'Dungeon spawns').filter(
            ({ type }) => type === 'fat_zombie'
        )
        expect(spawns).toHaveLength(1)
        const zombieId = `mob_fat_zombie_1_${depth.id}_1`
        const contacts = recordZombieDamage(page, zombieId)

        await page.goto('/?test=1')
        await page.waitForFunction(() => Boolean(window.__ratataTest))
        await page.evaluate(() => window.__ratataTest!.join('Fat Zombie explorer', 'vanguard'))
        for (const { id } of [entrance, depth]) {
            await crossDungeon(page, await currentPassage(page, id))
            await expectViewportFor(page, id)
        }
        const { x, y } = spawns[0]!
        await expectZombieShove(page, zombieId, { x, y }, contacts)
    })

function currentDraftLevel(page: Page): Promise<number> {
    return page.evaluate(() => window.__ratataTest!.getState().snapshot?.dungeonDraftLevel ?? 0)
}

async function expectLootInBag(page: Page, instanceId: string): Promise<void> {
    await expect
        .poll(() =>
            page.evaluate(
                (id) =>
                    window
                        .__ratataTest!.getState()
                        .player?.inventory.filter((item) => item.instanceId === id).length,
                instanceId
            )
        )
        .toBe(1)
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

function playerLocation(page: Page) {
    return page.evaluate(() => window.__ratataTest!.getState().location?.id)
}

async function expectAwayFromThreshold(page: Page, passage: Passage): Promise<void> {
    const point = await page.evaluate(() => window.__ratataTest!.getState().player!.position)
    const bounds = passageBounds(passage)
    if (bounds) {
        expect(
            point.x >= bounds.x &&
                point.x < bounds.x + bounds.width &&
                point.y >= bounds.y &&
                point.y < bounds.y + bounds.height
        ).toBe(false)
        return
    }
    expect(Math.hypot(point.x - passage.x, point.y - passage.y)).toBeGreaterThan(
        Number(property(passage, 'triggerRadius') ?? 7)
    )
}

async function approachWall(page: Page, wall: Vector2, tileHeight: number): Promise<number> {
    const distant = { x: wall.x, y: wall.y + 3.5 * tileHeight }
    const nearby = { x: wall.x, y: wall.y + 1.25 * tileHeight }
    const against = { x: wall.x, y: wall.y + tileHeight - 1 }
    await walkTo(page, distant, 1)
    const distantLevel = (await atRest(page, distant)).draftLevel
    expect(distantLevel, 'A faint draft three tiles from the wall face').toBeGreaterThan(0)
    expect(distantLevel).toBeLessThan(0.15)

    await Promise.all([
        page.waitForFunction(
            ({ wallY, tileHeight }) => {
                const { player, snapshot } = window.__ratataTest!.getState()
                return (
                    snapshot?.dungeonDraft === true &&
                    player &&
                    player.position.y - wallY > tileHeight &&
                    Math.hypot(player.velocity.x, player.velocity.y) > 0
                )
            },
            { wallY: wall.y, tileHeight }
        ),
        walkTo(page, nearby, 1),
    ])
    const nearbyRest = await atRest(page, nearby)
    expect((await atRest(page, nearby, nearbyRest.tick + 12)).draft).toBe(true)
    expect(nearbyRest.draftLevel).toBeGreaterThan(distantLevel)

    await walkTo(page, against, 1)
    const stopped = await atRest(page, against)
    expect(stopped).toMatchObject({ draft: true, facing: 'up' })
    expect(stopped.draftLevel).toBeGreaterThan(nearbyRest.draftLevel)
    const stayed = await atRest(page, against, stopped.tick + 12)
    expect(stayed.draft, 'Stationary against the closed wall after several server updates').toBe(
        true
    )
    return stayed.draftLevel
}

async function atRest(page: Page, point: Vector2, earliestTick = 0) {
    const settled = await page.waitForFunction(
        ({ point, earliestTick }) => {
            const { player, snapshot } = window.__ratataTest!.getState()
            if (
                !player ||
                !snapshot ||
                snapshot.tick < earliestTick ||
                player.path.length !== 0 ||
                player.velocity.x !== 0 ||
                player.velocity.y !== 0 ||
                Math.hypot(player.position.x - point.x, player.position.y - point.y) > 1
            )
                return false
            return {
                tick: snapshot.tick,
                draft: snapshot.dungeonDraft === true,
                draftLevel: snapshot.dungeonDraftLevel ?? 0,
                facing: player.facing,
            }
        },
        { point, earliestTick }
    )
    const observation = await settled.jsonValue()
    assert(observation, 'The server reported the player at rest')
    return observation
}

async function expectNoSecretTarget(page: Page, wall: Vector2): Promise<void> {
    const selectable = await page.evaluate(
        ({ x, y }) =>
            window
                .__ratataTest!.observe()
                .targets.some(
                    ({ position, kind }) =>
                        kind !== 'character' && Math.hypot(position.x - x, position.y - y) < 8
                ),
        wall
    )
    expect(selectable).toBe(false)
}

async function secretState(page: Page, id: string) {
    return page.evaluate((id) => {
        const snapshot = window.__ratataTest!.getState().snapshot!
        return {
            revealed: (snapshot.dungeonReveals ?? [])
                .map(({ id }) => id)
                .filter((id) => id.endsWith(':secret') || id.endsWith(':secret-nested')),
            chest: snapshot.chests.some((chest) => chest.id === `${id}:chest`),
            guards: snapshot.characters.filter(({ id: actorId }) =>
                actorId.startsWith(`mob_skeleton_1_${id}_`)
            ).length,
        }
    }, id)
}

function observeCombat(page: Page, actorId: () => string): GameEventPayload[] {
    const result: GameEventPayload[] = []
    page.on('websocket', (socket) => {
        socket.on('framereceived', ({ payload }) => {
            const message = JSON.parse(String(payload)) as ServerMessage
            if (message.type === 'event' && message.event.actorId === actorId())
                result.push(message.event)
        })
    })
    return result
}

async function expectReveal(
    page: Page,
    id: string,
    events: GameEventPayload[],
    expected: Awaited<ReturnType<typeof secretState>>
): Promise<void> {
    try {
        await expect.poll(() => secretState(page, id)).toEqual(expected)
    } catch (error) {
        const actor = await page.evaluate(() => {
            const { player } = window.__ratataTest!.getState()
            return (
                player && {
                    position: player.position,
                    facing: player.facing,
                    weapon: player.equipment.weapon,
                    resources: player.resources,
                    cooldowns: player.cooldowns,
                    combat: player.combat,
                }
            )
        })
        throw new Error(JSON.stringify({ actor, events: events.slice(-8) }, null, 2), {
            cause: error,
        })
    }
}
