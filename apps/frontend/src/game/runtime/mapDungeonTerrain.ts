import type { MapDepthProp } from './mapDepthProps'
import {
    type DungeonMasonryColumns,
    readDungeonArt,
    readDungeonMasonryColumns,
} from './mapDungeonArt'
import { readDungeonFixtures } from './mapDungeonFixtures'
import { readDungeonLights } from './mapDungeonLights'
import { setDungeonMasonry } from './mapDungeonMasonry'
import { createDungeonRevealUpdater } from './mapDungeonReveals'
import type { TiledLandmark } from './mapLandmarks'
import { type FootstepMap, readFootstepLegend, readFootstepMap } from './mapSurfaces'
import { type MapVisibility, readMapVisibility } from './mapVisibility'
import type { RenderedTiledMap, TiledMap } from './tiledMap'
import { findTileset, type LoadedTileset } from './tiledMapAssets'
import { redrawDungeonTiles } from './tiledMapRendering'

export function readTiledTerrain(
    map: TiledMap,
    bitmap: HTMLCanvasElement,
    tilesets: LoadedTileset[],
    depthProps: readonly MapDepthProp[],
    mapName: string
) {
    const visibility = readMapVisibility(map)
    const walls = map.layers.find(({ name }) => name === 'Dungeon walls')?.data
    const furnishings = map.layers.find(({ name }) => name === 'Exit arch and wall torches')?.data
    if (walls) setDungeonMasonry(visibility, walls, map.tilesets, furnishings, tilesets)
    const locationId = map.properties?.find(({ name }) => name === 'locationId')?.value
    const art = readMapArt(
        map,
        tilesets,
        visibility,
        depthProps,
        typeof locationId === 'string' ? locationId : mapName
    )
    return { ...art, ...readTerrain(map, bitmap, tilesets, visibility, art.dungeonMasonryColumns) }
}

function readMapArt(
    map: TiledMap,
    tilesets: readonly LoadedTileset[],
    visibility: MapVisibility,
    depthProps: readonly MapDepthProp[],
    locationId: string
): Pick<RenderedTiledMap, 'facadeDoorIds' | 'dungeonDoorArt' | 'dungeonMasonryColumns'> {
    const interactions = map.layers.find(
        (layer) => layer.type === 'objectgroup' && layer.name === 'World interactions'
    )
    const doors = interactions?.objects?.filter(({ type }) => type === 'door') ?? []
    const facadeDoorIds = new Set(doorsWithAppearance(doors, 'facade').keys())
    const atlasIndex = map.tilesets.findIndex(
        ({ source }) => source === 'tilesets/0x72Dungeon/dungeon.json'
    )
    const atlas = tilesets[atlasIndex]?.image
    const dungeonDoorArt = readDungeonArt(
        visibility,
        depthProps,
        doorsWithAppearance(doors, 'dungeon'),
        atlas
    )
    return {
        facadeDoorIds,
        dungeonDoorArt,
        dungeonMasonryColumns: readDungeonMasonryColumns(visibility, atlas, locationId),
    }
}

function doorsWithAppearance(doors: readonly TiledLandmark[], appearance: string) {
    const result = new Map<string, TiledLandmark>()
    for (const door of doors) {
        const { properties } = door
        const style = properties?.find(({ name }) => name === 'doorAppearance')?.value
        if (style !== appearance) continue
        const id = properties?.find(({ name }) => name === 'interactionId')?.value
        if (typeof id === 'string') result.set(id, door)
    }
    return result
}

function readTerrain(
    map: TiledMap,
    bitmap: HTMLCanvasElement,
    tilesets: LoadedTileset[],
    visibility: MapVisibility,
    columns?: DungeonMasonryColumns
) {
    const dungeonLights = readDungeonLights(map)
    const footsteps = readFootstepMap(map)
    const applyDungeonReveals =
        dungeonLights === undefined
            ? undefined
            : dungeonUpdater(map, bitmap, tilesets, visibility, footsteps, columns)
    const dungeonFixtures =
        dungeonLights === undefined
            ? undefined
            : readDungeonFixtures(map, tilesets, (cells) =>
                  redrawDungeonTiles(bitmap, map, tilesets, cells)
              )
    return {
        dungeonLights,
        dungeonFixtures,
        footsteps,
        visibility,
        ...(applyDungeonReveals === undefined ? {} : { applyDungeonReveals }),
    }
}

function dungeonUpdater(
    map: TiledMap,
    bitmap: HTMLCanvasElement,
    tilesets: LoadedTileset[],
    visibility: MapVisibility,
    footsteps: FootstepMap,
    columns?: DungeonMasonryColumns
) {
    const floor = map.layers.find(({ name }) => name === 'Stone floor')?.data
    const walls = map.layers.find(({ name }) => name === 'Dungeon walls')?.data
    if (!floor || !walls) return undefined
    const surfaces = map.layers.find(({ name }) => name === 'Footstep surfaces')?.properties
    return createDungeonRevealUpdater({
        floor,
        walls,
        visibility,
        footsteps,
        surfaceLegend: readFootstepLegend(surfaces),
        hasTile: (gid) => {
            const atlas = findTileset(gid, tilesets)
            return (
                atlas !== undefined && gid - atlas.firstgid < (atlas.tileset.tilecount ?? Infinity)
            )
        },
        redraw: (indices) => {
            columns?.update(indices)
            redrawDungeonTiles(bitmap, map, tilesets, indices)
        },
    })
}
