import assert from 'node:assert/strict'

import type { CharacterArchetype, GameEventPayload } from '@my-game-ratata/contracts'
import { expect, type Page } from '@playwright/test'

import {
    type DungeonDoor,
    dungeonDoors,
    dungeonDoorState,
    type DungeonMap,
    mapObjects,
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

    await readCombatRoomSigns(page, map)
    const armed = await inspectCombatRoom(page, map, armedDoor, 'skeleton')
    expect(armed.equipment.weapon?.itemId).toBe('old_sword')
    const zombie = await inspectCombatRoom(page, map, zombieDoor, 'fat_zombie')
    const slime = await inspectCombatRoom(page, map, slimeDoor, 'slime')
    const { enemy: unarmed, approach } = await openCombatRoom(page, map, unarmedDoor, 'skeleton')
    expect(unarmed.equipment.weapon).toBeUndefined()
    expect(unarmed.visualId).toBe('skeleton_swordless')
    await walkTo(
        page,
        { x: approach.x, y: unarmedDoor.y + unarmedDoor.height + 2.5 * map.tileheight },
        1
    )
    await expect
        .poll(
            () =>
                events.find(
                    ({ kind, actorId, targetId }) =>
                        kind === 'damage' && actorId === unarmed.id && targetId === playerId
                ),
            { timeout: 12_000 }
        )
        .toMatchObject({ attackOrigin: 'basic', delivery: 'melee_physical' })
    const punch = events.find(
        ({ kind, actorId, targetId }) =>
            kind === 'attack' && actorId === unarmed.id && targetId === playerId
    )
    expect(punch).toBeDefined()
    expect(punch?.abilityId).toBeUndefined()
    expect(punch?.audioCue).toBeUndefined()

    const encountered = [armed.id, zombie.id, slime.id, unarmed.id]
    expect(new Set(encountered).size).toBe(4)
    return encountered
}

async function readCombatRoomSigns(page: Page, map: DungeonMap): Promise<void> {
    const signs = mapObjects(map, 'World interactions')
        .filter((object) => object.type === 'sign')
        .sort((a, b) => a.x - b.x)
    const labels = ['Скелет с мечом', 'Жирный зомби', 'Слизень', 'Скелет без оружия']
    expect(signs).toHaveLength(labels.length)
    for (const [index, sign] of signs.entries()) {
        await walkTo(page, { x: sign.x + map.tilewidth / 2, y: sign.y + map.tileheight / 2 }, 1)
        await selectCombatCaveObject(page, String(property(sign, 'interactionId')))
        await page.keyboard.press('KeyF')
        const dialogue = page.getByRole('dialog', { name: `Табличка: ${labels[index]}` })
        await expect(dialogue).toBeVisible()
        await expect(dialogue).toContainText(labels[index]!)
        await page.keyboard.press('Escape')
        await expect(dialogue).toBeHidden()
    }
}

async function selectCombatCaveObject(page: Page, id: string): Promise<void> {
    await page.locator('canvas[data-game-canvas=true]').focus()
    const key = `world:${id}`
    await expect
        .poll(
            async () => {
                const selected = await page
                    .locator('.hotbar')
                    .getAttribute('data-selected-target-key')
                if (selected !== key) await page.keyboard.press('Tab')
                return selected
            },
            { intervals: [100] }
        )
        .toBe(key)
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
    await selectCombatCaveObject(page, id)
    await expect(page.locator('.hotbar')).toHaveAttribute(
        'data-selected-target-name',
        'Дверь подземелья'
    )
    await page.keyboard.press('KeyF')
    await expect.poll(() => dungeonDoorState(page, id)).toBe('open')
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
