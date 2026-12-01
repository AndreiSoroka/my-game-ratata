import { ImageFiltering, ImageSourceAttributeConstants } from 'excalibur'

import { depthPropData } from './mapDepthProps'
import type { TiledLandmark } from './mapLandmarks'
import { terrainAtlasStart, type TerrainRegion } from './terrainAutotile'
import type { LoadedTileset } from './tiledMapAssets'

export const waterRockFrameCount = 6
const tileSize = 16

export interface AnimatedWaterRocks {
    atlas: HTMLImageElement
    regions: readonly TerrainRegion[]
}

interface WaterRockMap {
    width: number
    height: number
    tilewidth: number
    tileheight: number
    layers: readonly { name: string; data?: readonly number[] }[]
}

/** Bake the first frame onto the water surface and retain its animation positions. */
export function readWaterRocks(
    map: WaterRockMap,
    tilesets: readonly LoadedTileset[],
    depthObjects: readonly TiledLandmark[],
    bitmap: HTMLCanvasElement
): { animation: AnimatedWaterRocks; baked: ReadonlySet<TiledLandmark> } | undefined {
    const loaded = tilesets.find(({ tileset }) => tileset.name === 'water-rocks')
    const terrain = map.layers.find(({ name }) => name === 'Paths and ponds')?.data
    if (!loaded || !terrain || !validAtlas(loaded) || !mapUsesRockTiles(map)) return undefined

    const context = bitmap.getContext('2d')
    if (!context) return undefined
    const baked = new Set<TiledLandmark>()
    const regions: TerrainRegion[] = []
    for (const object of depthObjects) {
        const region = waterRockRegion(map, terrain, object, loaded.firstgid)
        if (region === undefined) continue
        context.drawImage(
            loaded.image,
            0,
            0,
            tileSize,
            tileSize,
            region.x,
            region.y,
            tileSize,
            tileSize
        )
        baked.add(object)
        regions.push(region)
    }
    if (regions.length === 0) return undefined
    loaded.image.setAttribute(ImageSourceAttributeConstants.Filtering, ImageFiltering.Pixel)
    return { animation: { atlas: loaded.image, regions }, baked }
}

function waterRockRegion(
    map: WaterRockMap,
    terrain: readonly number[],
    object: TiledLandmark,
    firstgid: number
): TerrainRegion | undefined {
    if (object.name !== 'water rock') return undefined
    const prop = depthPropData(object)
    if (!prop || prop.tiles.length !== 1 || prop.tiles[0] !== firstgid) return undefined
    const { x, y } = object
    if (prop.width !== tileSize || prop.height !== tileSize || !waterRockCell(map, terrain, x, y))
        return undefined
    return {
        x,
        y,
        width: tileSize,
        height: tileSize,
        sourceX: 0,
        sourceY: 0,
        sourceWidth: tileSize,
        sourceHeight: tileSize,
    }
}

function mapUsesRockTiles(map: WaterRockMap): boolean {
    return map.tilewidth === tileSize && map.tileheight === tileSize
}

function validAtlas({ image, tileset }: LoadedTileset): boolean {
    return (
        tileset.columns === waterRockFrameCount &&
        tileset.tilecount === waterRockFrameCount &&
        tileset.tilewidth === tileSize &&
        tileset.tileheight === tileSize &&
        image.naturalWidth === waterRockFrameCount * tileSize &&
        image.naturalHeight === tileSize
    )
}

function waterRockCell(
    map: WaterRockMap,
    terrain: readonly number[],
    x: number,
    y: number
): boolean {
    const column = x / tileSize
    const row = y / tileSize
    return (
        Number.isInteger(column) &&
        Number.isInteger(row) &&
        column >= 0 &&
        row >= 0 &&
        column < map.width &&
        row < map.height &&
        terrainAtlasStart(terrain[row * map.width + column] ?? 0) === 110
    )
}
