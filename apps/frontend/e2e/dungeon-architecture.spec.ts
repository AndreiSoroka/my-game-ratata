import { writeFile } from 'node:fs/promises'

import { CENTER_LOCATION_ID, type Vector2 } from '@my-game-ratata/contracts'
import { expect, type Page, test, type TestInfo } from '@playwright/test'

import {
    alternateAscentGid,
    alternateStairGid,
} from '../../../scripts/generate-dungeon-collapses.mjs'
import {
    cross,
    crossDungeon,
    currentMap,
    currentPassage,
    type DungeonDoor,
    dungeonDoors,
    dungeonDoorState,
    dungeonPath,
    expectViewportFor,
    mapObjects,
    openDungeonDoorsTo,
    type Passage,
    property,
    setDungeonDoor,
} from './dungeon-navigation'
import { joinSocial } from './social-helpers'
import { approachForestMarket, gatherStarterMaterial, tradeStarterItem } from './starter-market'
import { captureInitialSnapshot, walkTo } from './world-navigation'

const dungeonId = 'dungeon-large'

if (process.env['GAME_WORLD_SEED'] === 'dungeon-halls-2849')
    test('opens a generated corridor door and enters a chamber with columns', async ({
        page,
    }, info) => {
        test.setTimeout(180_000)
        const initial = captureInitialSnapshot(page)
        await joinSocial(page, 'Catacomb explorer')
        await expectViewportFor(page, CENTER_LOCATION_ID)
        const supplies = initial()!.adventure!.resourceNodes
        await gatherStarterMaterial(page, supplies, 'fiber', 8)
        await gatherStarterMaterial(page, supplies, 'brushwood', 2)
        await approachForestMarket(page)
        await tradeStarterItem(page, 'fiber', 'sell')
        await tradeStarterItem(page, 'brushwood', 'sell')
        await tradeStarterItem(page, 'lantern', 'buy')
        await page.evaluate(() => {
            const api = window.__ratataTest!
            const lantern = api
                .getState()
                .player!.inventory.find(({ itemId }) => itemId === 'lantern')!
            api.send({
                type: 'inventory_action',
                action: 'equip',
                itemInstanceId: lantern.instanceId,
            })
        })
        await expect
            .poll(() => page.evaluate(() => window.__ratataTest!.getState().player?.lightSource))
            .toBe('lantern')

        await cross(page, await currentPassage(page, dungeonId))
        await expectViewportFor(page, dungeonId)
        const map = await currentMap(page)
        const [chamber] = mapObjects(map, 'Dungeon chambers') as DungeonDoor[]
        expect(chamber).toBeDefined()
        const doors = dungeonDoors(map)
        const chamberDoor = doors.find((door) => isChamberDoor(door, chamber!))!
        const corridorDoor = doors.find((door) => door !== chamberDoor)!
        expect(chamberDoor).toBeDefined()
        expect(corridorDoor).toBeDefined()

        const start = await playerPosition(page)
        const depth = `${dungeonId}-floor-2`
        const downstairs = await currentPassage(page, depth)
        expect(
            dungeonPath(map, start, downstairs).some(
                ({ x, y }) =>
                    x >= corridorDoor.x &&
                    x < corridorDoor.x + corridorDoor.width &&
                    y >= corridorDoor.y &&
                    y < corridorDoor.y + corridorDoor.height
            )
        ).toBe(true)
        const [near, far] = approaches(corridorDoor, map.tileheight).sort(
            (a, b) => dungeonPath(map, start, a).length - dungeonPath(map, start, b).length
        )
        await openDungeonDoorsTo(page, near!)
        await walkTo(page, near!, 1)
        const corridorId = doorId(corridorDoor)
        await expect.poll(() => dungeonDoorState(page, corridorId)).toBe('closed')
        await page.evaluate(
            (y) => window.__ratataTest!.moveFor({ x: 0, y }, 550),
            Math.sign(far!.y - near!.y)
        )
        const blocked = await playerPosition(page)
        expect(Math.sign(far!.y - near!.y) * (blocked.y - near!.y)).toBeLessThanOrEqual(
            map.tileheight / 2
        )
        await setDungeonDoor(page, corridorId, 'open')
        await walkTo(page, far!, 1)

        const [inside, outside] = approaches(chamberDoor, map.tileheight)
        await openDungeonDoorsTo(page, outside!)
        await walkTo(page, outside!, 1)
        const chamberId = doorId(chamberDoor)
        await expect.poll(() => dungeonDoorState(page, chamberId)).toBe('closed')
        await captureDungeonFrame(page, info, 'closed-arch')
        await setDungeonDoor(page, chamberId, 'open')
        await walkTo(page, { x: inside!.x, y: inside!.y - map.tileheight }, 1)
        const columns = mapObjects(map, 'Depth props').filter(
            (column) =>
                column.x >= chamber!.x &&
                column.x < chamber!.x + chamber!.width &&
                Number(property(column, 'baseY')) < chamber!.y + chamber!.height &&
                Number(property(column, 'baseY')) >= chamber!.y
        )
        expect(columns.length).toBeGreaterThanOrEqual(2)
        await captureDungeonFrame(page, info, 'column-chamber')
        await crossDungeon(page, downstairs)
        await expectViewportFor(page, depth)
    })

if (process.env['GAME_WORLD_SEED'] === 'wall-stairs-877')
    test('walks both stair pairs and returns to their separate landings', async ({ page }) => {
        test.setTimeout(120_000)
        const upper = 'dungeon-small'
        const depth = `${upper}-floor-2`
        const id = await joinSocial(page, 'Stair explorer')
        await expectViewportFor(page, CENTER_LOCATION_ID)
        await cross(page, await currentPassage(page, upper))
        await expectViewportFor(page, upper)
        const health = await page.evaluate(() => window.__ratataTest!.getState().player!.health)

        const map = await currentMap(page)
        const descents = mapObjects(map, 'Dungeon passages').filter(
            (passage) => property(passage, 'destinationLocationId') === depth
        )
        const alternate = descents.find((passage) => property(passage, 'alternate') === true)
        const downstairs = descents.find((passage) => property(passage, 'alternate') !== true)
        expect(alternate).toBeDefined()
        expect(downstairs).toBeDefined()
        const cell =
            Math.floor(alternate!.y / map.tileheight) * map.width +
            Math.floor(alternate!.x / map.tilewidth)
        expect(map.layers.find(({ name }) => name === 'Stone floor')?.data?.[cell]).toBe(
            alternateStairGid
        )

        // Approach from the landing so navigation avoids the compact stair's trigger until crossing.
        await walkTo(page, stairArrival(alternate!), 1)
        await crossDungeon(page, alternate!)
        await expectViewportFor(page, depth)
        const arrived = await page.evaluate(() => {
            const { id, health, position } = window.__ratataTest!.getState().player!
            return { id, health, position }
        })
        const lower = await currentMap(page)
        const ascents = mapObjects(lower, 'Dungeon passages').filter(
            (passage) => property(passage, 'destinationLocationId') === upper
        )
        const compactAscent = ascents.find((passage) => property(passage, 'alternate') === true)
        const upstairs = ascents.find((passage) => property(passage, 'alternate') !== true)
        expect(compactAscent).toBeDefined()
        expect(upstairs).toBeDefined()
        expect(property(compactAscent!, 'id')).toBe(property(alternate!, 'destinationPassageId'))
        expect(property(compactAscent!, 'destinationPassageId')).toBe(property(alternate!, 'id'))
        const ascentCell =
            Math.floor(compactAscent!.y / lower.tileheight) * lower.width +
            Math.floor(compactAscent!.x / lower.tilewidth)
        const appearance = lower.layers.find(({ name }) => name === 'Exit arch and wall torches')
        expect(appearance?.data?.[ascentCell]).toBe(alternateAscentGid)
        const collision = lower.layers.find(({ name }) => name === 'Collision')!.data!
        expect([
            collision[ascentCell - 1],
            collision[ascentCell - lower.width],
            collision[ascentCell + 1],
            collision[ascentCell + lower.width],
        ]).toEqual([1, 1, 1, 0])
        expect(arrived).toEqual({
            id,
            health,
            position: stairArrival(compactAscent!),
        })

        await crossDungeon(page, compactAscent!)
        await expectViewportFor(page, upper)
        expect(await playerPosition(page)).toEqual(stairArrival(alternate!))
        await crossDungeon(page, downstairs!)
        await expectViewportFor(page, depth)
        expect(await playerPosition(page)).not.toEqual(arrived.position)
        expect(await playerPosition(page)).toEqual(stairArrival(upstairs!))
        await crossDungeon(page, upstairs!)
        await expectViewportFor(page, upper)
        expect(await playerPosition(page)).toEqual(stairArrival(downstairs!))
    })

if (process.env['GAME_WORLD_SEED'] === 'wall-stairs-932')
    test('meets the reinforced skeleton on a cramped trap floor', async ({ page }) => {
        test.setTimeout(120_000)
        const upper = 'dungeon-small'
        const depth = `${upper}-floor-2`
        const enemyId = `mob_skeleton_1_${depth}_1`
        await joinSocial(page, 'Dungeon budget explorer')
        await expectViewportFor(page, CENTER_LOCATION_ID)
        await cross(page, await currentPassage(page, upper))
        await expectViewportFor(page, upper)
        const compact = mapObjects(await currentMap(page), 'Dungeon passages').find(
            (passage) =>
                property(passage, 'destinationLocationId') === depth &&
                property(passage, 'alternate') === true
        )
        expect(compact).toBeDefined()
        await walkTo(page, stairArrival(compact!), 1)
        await crossDungeon(page, compact!)
        await expectViewportFor(page, depth)

        const spawns = mapObjects(await currentMap(page), 'Dungeon spawns')
        expect(spawns.map(({ type }) => type)).toEqual(['skeleton'])
        await expect
            .poll(() =>
                page.evaluate((id) => {
                    const enemy = window
                        .__ratataTest!.getState()
                        .snapshot?.characters.find((character) => character.id === id)
                    return enemy?.progression?.masteries.some(
                        ({ id, level }) =>
                            (id === 'blade' && level > 10) || (id === 'undead' && level > 12)
                    )
                }, enemyId)
            )
            .toBe(true)
    })

function stairArrival(passage: Passage): Vector2 {
    const x = property(passage, 'arrivalX')
    const y = property(passage, 'arrivalY')
    if (typeof x !== 'number' || typeof y !== 'number')
        throw new Error('The stair must define a numeric arrival point')
    return { x, y }
}

function isChamberDoor(door: DungeonDoor, chamber: DungeonDoor): boolean {
    return (
        door.y === chamber.y + chamber.height &&
        door.x >= chamber.x &&
        door.x + door.width <= chamber.x + chamber.width
    )
}

function approaches(door: DungeonDoor, tileHeight: number): [Vector2, Vector2] {
    const x = door.x + tileHeight / 2
    return [
        { x, y: door.y - tileHeight / 2 },
        { x, y: door.y + door.height + tileHeight / 2 },
    ]
}

function doorId(door: Passage): string {
    return String(property(door, 'interactionId'))
}

function playerPosition(page: Page): Promise<Vector2> {
    return page.evaluate(() => window.__ratataTest!.getState().player!.position)
}

async function captureDungeonFrame(page: Page, info: TestInfo, name: string): Promise<void> {
    const image = await page.evaluate(() => window.__ratataGameDebug?.captureFrame?.())
    expect(image).toMatch(/^data:image\/png;base64,/u)
    const path = info.outputPath(`${name}.png`)
    await writeFile(path, Buffer.from(image!.split(',')[1]!, 'base64'))
    await info.attach(name, { path, contentType: 'image/png' })
}
