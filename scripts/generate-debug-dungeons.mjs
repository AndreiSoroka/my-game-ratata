import {
    createDungeonTowerPassage,
    generateDungeonMap,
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
        ['dungeon-debug-shallow', 'small'],
        ['dungeon-debug-deep', 'medium'],
        ['dungeon-debug-deepest', 'large'],
    ].map(([id, size], index) => ({
        id,
        name: mapMessageText(mapObjectContent(`${id}.name`).nameKey),
        size,
        surfaceLocationId,
        dangerLevel: 0,
        towerVariant: index,
        floorCount: index + 1,
    }))
}

export function debugDungeonEntrance(definition, x, y) {
    return {
        ...createDungeonTowerPassage(
            definition,
            x,
            y,
            70_000 + definition.towerVariant
        ),
        name: definition.name,
    }
}

export function generateDebugDungeonMap(definition, lootSeed, regionName) {
    const finalFloor = definition.floor === definition.floorCount
    const map = generateDungeonMap(definition, lootSeed, regionName, {
        width: 25,
        height: 25,
        rooms: [ordinaryRoom],
        ...(finalFloor ? { secret } : {}),
    })
    const furnishings = map.layers.find(
        ({ name }) => name === 'Exit arch and wall torches'
    ).data
    const lights = map.layers.find(({ name }) => name === 'Dungeon lights')
    for (const [index, x] of [7, 16].entries()) {
        const y = ordinaryRoom.y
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
            properties: [{ name: 'radius', type: 'int', value: 110 }],
        })
    }
    map.nextobjectid = 112
    if (finalFloor) addSecretSign(map, furnishings, definition.id)
    return map
}

function addSecretSign(map, furnishings, floorId) {
    const x = secret.entry.x + 1
    const y = secret.entry.y + 1
    const content = mapObjectContent('debugSecret.name', 'debugSecret.name')
    const name = mapMessageText(content.nameKey)
    furnishings[y * map.width + x] = signTileset.firstgid + 83
    map.tilesets.push(signTileset)
    map.tilesets.sort((a, b) => a.firstgid - b.firstgid)
    map.layers.push({
        id: 11,
        name: 'World interactions',
        type: 'objectgroup',
        draworder: 'topdown',
        opacity: 1,
        visible: false,
        objects: [
            {
                id: 112,
                name,
                type: 'sign',
                x: x * tileSize,
                y: y * tileSize,
                width: tileSize,
                height: tileSize,
                rotation: 0,
                visible: true,
                properties: [
                    {
                        name: 'interactionId',
                        type: 'string',
                        value: `${floorId}:secret-sign`,
                    },
                    { name: 'action', type: 'string', value: 'read' },
                    { name: 'text', type: 'string', value: name },
                    ...mapTextProperties(content),
                ],
            },
        ],
    })
    map.nextlayerid = 12
    map.nextobjectid = 113
}
