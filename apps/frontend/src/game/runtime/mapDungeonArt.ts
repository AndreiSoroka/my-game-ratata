import type { Vector2, WorldObjectBounds } from '@my-game-ratata/contracts'
import { DUNGEON_MASONRY_COLUMN_TILE } from '@my-game-ratata/contracts'

import type { MapDepthProp } from './mapDepthProps'
import type { TiledLandmark } from './mapLandmarks'
import type { MapVisibility } from './mapVisibility'

export interface DungeonDoorArt {
    ids: ReadonlySet<string>
    open: HTMLCanvasElement
    closed: HTMLCanvasElement
}

export interface DungeonRaisedSurface {
    cells: readonly number[]
    silhouette: Path2D
}

export interface DungeonMasonryColumns {
    props: ReadonlyMap<number, MapDepthProp>
    update: (indices: Iterable<number>) => void
}

export function readDungeonArt(
    visibility: MapVisibility,
    props: readonly MapDepthProp[],
    doors: ReadonlyMap<string, TiledLandmark>,
    atlas?: HTMLImageElement
): DungeonDoorArt | undefined {
    if (!atlas) return undefined

    const { width, tileWidth, tileHeight } = visibility
    const cellAt = (x: number, y: number) =>
        Math.floor(y / tileHeight) * width + Math.floor(x / tileWidth)
    const columnFootprints = new Map<number, WorldObjectBounds>()
    const surfaces: DungeonRaisedSurface[] = []
    for (const prop of props) {
        if (prop.kind !== 'dungeon-column') continue
        const cell = cellAt(prop.x, prop.baseY)
        columnFootprints.set(cell, columnFootprint(prop))
        surfaces.push({ cells: [cell], silhouette: opaqueSilhouette(prop.bitmap, prop) })
    }

    visibility.dungeonColumnFootprints = columnFootprints
    visibility.dungeonRaisedSurfaces = surfaces
    if (doors.size === 0) return undefined

    const open = doorBitmap(atlas, 80)
    const closed = doorBitmap(atlas, 32)
    for (const { x, y } of doors.values()) {
        const cells = [cellAt(x, y), cellAt(x + tileWidth, y)]
        const position = { x, y: y + tileHeight - closed.height }
        surfaces.push({ cells, silhouette: opaqueSilhouette(closed, position) })
    }
    return { ids: new Set(doors.keys()), open, closed }
}

/** A revealed marker uses the same grounded sprite and shadow as an authored column. */
export function readDungeonMasonryColumns(
    visibility: MapVisibility,
    atlas: HTMLImageElement | undefined,
    locationId: string
): DungeonMasonryColumns | undefined {
    const masonry = visibility.dungeonMasonry
    if (!masonry || !atlas) return

    const marker = masonry.firstgid + DUNGEON_MASONRY_COLUMN_TILE
    const baseFootprints = visibility.dungeonColumnFootprints
    const baseSurfaces = visibility.dungeonRaisedSurfaces ?? []
    const footprints = new Map(baseFootprints)
    const surfaces = new Map<number, DungeonRaisedSurface>()
    const props = new Map<number, MapDepthProp>()
    let bitmap: HTMLCanvasElement | undefined
    const update = (indices: Iterable<number>) => {
        let changed = false
        const solid = visibility.resourceBase ?? visibility.solid
        for (const index of indices) {
            const isColumn = masonry.walls[index] === marker && solid[index] === true
            if (isColumn === props.has(index)) continue
            changed = true
            if (isColumn) {
                bitmap ??= columnBitmap(atlas)
                const prop = columnProp(visibility, locationId, index, bitmap)
                props.set(index, prop)
                footprints.set(index, columnFootprint(prop))
                surfaces.set(index, { cells: [index], silhouette: opaqueSilhouette(bitmap, prop) })
            } else {
                props.delete(index)
                surfaces.delete(index)
                const base = baseFootprints?.get(index)
                if (base) footprints.set(index, base)
                else footprints.delete(index)
            }
        }
        if (!changed) return
        visibility.dungeonColumnFootprints = footprints
        visibility.dungeonRaisedSurfaces = [...baseSurfaces, ...surfaces.values()]
    }

    update(masonry.walls.keys())
    return { props, update }
}

function columnProp(
    { width, tileWidth, tileHeight }: MapVisibility,
    locationId: string,
    index: number,
    bitmap: HTMLCanvasElement
): MapDepthProp {
    const column = index % width
    const row = Math.floor(index / width)
    const baseY = (row + 0.5) * tileHeight
    return {
        id: `${locationId}:masonry-column:${column}:${row}`,
        kind: 'dungeon-column',
        x: column * tileWidth,
        y: baseY - 36,
        width: bitmap.width,
        height: bitmap.height,
        baseY,
        bitmap,
    }
}

function columnBitmap(atlas: HTMLImageElement): HTMLCanvasElement {
    const bitmap = document.createElement('canvas')
    bitmap.width = 16
    bitmap.height = 48
    const { width, height } = bitmap
    bitmap.getContext('2d')?.drawImage(atlas, 80, 80, width, height, 0, 0, width, height)
    return bitmap
}

function columnFootprint({ x, baseY }: MapDepthProp): WorldObjectBounds {
    // The twelve-pixel stone plinth ends at baseY. Stray pixels below are its shadow.
    return { x: x + 2, y: baseY - 4, width: 12, height: 4 }
}

function doorBitmap(atlas: HTMLImageElement, x: number): HTMLCanvasElement {
    const bitmap = document.createElement('canvas')
    bitmap.width = 32
    bitmap.height = 48
    const { width, height } = bitmap
    bitmap.getContext('2d')?.drawImage(atlas, x, 224, width, height, 0, 0, width, height)
    return bitmap
}

function opaqueSilhouette(bitmap: HTMLCanvasElement, { x, y }: Vector2): Path2D {
    const { width, height } = bitmap
    const pixels = bitmap.getContext('2d')?.getImageData(0, 0, width, height).data
    const path = new Path2D()
    if (!pixels) return path
    // Cover only opaque sprite pixels, leaving the floor behind transparent pixels in shadow.
    for (let row = 0; row < height; row++) {
        let start = 0
        for (let col = 0; col <= width; col++) {
            if (col < width && pixels[(row * width + col) * 4 + 3] === 255) continue
            if (col > start) path.rect(x + start, y + row, col - start, 1)
            start = col + 1
        }
    }
    return path
}
