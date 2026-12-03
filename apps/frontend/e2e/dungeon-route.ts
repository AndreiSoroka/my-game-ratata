import { REGION_NAME, type Vector2 } from '@my-game-ratata/contracts'
import { expect, type Page } from '@playwright/test'

import { generateDungeonFloorFeatures } from '../../../scripts/generate-dungeon-features.mjs'
import {
    type DungeonFloorDefinition,
    generateDungeonMap,
} from '../../../scripts/generate-dungeons.mjs'
import { isInsideTravelZone, travelZoneIntersectsBounds } from '../../backend/src/game/travelZone'
import {
    cross,
    crossDungeon,
    currentDungeonRouteStart,
    currentMap,
    type DungeonDoor,
    dungeonDoors,
    dungeonDoorState,
    type DungeonMap,
    dungeonPath,
    type Passage,
    passageZone,
    property,
    setDungeonDoor,
} from './dungeon-navigation'
import { walkTo } from './world-navigation'

export function generatedDungeonHazards(
    floors: readonly DungeonFloorDefinition[],
    seed: string
): ReadonlyMap<string, ReadonlySet<number>> {
    const features = generateDungeonFloorFeatures(
        floors.map((floor) => ({
            id: floor.id,
            map: generateDungeonMap(floor, seed, REGION_NAME),
        })),
        seed
    )
    return new Map(
        floors.map(({ id }) => [
            id,
            new Set([
                ...(features.spikes.get(id) ?? []).map(({ index }) => index),
                ...features.collapses
                    .filter(({ locationId }) => locationId === id)
                    .map(({ cell }) => cell),
            ]),
        ])
    )
}

export async function crossDungeonPassage(
    page: Page,
    target: Passage,
    hazards?: ReadonlySet<number>,
    loadedMap?: DungeonMap
): Promise<void> {
    if (!hazards?.size) {
        await crossDungeon(page, target)
        return
    }
    const map = loadedMap ?? (await currentMap(page))
    const { position, reveals } = await currentDungeonRouteStart(page)
    const zone = passageZone(target)
    const path = dungeonPath(map, position, target, reveals, hazards)
    const approach = path.findIndex(({ x, y }) =>
        travelZoneIntersectsBounds(zone, {
            x: x - map.tilewidth / 2,
            y: y - map.tileheight / 2,
            width: map.tilewidth,
            height: map.tileheight,
        })
    )
    expect(
        approach,
        'The planned route reaches the passage without crossing a hazard'
    ).toBeGreaterThanOrEqual(0)
    await followApproach(page, path.slice(0, approach), dungeonDoors(map))
    await cross(page, target)
}

async function followApproach(
    page: Page,
    steps: readonly Vector2[],
    doors: readonly DungeonDoor[]
) {
    for (const [index, point] of steps.entries()) {
        const after = steps[index + 1]
        const nextDoor = after === undefined ? undefined : doorAt(doors, after)
        if (index > 0 && (nextDoor || isWaypoint(steps[index - 1]!, after))) {
            await walkTo(page, point, 1)
        }
        if (nextDoor !== undefined) {
            const id = String(property(nextDoor, 'interactionId'))
            if ((await dungeonDoorState(page, id)) !== 'open') {
                await setDungeonDoor(page, id, 'open')
            }
        }
    }
}

function isWaypoint(before: Vector2, after: Vector2 | undefined): boolean {
    return after === undefined || (before.x !== after.x && before.y !== after.y)
}

function doorAt(doors: readonly DungeonDoor[], point: Vector2): DungeonDoor | undefined {
    return doors.find((door) => isInsideTravelZone(point, { position: door, triggerBounds: door }))
}
