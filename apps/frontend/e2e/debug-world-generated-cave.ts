import assert from 'node:assert/strict'

import { CENTER_LOCATION_ID, DEBUG_PROCEDURAL_CAVE_ID } from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import {
    cross,
    type DungeonMap,
    expectViewportFor,
    mapObjects,
    openDungeonDoorsTo,
    type Passage,
    property,
} from './dungeon-navigation'
import { joinSocial } from './social-helpers'

const floors = [
    DEBUG_PROCEDURAL_CAVE_ID,
    ...[2, 3, 4, 5].map((floor) => `${DEBUG_PROCEDURAL_CAVE_ID}-floor-${floor}`),
]

export async function exerciseGeneratedCave(
    page: Page,
    readMap: (page: Page) => Promise<DungeonMap>
) {
    await joinSocial(page, 'debug-cave-explorer')
    await expectViewportFor(page, CENTER_LOCATION_ID)
    const route = [...floors, ...floors.slice(0, -1).reverse(), CENTER_LOCATION_ID]
    const visited = new Set<string>()
    for (const [leg, destination] of route.entries()) {
        await test.step(`Walk to ${destination}`, async () => {
            const map = await readMap(page)
            const passage = regularPassage(map, destination)
            if (leg > 0) await openDungeonDoorsTo(page, passage, map)
            await cross(page, passage, 60_000)
            await expectViewportFor(page, destination)
            if (destination !== CENTER_LOCATION_ID) {
                expect(mapObjects(await readMap(page), 'Dungeon rooms')).toHaveLength(9)
                visited.add(destination)
            }
        })
    }
    return visited.size
}

export async function exerciseGeneratedShortcut(
    page: Page,
    readMap: (page: Page) => Promise<DungeonMap>
) {
    await joinSocial(page, 'debug-stair-shortcut')
    const first = floors[0]!
    await expectViewportFor(page, CENTER_LOCATION_ID)
    await cross(page, regularPassage(await readMap(page), first))
    await expectViewportFor(page, first)

    for (const [index, upper] of floors.slice(0, -2).entries()) {
        const map = await readMap(page)
        const down = mapObjects(map, 'Dungeon passages').find(
            (passage) =>
                property(passage, 'skipsFloor') === true &&
                property(passage, 'direction') === 'down'
        )
        if (down) {
            const lower = floors[index + 2]!
            expect(property(down, 'destinationLocationId')).toBe(lower)
            await useShortcut(page, readMap, map, down, upper, lower)
            return page.evaluate(() => window.__ratataTest!.getState().location?.floor)
        }
        const next = floors[index + 1]!
        const primary = regularPassage(map, next)
        await openDungeonDoorsTo(page, primary, map)
        await cross(page, primary, 60_000)
        await expectViewportFor(page, next)
    }

    throw new Error('The generated proving-ground cave has no stair that skips a floor')
}

function regularPassage(map: DungeonMap, destination: string): Passage {
    const passage = mapObjects(map, 'Dungeon passages').find(
        (object) =>
            property(object, 'destinationLocationId') === destination &&
            property(object, 'alternate') !== true
    )
    assert(passage, `Main passage to ${destination}`)
    return passage
}

async function useShortcut(
    page: Page,
    readMap: (page: Page) => Promise<DungeonMap>,
    map: DungeonMap,
    down: Passage,
    upper: string,
    lower: string
) {
    expect(
        mapObjects(map, 'Dungeon passages').filter(
            (passage) => property(passage, 'direction') === 'down'
        )
    ).toHaveLength(3)
    await openDungeonDoorsTo(page, down, map)
    await cross(page, down, 60_000)
    await expectViewportFor(page, lower)
    const lowerMap = await readMap(page)
    const up = mapObjects(lowerMap, 'Dungeon passages').find(
        (passage) => property(passage, 'id') === property(down, 'destinationPassageId')
    )
    assert(up, 'The shortcut has its own return stair')
    expect(property(up, 'skipsFloor')).toBe(true)
    expect(property(up, 'direction')).toBe('up')
    expect(property(up, 'destinationLocationId')).toBe(upper)
    expect(property(up, 'destinationPassageId')).toBe(property(down, 'id'))
    await expectLanding(page, up)

    await openDungeonDoorsTo(page, up, lowerMap)
    await cross(page, up)
    await expectViewportFor(page, upper)
    await expectLanding(page, down)
}

async function expectLanding(page: Page, passage: Passage) {
    const position = await page.evaluate(() => window.__ratataTest!.getState().player!.position)
    expect(position).toEqual({ x: property(passage, 'arrivalX'), y: property(passage, 'arrivalY') })
}
