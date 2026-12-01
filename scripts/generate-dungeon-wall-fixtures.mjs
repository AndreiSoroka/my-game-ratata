import {
    mapMessageText,
    mapObjectContent,
    mapTextProperties,
} from './generate-sign-text.mjs'

export const springWallGid = 2148
export const springBasinGid = 2180

const tileSize = 16
const prop = (name, type, value) => ({ name, type, value })

export function wallTorchId(locationId, x, y) {
    return `${locationId}:wall-torch:${x}:${y}`
}

export function wallFixtureObject(id, locationId, x, y, kind) {
    const spring = kind === 'spring'
    const content = spring
        ? mapObjectContent('spring.name', 'spring.text')
        : mapObjectContent('wallTorch.name')
    return {
        id,
        name: mapMessageText(content.nameKey),
        type: spring ? 'water' : 'wall_torch',
        x: x * tileSize,
        y: y * tileSize,
        width: tileSize,
        height: tileSize,
        rotation: 0,
        visible: true,
        properties: [
            prop(
                'interactionId',
                'string',
                spring
                    ? `${locationId}:water:spring:${x}:${y}`
                    : wallTorchId(locationId, x, y)
            ),
            prop('action', 'string', spring ? 'drink' : 'take'),
            prop(
                'text',
                'string',
                mapMessageText(content.textKey ?? content.nameKey)
            ),
            ...mapTextProperties(content),
            ...(spring ? [prop('waterSource', 'string', 'spring')] : []),
        ],
    }
}

export function dungeonInteractionLayer(map) {
    let layer = map.layers.find(({ name }) => name === 'World interactions')
    if (!layer) {
        layer = {
            id: map.nextlayerid++,
            name: 'World interactions',
            objects: [],
            type: 'objectgroup',
            draworder: 'topdown',
            opacity: 1,
            visible: false,
        }
        map.layers.push(layer)
    }
    return layer
}

export function stampSpring(furnishings, width, x, wallY) {
    const cell = wallY * width + x
    furnishings[cell] = springWallGid
    furnishings[cell + width] = springBasinGid
}
