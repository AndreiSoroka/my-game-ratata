import {
    createDungeonTowerPassage,
    generateDungeonMap,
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
        rooms:
            definition.floor === 2
                ? [ordinaryRoom, landingRoom]
                : [ordinaryRoom],
        ...(finalFloor ? { secret } : {}),
    })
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
    const y = ordinaryRoom.y
    const mountColumns = Array.from(
        { length: ordinaryRoom.width - 2 },
        (_, index) => ordinaryRoom.x + index + 1
    )
    for (const [index, preferred] of [7, 16].entries()) {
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
            properties: [{ name: 'radius', type: 'int', value: 110 }],
        })
    }
    map.nextobjectid = 112
    if (finalFloor)
        addSign(map, furnishings, {
            x: secret.entry.x + 1,
            y: secret.entry.y + 1,
            id: `${definition.id}:secret-sign`,
            content: mapObjectContent('debugSecret.name', 'debugSecret.name'),
        })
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
    return map
}

function addSign(map, furnishings, { x, y, id, content }) {
    const name = mapMessageText(content.nameKey)
    furnishings[y * map.width + x] = signTileset.firstgid + 83
    let layer = map.layers.find(({ name }) => name === 'World interactions')
    if (layer === undefined) {
        map.tilesets.push(signTileset)
        map.tilesets.sort((a, b) => a.firstgid - b.firstgid)
        layer = {
            id: map.nextlayerid++,
            name: 'World interactions',
            type: 'objectgroup',
            draworder: 'topdown',
            opacity: 1,
            visible: false,
            objects: [],
        }
        map.layers.push(layer)
    }
    layer.objects.push({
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
