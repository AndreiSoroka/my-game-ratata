import assert from 'node:assert/strict'

import { CENTER_LOCATION_ID, DEBUG_COMBAT_CAVE_ID } from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import { defeatDungeonMonster, recordDungeonDeaths } from './dungeon-corpse-combat'
import {
    closeDungeonContainer,
    crossDungeon,
    currentMap,
    currentPassage,
    dungeonDoors,
    expectViewportFor,
    openDungeonContainer,
    property,
    setDungeonDoor,
} from './dungeon-navigation'
import { walkTo } from './world-navigation'

test('the Fat Zombie stays on the floor and rises after a minute with its heart untaken', async ({
    page,
    browser,
    baseURL,
}) => {
    test.setTimeout(240_000)
    const zombieId = `mob_fat_zombie_1_${DEBUG_COMBAT_CAVE_ID}_1`
    const allies = await Promise.all([1, 2, 3].map(() => browser.newPage({ baseURL })))
    const party = [page, ...allies]
    const deaths = party.map(recordDungeonDeaths)
    try {
        await Promise.all(
            party.map(async (ranger, index) => {
                await ranger.goto('/?test=1')
                await ranger.waitForFunction(() => Boolean(window.__ratataTest))
                await ranger.evaluate(
                    (name) => window.__ratataTest!.join(name, 'ranger'),
                    `Crypt ranger ${index + 1}`
                )
                await travelTo(ranger, DEBUG_COMBAT_CAVE_ID)
            })
        )
        const map = await currentMap(page)
        const [, door] = dungeonDoors(map).sort((a, b) => a.x - b.x)
        assert(door, 'The combat cave has a separate Fat Zombie gate')
        const collision = map.layers.find(({ name }) => name === 'Collision')?.data
        assert(collision, 'The combat cave has a collision layer')
        const approach = { x: door.x - map.tilewidth / 2, y: door.y - map.tileheight / 2 }
        await walkTo(page, approach, 1)
        await setDungeonDoor(page, String(property(door, 'interactionId')), 'open')
        const spawn = await page.waitForFunction(
            (id) =>
                window
                    .__ratataTest!.getState()
                    .snapshot?.characters.find((actor) => actor.id === id && actor.alive)?.position,
            zombieId
        )
        const witness = await defeatDungeonMonster(party, {
            id: zombieId,
            spawn: await spawn.jsonValue(),
            width: map.width,
            collision,
            retreatPoints: [
                { x: approach.x, y: approach.y - 4 * map.tileheight },
                { x: approach.x + 5 * map.tilewidth, y: approach.y - 3 * map.tileheight },
            ],
        })
        const death = deaths.flat().find(({ event }) => event.targetId === zombieId)
        assert(death?.event.eventId, 'A ranger observed the authoritative death')
        const body = await expectFallenMonster(witness, zombieId)
        await walkTo(witness, body.position, 14)
        const loot = await openDungeonContainer(witness, body.id)
        expect(loot.items.filter(({ itemId }) => itemId === 'zombie_heart')).toHaveLength(1)
        await closeDungeonContainer(witness, body.id)

        await travelTo(witness, CENTER_LOCATION_ID)
        await travelTo(witness, DEBUG_COMBAT_CAVE_ID)
        await walkTo(witness, body.position, 14)
        expect(await expectFallenMonster(witness, zombieId)).toEqual(body)

        const revival = await expectZombieRevival(witness, zombieId, body.id)
        expect(revival.health).toMatchObject({ kind: 'percent', percent: 50 })
        expect(revival.at - death.serverTime).toBeGreaterThanOrEqual(59_900)
        expect(
            new Set(
                deaths
                    .flat()
                    .filter(({ event }) => event.targetId === zombieId)
                    .map(({ event }) => event.eventId)
            )
        ).toEqual(new Set([death.event.eventId]))
    } finally {
        await Promise.all(allies.map((ranger) => ranger.close()))
    }
})

async function travelTo(page: Page, destination: string): Promise<void> {
    await crossDungeon(page, await currentPassage(page, destination))
    await expectViewportFor(page, destination)
}

async function expectZombieRevival(page: Page, zombieId: string, corpseId: string) {
    const risen = await page.waitForFunction(
        ({ zombieId, corpseId }) => {
            const { snapshot } = window.__ratataTest!.getState()
            const zombie = snapshot?.characters.find(({ id }) => id === zombieId)
            return (
                zombie?.alive === true &&
                snapshot &&
                !snapshot.chests.some(({ id }) => id === corpseId) && {
                    health: zombie.health,
                    at: snapshot.serverTime,
                }
            )
        },
        { zombieId, corpseId },
        { timeout: 70_000 }
    )
    const revival = await risen.jsonValue()
    assert(revival, 'The same zombie returns as the body vanishes')
    return revival
}

async function expectFallenMonster(page: Page, id: string) {
    const result = await page.waitForFunction((id) => {
        const { snapshot } = window.__ratataTest!.getState()
        const actor = snapshot?.characters.find((entry) => entry.id === id)
        const body = snapshot?.chests.find(({ corpse }) => corpse?.characterId === id)
        return (
            actor?.alive === false &&
            actor.animation.action === 'death' &&
            body && { id: body.id, position: body.position }
        )
    }, id)
    const body = await result.jsonValue()
    assert(body, 'The dead monster and its lootable corpse are visible')
    return body
}
