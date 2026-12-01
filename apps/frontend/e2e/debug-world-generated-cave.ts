import assert from 'node:assert/strict'

import { CENTER_LOCATION_ID, DEBUG_PROCEDURAL_CAVE_ID } from '@my-game-ratata/contracts'
import { expect, type Page, test } from '@playwright/test'

import {
    cross,
    type DungeonMap,
    expectViewportFor,
    mapObjects,
    openDungeonDoorsTo,
    property,
} from './dungeon-navigation'
import { joinSocial } from './social-helpers'

export async function exerciseGeneratedCave(
    page: Page,
    readMap: (page: Page) => Promise<DungeonMap>
) {
    const id = DEBUG_PROCEDURAL_CAVE_ID
    await joinSocial(page, 'debug-cave-explorer')
    await expectViewportFor(page, CENTER_LOCATION_ID)
    const floors = [id, ...[2, 3, 4, 5].map((floor) => `${id}-floor-${floor}`)]
    const route = [...floors, ...floors.slice(0, -1).reverse(), CENTER_LOCATION_ID]
    const visited = new Set<string>()
    for (const [leg, destination] of route.entries()) {
        await test.step(`Walk to ${destination}`, async () => {
            const map = await readMap(page)
            const passage = mapObjects(map, 'Dungeon passages').find(
                (object) =>
                    property(object, 'destinationLocationId') === destination &&
                    property(object, 'alternate') !== true
            )
            assert(passage, `Main passage to ${destination}`)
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
