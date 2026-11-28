import { recordProp } from './generate-depth.mjs'
import { walkDistances } from './generate-dungeons.mjs'

const mineGid = 3160
export const ironMineTileset = {
    firstgid: mineGid,
    source: 'tilesets/Novogorod/iron-mine.json',
}
const facadeTiles = [
    mineGid,
    mineGid + 1,
    mineGid + 2,
    mineGid + 3,
    mineGid + 4,
    mineGid + 5,
]
const faceTile = mineGid + 6
const footprintOffsets = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
    [0, 1],
]

/** The facade stays solid and visible when the ore face in front of it is depleted. */
export function addIronMine(ctx, locationId) {
    const {
        at,
        width,
        height,
        objects,
        structures,
        plants,
        solid,
        reserved,
        roads,
    } = ctx
    const border = [
        at(Math.floor(width / 2), 3),
        at(Math.floor(width / 2), height - 4),
        at(3, Math.floor(height / 2)),
        at(width - 4, Math.floor(height / 2)),
    ]
    const reachable = walkDistances(ctx, [border[0]])
    const fromRoad = walkDistances(
        ctx,
        roads.flatMap((road, cell) =>
            road && reachable[cell] >= 0 ? [cell] : []
        )
    )
    const clear = (cell) => !solid[cell] && !objects[cell] && !structures[cell]
    const candidates = []
    for (let y = 6; y < height - 7; y++) {
        for (let x = 6; x < width - 6; x++) {
            const approach = at(x, y + 2)
            if (fromRoad[approach] < 0 || !clear(approach)) continue
            const footprint = footprintOffsets.map(([dx, dy]) =>
                at(x + dx, y + dy)
            )
            if (
                footprint.some(
                    (cell) => reserved[cell] || roads[cell] || !clear(cell)
                )
            )
                continue
            candidates.push({ x, y, approach, footprint })
        }
    }
    const site = candidates
        .sort((a, b) => fromRoad[a.approach] - fromRoad[b.approach])
        .find(({ approach, footprint }) => {
            const after = walkDistances(ctx, [border[0]], new Set(footprint))
            return (
                after[approach] >= 0 &&
                border.every((cell) => reachable[cell] < 0 || after[cell] >= 0)
            )
        })
    if (!site) throw new Error(`No reachable iron mine site in ${locationId}`)

    const { x, y, footprint, approach } = site
    for (const [index, cell] of footprint.entries()) {
        objects[cell] =
            index < facadeTiles.length ? facadeTiles[index] : faceTile
        plants[cell] = 0
        reserved[cell] = true
        solid[cell] = 1
    }
    reserved[approach] = true
    recordProp(ctx, x - 1, y - 1, 3, 2, facadeTiles, 'iron mine')
    ctx.propPlacements.at(-1).semanticId = `${locationId}:mine:facade`
    recordProp(ctx, x, y + 1, 1, 1, [faceTile], 'iron ore')
    ctx.propPlacements.at(-1).semanticId = `${locationId}:mine:face`
}
