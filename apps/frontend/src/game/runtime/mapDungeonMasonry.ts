import {
    DUNGEON_MASONRY_SOURCE,
    type ViewportBounds,
    type WorldObjectBounds,
} from '@my-game-ratata/contracts'

import type { DungeonOcclusion } from './dungeonShadow'
import type { MapVisibility } from './mapVisibility'
import type { LoadedTileset, TiledTilesetRef } from './tiledMapAssets'

export interface DungeonMasonry {
    walls: readonly number[]
    firstgid: number
    passageTiles: ReadonlyMap<number, 'facade' | 'inner'>
    furnishings?: readonly number[]
    overhang?: { height: number; tiles: ReadonlyMap<number, readonly WorldObjectBounds[]> }
}

export function setDungeonMasonry(
    visibility: MapVisibility,
    walls: readonly number[],
    tilesets: readonly TiledTilesetRef[],
    furnishings: readonly number[] = [],
    atlases: readonly LoadedTileset[] = []
): void {
    const masonry = tilesets.find(({ source }) => source === DUNGEON_MASONRY_SOURCE)
    if (!masonry) return
    const surfaceExit = tilesets.find(
        ({ source }) => source === 'tilesets/Novogorod/dungeon-surface-exit.json'
    )?.firstgid
    const compactAscent = tilesets.find(
        ({ source }) => source === 'tilesets/Novogorod/dungeon-compact-ascent.json'
    )?.firstgid
    const passageTiles = new Map<number, 'facade' | 'inner'>()
    furnishings.forEach((gid, index) => {
        if (surfaceExit !== undefined && (gid === surfaceExit || gid === surfaceExit + 1)) {
            passageTiles.set(index, 'inner')
        } else if (
            gid === compactAscent ||
            (surfaceExit !== undefined && (gid === surfaceExit + 2 || gid === surfaceExit + 3))
        )
            passageTiles.set(index, 'facade')
    })
    const overhang = readOverhang(
        atlases.find(({ firstgid }) => firstgid === masonry.firstgid),
        visibility
    )
    visibility.dungeonMasonry = {
        walls,
        firstgid: masonry.firstgid,
        passageTiles,
        furnishings,
        overhang,
    }
}

function readOverhang(
    atlas: LoadedTileset | undefined,
    map: MapVisibility
): DungeonMasonry['overhang'] {
    if (!atlas) return
    const { image, tileset } = atlas
    const height = tileset.tileheight - map.tileHeight
    if (height <= 0) return
    const bitmap = document.createElement('canvas')
    bitmap.width = image.naturalWidth
    bitmap.height = image.naturalHeight
    const context = bitmap.getContext('2d')
    if (!context) return
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height)
    const tiles = new Map<number, WorldObjectBounds[]>()
    for (let tile = 0; tile < (tileset.tilecount ?? 0); tile++) {
        const x = (tile % tileset.columns) * tileset.tilewidth
        const y = Math.floor(tile / tileset.columns) * tileset.tileheight
        const strips = overhangStrips(data, bitmap.width, x, y, tileset.tilewidth, height)
        if (strips.length) tiles.set(atlas.firstgid + tile, strips)
    }
    return { height, tiles }
}

function overhangStrips(
    pixels: Uint8ClampedArray,
    stride: number,
    x: number,
    y: number,
    width: number,
    height: number
): WorldObjectBounds[] {
    const strips: WorldObjectBounds[] = []
    for (let row = 0; row < height; row++) {
        let start = 0
        for (let column = 0; column <= width; column++) {
            if (column < width && pixels[((y + row) * stride + x + column) * 4 + 3]) continue
            if (column > start)
                strips.push({ x: start, y: row - height, width: column - start, height: 1 })
            start = column + 1
        }
    }
    return strips
}

/** The cap owns its opaque pixels even where it overlaps an open floor cell. */
export function dungeonOverhangArea(map: MapVisibility, view: ViewportBounds): Path2D | undefined {
    const masonry = map.dungeonMasonry
    const overhang = masonry?.overhang
    if (!overhang) return
    const left = Math.max(0, Math.floor(view.left / map.tileWidth))
    const right = Math.min(map.width, Math.ceil(view.right / map.tileWidth))
    const top = Math.max(0, Math.floor(view.top / map.tileHeight))
    const bottom = Math.min(map.height, Math.ceil((view.bottom + overhang.height) / map.tileHeight))
    let path: Path2D | undefined
    for (let row = top; row < bottom; row++) {
        for (let column = left; column < right; column++) {
            const strips = overhang.tiles.get(masonry.walls[row * map.width + column] ?? 0)
            for (const { x, y, width, height } of strips ?? []) {
                path ??= new Path2D()
                path.rect(column * map.tileWidth + x, row * map.tileHeight + y, width, height)
            }
        }
    }
    return path
}

/** A visible side cap lets the observer read a sliver of the brick face below the turn. */
export function dungeonWallEdgeArea(
    map: MapVisibility,
    view: DungeonOcclusion
): Path2D | undefined {
    const { dungeonMasonry: masonry, tileWidth, tileHeight } = map
    const edgeWidth = masonry?.overhang?.height
    if (!masonry || !edgeWidth) return

    let path: Path2D | undefined
    for (const face of view.walls.values()) {
        if (!face.vertical || face.height !== edgeWidth) continue
        const top = face.y + edgeWidth
        const column = Math.floor(face.x / tileWidth)
        const cell = (top / tileHeight) * map.width + column
        if (masonry.furnishings?.[cell]) continue
        const wallLeft = column * tileWidth
        const left = face.x === wallLeft ? wallLeft : wallLeft + tileWidth - edgeWidth
        path ??= new Path2D()
        path.rect(left, top, edgeWidth, tileHeight)
    }
    return path
}
