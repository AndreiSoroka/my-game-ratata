import assert from 'node:assert/strict'

import type { CharacterArchetype, GameEventPayload } from '@my-game-ratata/contracts'
import { expect, type Page } from '@playwright/test'

import {
    type DungeonDoor,
    dungeonDoors,
    dungeonDoorState,
    type DungeonMap,
    property,
    setDungeonDoor,
} from './dungeon-navigation'
import { walkTo } from './world-navigation'

export async function exerciseCombatCave(
    page: Page,
    map: DungeonMap,
    playerId: string,
    events: GameEventPayload[]
): Promise<string[]> {
    const doors = dungeonDoors(map).sort((a, b) => a.x - b.x)
    expect(doors).toHaveLength(4)
    const [armedDoor, zombieDoor, slimeDoor, unarmedDoor] = doors
    assert(armedDoor && zombieDoor && slimeDoor && unarmedDoor)

    const armed = await inspectCombatRoom(page, map, armedDoor, 'skeleton')
    expect(armed.equipment.weapon?.itemId).toBe('old_sword')
    const zombie = await inspectCombatRoom(page, map, zombieDoor, 'fat_zombie')
    const slime = await inspectCombatRoom(page, map, slimeDoor, 'slime')
    const { enemy: unarmed, approach } = await openCombatRoom(page, map, unarmedDoor, 'skeleton')
    expect(unarmed.equipment.weapon).toBeUndefined()
    await walkTo(
        page,
        { x: approach.x, y: unarmedDoor.y + unarmedDoor.height + 2.5 * map.tileheight },
        1
    )
    await expect
        .poll(
            () =>
                events.some(
                    ({ kind, actorId, targetId, abilityId }) =>
                        kind === 'attack' &&
                        actorId === unarmed.id &&
                        targetId === playerId &&
                        abilityId === 'skeleton_strike'
                ),
            { timeout: 12_000 }
        )
        .toBe(true)

    const encountered = [armed.id, zombie.id, slime.id, unarmed.id]
    expect(new Set(encountered).size).toBe(4)
    return encountered
}

async function inspectCombatRoom(
    page: Page,
    map: DungeonMap,
    door: DungeonDoor,
    archetype: CharacterArchetype
) {
    const { id, enemy } = await openCombatRoom(page, map, door, archetype)
    await setDungeonDoor(page, id, 'close')
    return enemy
}

async function openCombatRoom(
    page: Page,
    map: DungeonMap,
    door: DungeonDoor,
    archetype: CharacterArchetype
) {
    const id = String(property(door, 'interactionId'))
    const x = door.x + (3 * door.width) / 4
    const approach = { x, y: door.y - map.tileheight / 2 }
    await walkTo(page, approach, 1)
    await expect.poll(() => dungeonDoorState(page, id)).toBe('closed')
    await setDungeonDoor(page, id, 'open')
    const enemyHandle = await page.waitForFunction(
        ({ archetype, x, doorwayY, roomHalfWidth }) =>
            window
                .__ratataTest!.getState()
                .snapshot?.characters.find(
                    (actor) =>
                        actor.archetype === archetype &&
                        actor.relationship === 'hostile' &&
                        actor.alive &&
                        actor.position.y >= doorwayY &&
                        Math.abs(actor.position.x - x) <= roomHalfWidth
                ),
        { archetype, x, doorwayY: door.y, roomHalfWidth: 3 * map.tilewidth }
    )
    const enemy = await enemyHandle.jsonValue()
    assert(enemy)
    return { id, approach, enemy }
}
