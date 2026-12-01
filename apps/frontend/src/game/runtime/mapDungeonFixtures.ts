import type { Vector2, WorldObjectSnapshot } from '@my-game-ratata/contracts'

import type { TiledLandmark } from './mapLandmarks'
import type { LoadedTileset, TiledTilesetRef } from './tiledMapAssets'

interface FixtureMap {
    width: number
    height: number
    tilewidth: number
    tileheight: number
    tilesets: readonly TiledTilesetRef[]
    properties?: { name: string; value: unknown }[]
    layers: { name: string; type: string; objects?: TiledLandmark[]; data?: number[] }[]
}

export interface DungeonFixtures {
    locationId: string
    atlas: HTMLImageElement
    springs: readonly Vector2[]
    takeTorches(objects: readonly WorldObjectSnapshot[]): ReadonlySet<string>
}

export function readDungeonFixtures(
    map: FixtureMap,
    tilesets: readonly LoadedTileset[],
    redraw: (cells: ReadonlySet<number>) => void
): DungeonFixtures | undefined {
    const locationId = map.properties?.find(({ name }) => name === 'locationId')?.value
    const atlasIndex = map.tilesets.findIndex(
        ({ source }) => source === 'tilesets/0x72Dungeon/dungeon.json'
    )
    const atlas = tilesets[atlasIndex]?.image
    if (typeof locationId !== 'string' || !atlas) return undefined

    const emptyHolder = map.tilesets.find(
        ({ source }) => source === 'tilesets/Novogorod/dungeon-props.json'
    )?.firstgid
    const furnishings = map.layers.find(({ name }) => name === 'Exit arch and wall torches')?.data
    const objects = map.layers.find(
        ({ type, name }) => type === 'objectgroup' && name === 'World interactions'
    )?.objects
    const { springs, torches } = fixtureLocations(map, objects ?? [])
    const alreadyTaken = new Set<string>()
    return {
        locationId,
        atlas,
        springs,
        takeTorches: (objects) => {
            const taken = new Set<string>()
            if (!furnishings || emptyHolder === undefined) return taken
            const changed = new Set<number>()
            for (const { id, kind, depleted } of objects) {
                if (kind !== 'wall_torch' || !depleted || alreadyTaken.has(id)) continue
                const cell = torches.get(id)
                if (cell === undefined) continue
                furnishings[cell] = emptyHolder
                changed.add(cell)
                taken.add(id)
                alreadyTaken.add(id)
            }
            if (changed.size > 0) redraw(changed)
            return taken
        },
    }
}

function fixtureLocations(map: FixtureMap, objects: readonly TiledLandmark[]) {
    const springs: Vector2[] = []
    const torches = new Map<string, number>()
    for (const { x, y, type, properties } of objects) {
        const column = x / map.tilewidth
        const row = y / map.tileheight
        if (!insideMap(map, column, row)) continue
        if (
            type === 'water' &&
            row + 1 < map.height &&
            properties?.some(({ name, value }) => name === 'waterSource' && value === 'spring')
        ) {
            springs.push({ x, y })
        }
        if (type === 'wall_torch') {
            const id = properties?.find(({ name }) => name === 'interactionId')?.value
            if (typeof id === 'string') torches.set(id, row * map.width + column)
        }
    }
    return { springs, torches }
}

function insideMap({ width, height }: FixtureMap, column: number, row: number): boolean {
    return (
        Number.isInteger(column) &&
        Number.isInteger(row) &&
        column >= 0 &&
        row >= 0 &&
        column < width &&
        row < height
    )
}
