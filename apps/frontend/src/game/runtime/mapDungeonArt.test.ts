import { DUNGEON_MASONRY_COLUMN_TILE } from '@my-game-ratata/contracts'
import { afterEach, expect, it, vi } from 'vitest'

import { readDungeonMasonryColumns } from './mapDungeonArt'
import { createDungeonRevealUpdater } from './mapDungeonReveals'
import type { MapVisibility } from './mapVisibility'

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

it('reconciles grounded columns when a secret patch reveals and removes masonry markers', () => {
    vi.stubGlobal(
        'Path2D',
        class {
            public readonly rect = vi.fn<Path2D['rect']>()
        }
    )
    const drawImage = vi.fn<CanvasRenderingContext2D['drawImage']>()
    const pixels = new Uint8ClampedArray(16 * 48 * 4)
    pixels[3] = 255
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        drawImage,
        getImageData: () => ({ data: pixels }),
    } as unknown as CanvasRenderingContext2D)

    const firstgid = 3240
    const marker = firstgid + DUNGEON_MASONRY_COLUMN_TILE
    const walls = Array<number>(25).fill(0)
    walls[7] = marker
    const solid = Array.from({ length: 25 }, (_, index) => [7, 11, 12].includes(index))
    const authoredFootprint = { x: 18, y: 36, width: 12, height: 4 }
    const map: MapVisibility = {
        width: 5,
        height: 5,
        tileWidth: 16,
        tileHeight: 16,
        solid,
        resourceBase: solid.slice(),
        dungeonMasonry: { firstgid, walls, passageTiles: new Map() },
        dungeonColumnFootprints: new Map([[11, authoredFootprint]]),
        dungeonRaisedSurfaces: [{ cells: [11], silhouette: new Path2D() }],
    }
    const atlas = document.createElement('img')
    const columns = readDungeonMasonryColumns(map, atlas, 'cave')!
    const initial = columns.props.get(7)
    expect(initial).toMatchObject({
        id: 'cave:masonry-column:2:1',
        kind: 'dungeon-column',
        x: 32,
        y: -12,
        baseY: 24,
        width: 16,
        height: 48,
    })
    expect(map.dungeonColumnFootprints?.get(7)).toEqual({ x: 34, y: 20, width: 12, height: 4 })
    expect(columns.props.has(12)).toBe(false)

    const reveal = createDungeonRevealUpdater({
        floor: Array<number>(25).fill(0),
        walls,
        visibility: map,
        footsteps: {
            width: 5,
            height: 5,
            tileWidth: 16,
            tileHeight: 16,
            surfaces: Array.from({ length: 25 }, () => 'stone'),
        },
        surfaceLegend: new Map(),
        hasTile: (gid) => gid === marker,
        redraw: columns.update,
    })

    const firstStage = {
        id: 'hidden',
        cells: [{ index: 12, solid: true, floorGid: 0, wallGid: marker, surfaceGid: 0 }],
    }
    expect(reveal([firstStage])).toBe(true)
    expect(reveal([firstStage])).toBe(false)
    expect(columns.props.get(7)).toBe(initial)
    expect(columns.props.get(12)).toMatchObject({
        id: 'cave:masonry-column:2:2',
        baseY: 40,
        bitmap: initial?.bitmap,
    })
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(atlas, 80, 80, 16, 48, 0, 0, 16, 48)
    expect(map.dungeonRaisedSurfaces?.map(({ cells }) => cells)).toEqual([[11], [7], [12]])
    expect(map.dungeonColumnFootprints?.get(12)).toEqual({ x: 34, y: 36, width: 12, height: 4 })
    expect(map.resourceBase?.[12]).toBe(true)

    expect(
        reveal([{ id: 'next', cells: [{ ...firstStage.cells[0]!, solid: false, wallGid: 0 }] }])
    ).toBe(true)
    expect(columns.props.has(12)).toBe(false)
    expect(map.dungeonColumnFootprints?.has(12)).toBe(false)
    expect(map.dungeonColumnFootprints?.get(11)).toEqual(authoredFootprint)
    expect(map.dungeonRaisedSurfaces?.map(({ cells }) => cells)).toEqual([[11], [7]])
})
