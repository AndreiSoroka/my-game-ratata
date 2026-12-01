import {
    createPondDrinkingAreas,
    pondInteractionProperties,
} from './generate-pond-interactions.mjs'
import { placePondPlants } from './generate-pond-life.mjs'
import {
    mapMessageText,
    mapObjectContent,
    mapTextProperties,
} from './generate-sign-text.mjs'
import { terrainEdgeTile } from './generate-terrain.mjs'

const layouts = [
    { x: 27, y: 10, radiusX: 2.3, radiusY: 1.9 },
    { x: 37, y: 10, radiusX: 3.25, radiusY: 2.4, living: true },
    { x: 30, y: 22, radiusX: 5.5, radiusY: 4.5 },
    { x: 42, y: 30, radiusX: 6.25, radiusY: 5.4, living: true },
]

export function createDebugPonds(ctx, locationId) {
    const { width, height, at, terrain, solid, objects } = ctx
    const water = terrain.map((_, cell) => {
        const x = cell % width
        const y = Math.floor(cell / width)
        return layouts.some(
            (pond) =>
                ((x - pond.x) / pond.radiusX) ** 2 +
                    ((y - pond.y) / pond.radiusY) ** 2 <
                1
        )
    })
    for (const [cell, wet] of water.entries()) {
        if (!wet) continue
        const x = cell % width
        const y = Math.floor(cell / width)
        if (terrain[cell] || solid[cell] || objects[cell]) {
            throw new Error(`Debug pond overlaps another fixture at ${x}:${y}`)
        }
        terrain[cell] = terrainEdgeTile(water, width, height, x, y, 110)
        solid[cell] = 1
    }

    const livingCenters = layouts
        .filter((pond) => pond.living)
        .map(({ x, y }) => at(x, y))
    const livingPonds = placePondPlants(ctx, (ponds) =>
        ponds.filter((cells) =>
            livingCenters.some((center) => cells.includes(center))
        )
    )
    const ponds = createPondDrinkingAreas(ctx, (x, y) =>
        [
            [x - 1, y],
            [x + 1, y],
            [x, y - 1],
            [x, y + 1],
        ].some(
            ([px, py]) =>
                px >= 0 &&
                py >= 0 &&
                px < width &&
                py < height &&
                !solid[at(px, py)]
        )
    )
    const content = mapObjectContent('pond.name', 'pond.text')
    return ponds.map((pond, index) => ({
        id: 2060 + index,
        name: mapMessageText(content.nameKey),
        type: 'water',
        x: pond.x * 16,
        y: pond.y * 16,
        width: pond.width * 16,
        height: pond.height * 16,
        rotation: 0,
        visible: true,
        properties: [
            {
                name: 'interactionId',
                type: 'string',
                value: `${locationId}:water:pond:${pond.anchor}`,
            },
            { name: 'action', type: 'string', value: 'drink' },
            {
                name: 'text',
                type: 'string',
                value: mapMessageText(content.textKey),
            },
            ...mapTextProperties(content),
            ...pondInteractionProperties(
                pond.interactionAreas,
                livingPonds.has(pond.anchor)
            ),
        ],
    }))
}
