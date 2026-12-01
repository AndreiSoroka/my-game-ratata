import { PORTABLE_LIGHT_RADIUS } from '../contracts/src/portableLights.ts'
import {
    DEBUG_COMBAT_CAVE_ID,
    DEBUG_PROCEDURAL_CAVE_ID,
} from '../contracts/src/worldMapLabels.ts'
import {
    dungeonInteractionLayer,
    stampSpring,
    wallFixtureObject,
    wallTorchId,
} from './generate-dungeon-wall-fixtures.mjs'
import {
    createDungeonTowerPassage,
    generateDungeonMap,
    maximumDungeonFloorCount,
    wallTorchMounts,
} from './generate-dungeons.mjs'
import {
    mapMessageText,
    mapObjectContent,
    mapTextProperties,
} from './generate-sign-text.mjs'

const tileSize = 16
const ordinaryRoom = {
    x: 4,
    y: 14,
    width: 17,
    height: 7,
    centerX: 12,
    centerY: 17,
}
const landingRoom = {
    x: 4,
    y: 7,
    width: 5,
    height: 6,
    centerX: 6,
    centerY: 10,
    noSpawns: true,
}
const combatDoorRow = 12
const combatCaveEncounters = [
    {
        doorX: 6,
        type: 'skeleton',
        doorName: 'debugCombatCave.armedSkeletonDoor.name',
    },
    {
        doorX: 16,
        type: 'fat_zombie',
        doorName: 'debugCombatCave.fatZombieDoor.name',
    },
    { doorX: 26, type: 'slime', doorName: 'debugCombatCave.slimeDoor.name' },
    {
        doorX: 36,
        type: 'unarmed_skeleton',
        doorName: 'debugCombatCave.unarmedSkeletonDoor.name',
    },
]
const combatCaveLayout = {
    width: 45,
    height: 25,
    rooms: [
        { x: 4, y: 5, width: 37, height: 5, centerX: 22, centerY: 7 },
        ...combatCaveEncounters.map(({ doorX }) => ({
            x: doorX - 2,
            y: 15,
            width: 7,
            height: 7,
            centerX: doorX + 1,
            centerY: 18,
        })),
    ],
    corridors: combatCaveEncounters.flatMap(({ doorX }) => [
        { x: doorX, y: 10, width: 2, height: 5 },
        { x: doorX - 1, y: combatDoorRow - 1, width: 1, height: 1 },
    ]),
    doors: combatCaveEncounters.map(({ doorX }) => ({
        x: doorX,
        y: combatDoorRow,
        kind: 'corridor',
    })),
    spawns: combatCaveEncounters.map(({ doorX, type }) => ({
        x: doorX + 1,
        y: 18,
        type,
    })),
}
export const debugDungeonCollapses = {
    'dungeon-debug-deep': {
        position: { x: 136, y: 296 },
        destination: { x: 136, y: 168 },
        minimumWeightKg: 60,
    },
    'dungeon-debug-deepest': {
        position: { x: 136, y: 296 },
        destination: { x: 136, y: 168 },
        minimumWeightKg: 70,
    },
    'dungeon-debug-deepest-floor-2': {
        position: { x: 136, y: 264 },
        destination: { x: 248, y: 264 },
        minimumWeightKg: 60,
    },
}
export const debugDungeonSpike = {
    locationId: 'dungeon-debug-shallow',
    tileX: 10,
    tileY: 18,
}
const secret = {
    entry: { x: 17, y: 13 },
    rooms: [{ x: 14, y: 3, width: 7, height: 7 }],
    // Test the loot from the corridor, with a guarded encounter deeper inside.
    reward: {
        chest: { x: 17, y: 8 },
        guards: [
            { x: 14, y: 3 },
            { x: 20, y: 3 },
        ],
    },
    pillars: [
        { x: 15, y: 6 },
        { x: 19, y: 6 },
    ],
}
const signTileset = {
    firstgid: 512,
    source: 'tilesets/KenneyTinyTown/town.json',
}

export function debugDungeonDefinitions(surfaceLocationId) {
    return [
        ['dungeon-debug-shallow', 'small', 1],
        ['dungeon-debug-deep', 'medium', 2],
        ['dungeon-debug-deepest', 'large', 3],
        [DEBUG_COMBAT_CAVE_ID, 'small', 1],
        [DEBUG_PROCEDURAL_CAVE_ID, 'large', maximumDungeonFloorCount],
    ].map(([id, size, floorCount], index) => ({
        id,
        name: mapMessageText(mapObjectContent(`${id}.name`).nameKey),
        size,
        surfaceLocationId,
        dangerLevel: 0,
        towerVariant: index % 3,
        floorCount,
        ...(id === DEBUG_PROCEDURAL_CAVE_ID ? { useMaximumRooms: true } : {}),
    }))
}

export function debugDungeonEntrance(definition, x, y, index) {
    return {
        ...createDungeonTowerPassage(definition, x, y, 70_000 + index),
        name: definition.name,
    }
}

export function generateDebugDungeonMap(definition, lootSeed, regionName) {
    if (definition.dungeonId === DEBUG_PROCEDURAL_CAVE_ID)
        return generateDungeonMap(definition, lootSeed, regionName)

    const combatCave = definition.id === DEBUG_COMBAT_CAVE_ID
    const finalFloor = definition.floor === definition.floorCount
    const layout = combatCave
        ? combatCaveLayout
        : {
              width: 25,
              height: 25,
              rooms:
                  definition.floor === 2
                      ? [ordinaryRoom, landingRoom]
                      : [ordinaryRoom],
              ...(finalFloor ? { secret } : {}),
          }
    const map = generateDungeonMap(definition, lootSeed, regionName, layout)
    const layer = (name) => map.layers.find((layer) => layer.name === name)
    const furnishings = layer('Exit arch and wall torches').data
    const lights = layer('Dungeon lights')
    const canMountTorch = wallTorchMounts(
        map.width,
        layer('Collision').data,
        layer('Dungeon walls').data,
        furnishings,
        layer('Dungeon secrets')?.objects ?? []
    )
    const [entry] = layout.rooms
    const { y } = entry
    const mountColumns = Array.from(
        { length: entry.width - 2 },
        (_, index) => entry.x + index + 1
    )
    const preferredColumns = combatCave
        ? [entry.centerX - 10, entry.centerX + 10]
        : [7, 16]
    map.nextobjectid = Math.max(map.nextobjectid, 112)
    const interactions = dungeonInteractionLayer(map)
    for (const [index, preferred] of preferredColumns.entries()) {
        const x = mountColumns
            .filter((x) => canMountTorch(x, y))
            .sort(
                (a, b) => Math.abs(a - preferred) - Math.abs(b - preferred)
            )[0]
        if (x === undefined) continue
        furnishings[(y - 1) * map.width + x] = 3073
        lights.objects.push({
            id: 110 + index,
            type: 'torch',
            name: 'Настенный факел',
            x: (x + 0.5) * tileSize,
            y: y * tileSize + 3,
            point: true,
            width: 0,
            height: 0,
            rotation: 0,
            visible: true,
            properties: [
                {
                    name: 'radius',
                    type: 'int',
                    value: PORTABLE_LIGHT_RADIUS.torch,
                },
                {
                    name: 'torchId',
                    type: 'string',
                    value: wallTorchId(definition.id, x, y - 1),
                },
            ],
        })
        interactions.objects.push(
            wallFixtureObject(
                map.nextobjectid++,
                definition.id,
                x,
                y - 1,
                'torch'
            )
        )
    }
    if (layout.secret)
        addSign(map, furnishings, {
            x: layout.secret.entry.x + 1,
            y: layout.secret.entry.y + 1,
            id: `${definition.id}:secret-sign`,
            content: mapObjectContent('debugSecret.name', 'debugSecret.name'),
        })
    if (combatCave)
        for (const { doorX, doorName } of combatCaveEncounters) {
            addSign(map, furnishings, {
                x: doorX - 1,
                y: combatDoorRow - 1,
                id: `${definition.id}:door-sign:${doorX}`,
                content: mapObjectContent(doorName, doorName),
            })
        }
    const collapse = debugDungeonCollapses[definition.id]
    if (collapse)
        addSign(map, furnishings, {
            x: Math.floor(collapse.position.x / tileSize) - 1,
            y: Math.floor(collapse.position.y / tileSize),
            id: `${definition.id}:collapse-sign`,
            content: mapObjectContent(
                'debugCollapse.name',
                `debugCollapse${collapse.minimumWeightKg}.text`
            ),
        })
    if (definition.id === debugDungeonSpike.locationId) {
        addSign(map, furnishings, {
            x: debugDungeonSpike.tileX - 1,
            y: debugDungeonSpike.tileY,
            id: `${definition.id}:spike-warning`,
            content: mapObjectContent('debugSpikes.name', 'debugSpikes.text'),
        })
        const x = 19
        if (!canMountTorch(x, y) || furnishings[y * map.width + x])
            throw new Error('Invalid fixed dungeon spring')
        stampSpring(furnishings, map.width, x, y - 1)
        interactions.objects.push(
            wallFixtureObject(
                map.nextobjectid++,
                definition.id,
                x,
                y - 1,
                'spring'
            )
        )
    }
    return map
}

function addSign(map, furnishings, { x, y, id, content }) {
    const name = mapMessageText(content.nameKey)
    furnishings[y * map.width + x] = signTileset.firstgid + 83
    if (!map.tilesets.some(({ source }) => source === signTileset.source)) {
        map.tilesets.push(signTileset)
        map.tilesets.sort((a, b) => a.firstgid - b.firstgid)
    }
    dungeonInteractionLayer(map).objects.push({
        id: map.nextobjectid++,
        name,
        type: 'sign',
        x: x * tileSize,
        y: y * tileSize,
        width: tileSize,
        height: tileSize,
        rotation: 0,
        visible: true,
        properties: [
            { name: 'interactionId', type: 'string', value: id },
            { name: 'action', type: 'string', value: 'read' },
            {
                name: 'text',
                type: 'string',
                value: mapMessageText(content.textKey),
            },
            ...mapTextProperties(content),
        ],
    })
}
