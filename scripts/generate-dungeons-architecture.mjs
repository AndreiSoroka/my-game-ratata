import { doorInteraction } from './generate-interiors.mjs'
import { mapObjectContent } from './generate-sign-text.mjs'

const tileSize = 16
const columnTiles = [2213, 2245, 2277]
const columnFoot = 36
const cardinal = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
]

export function walkDistances({ at, height, solid, width }, start, extraWalls) {
    const distance = new Int16Array(width * height).fill(-1)
    const queue = [...start]
    for (const cell of queue) distance[cell] = 0
    for (const cell of queue) {
        const x = cell % width
        const y = Math.floor(cell / width)
        for (const [dx, dy] of cardinal) {
            const nx = x + dx
            const ny = y + dy
            const next = at(nx, ny)
            if (
                nx < 0 ||
                nx >= width ||
                ny < 0 ||
                ny >= height ||
                solid[next] ||
                extraWalls?.has(next) ||
                distance[next] !== -1
            )
                continue
            distance[next] = distance[cell] + 1
            queue.push(next)
        }
    }
    return distance
}

export function addDungeonArchitecture(grid, rooms, entrances, roll) {
    const chamber = addChamber(grid, rooms)
    const stairs = entrances.map(({ approach }) => approach[1])
    const stairTiles = new Set(
        entrances.flatMap(({ arch, approach, wall }) => [
            ...arch,
            ...approach,
            ...wall,
        ])
    )
    const gate = corridorGate(grid, rooms, stairs, stairTiles, roll)
    const doors = []
    if (chamber) doors.push({ ...chamber.door, kind: 'chamber' })
    if (gate) {
        grid.solid[gate.flank] = 1
        for (const cell of gate.approach) grid.solid[cell] = 0
        doors.push({ x: gate.x, y: gate.y, kind: 'corridor' })
    }
    return {
        chamber: chamber?.interior,
        doors,
        stairs,
        gateApproach: gate?.approach ?? [],
    }
}

function addChamber(grid, rooms) {
    const host = rooms
        .filter(({ width, height }) => width >= 12 && height >= 11)
        .sort((a, b) => b.width * b.height - a.width * a.height)[0]
    if (!host) return undefined

    // Keep a two-tile ring open outside the walls, including at stairs and corridor mouths.
    const width = Math.min(14, 2 * Math.floor((host.width - 4) / 2))
    const height = Math.min(9, host.height - 4)
    const left = host.x + Math.floor((host.width - width) / 2)
    const top = host.y + Math.floor((host.height - height) / 2)
    const right = left + width - 1
    const bottom = top + height - 1
    const doorX = left + width / 2 - 1
    const { at, solid } = grid
    for (let x = left; x <= right; x++) {
        solid[at(x, top)] = 1
        if (x !== doorX && x !== doorX + 1) solid[at(x, bottom)] = 1
    }
    for (let y = top + 1; y < bottom; y++) {
        solid[at(left, y)] = 1
        solid[at(right, y)] = 1
    }
    return {
        interior: {
            x: left + 1,
            y: top + 1,
            width: width - 2,
            height: height - 2,
        },
        door: { x: doorX, y: bottom },
    }
}

function corridorGate(grid, rooms, [entry, downstairs], stairTiles, roll) {
    const { width, height, at, solid } = grid
    const sites = []
    const straightRow = (x, y) =>
        solid[at(x - 2, y)] &&
        solid[at(x + 2, y)] &&
        [-1, 0, 1].every((dx) => !solid[at(x + dx, y)])
    for (let y = 2; y < height - 2; y++) {
        for (let x = 2; x < width - 2; x++) {
            if (solid[at(x, y)] || rooms.some((room) => nearRoom(room, x, y)))
                continue
            if (![-1, 0, 1].every((dy) => straightRow(x, y + dy))) continue
            const left = roll(2) === 0
            sites.push({
                x: left ? x - 1 : x,
                y,
                flank: at(left ? x + 1 : x - 1, y),
                lane: left ? x - 2 : x + 2,
                support: left ? x - 3 : x + 3,
                wide: [-2, 2].every((dy) => straightRow(x, y + dy)),
            })
        }
    }

    const openCount = solid.filter((cell) => !cell).length
    let optional
    while (sites.length) {
        const [site] = sites.splice(roll(sites.length), 1)
        const { x, y, flank, lane, support, wide } = site
        const threshold = [at(x, y), at(x + 1, y)]
        if ([flank, ...threshold].some((cell) => stairTiles.has(cell))) continue
        if (support < 0 || support >= width || !solid[at(support, y)]) continue
        for (const span of wide ? [2, 1] : [1]) {
            const approach = gateApproach(
                grid,
                rooms,
                lane,
                support,
                y,
                span,
                stairTiles
            )
            if (!approach) continue
            // Widen the landing but retain both masonry tiles outside the threshold.
            const widened = { ...grid, solid: solid.slice() }
            widened.solid[flank] = 1
            for (const cell of approach) widened.solid[cell] = 0
            const openFloor = openCount - 1 + approach.length
            const open = walkDistances(widened, [entry])
            if (reachableCount(open) !== openFloor) continue
            const reachable = walkDistances(
                widened,
                [entry],
                new Set(threshold)
            )
            const reachesNorth = reachable[threshold[0] - width] >= 0
            const reachesSouth = reachable[threshold[0] + width] >= 0
            if (reachesNorth === reachesSouth) continue
            const remaining =
                openFloor - threshold.length - reachableCount(reachable)
            if (remaining < 9) continue
            const gate = { x, y, flank, approach }
            if (downstairs === undefined || reachable[downstairs] < 0)
                return gate
            optional ??= gate
        }
    }
    return optional
}

function gateApproach(
    { at, height, solid },
    rooms,
    lane,
    support,
    y,
    span,
    stairTiles
) {
    const north = y - span - 1
    const south = y + span + 1
    if (north < 0 || south >= height) return undefined
    if (!solid[at(lane, north)] || !solid[at(lane, south)]) return undefined

    const approach = []
    for (let row = y - span; row <= y + span; row++) {
        if (row === y) continue
        const cell = at(lane, row)
        if (
            !solid[cell] ||
            !solid[at(support, row)] ||
            stairTiles.has(cell) ||
            rooms.some((room) => nearRoom(room, lane, row))
        )
            return undefined
        approach.push(cell)
    }
    return approach
}

function nearRoom(room, x, y) {
    return (
        x >= room.x - 2 &&
        x < room.x + room.width + 2 &&
        y >= room.y - 2 &&
        y < room.y + room.height + 2
    )
}

function reachableCount(distances) {
    return distances.reduce(
        (count, distance) => count + Number(distance >= 0),
        0
    )
}

export function dungeonDoorObjects(locationId, doors) {
    const defaultName = mapObjectContent('dungeonDoor.name').nameKey
    return doors.map(({ x, y, kind, nameKey = defaultName }, index) => ({
        ...doorInteraction(
            120 + index,
            locationId,
            `${kind}-${x}-${y}`,
            nameKey,
            [x, y],
            'closed',
            'dungeon'
        ),
        width: 2 * tileSize,
    }))
}

export function addDungeonColumns({
    grid,
    rooms,
    architecture,
    surfaces,
    points,
    spawns,
    locationId,
}) {
    const { at, solid } = grid
    const { chamber, doors, stairs } = architecture
    const reserved = new Set()
    for (const { x, y } of points) {
        const column = Math.floor(x / tileSize)
        const row = Math.floor(y / tileSize)
        for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++)
                reserved.add(at(column + dx, row + dy))
    }
    for (const { x, y } of doors) {
        for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 2; dx++) reserved.add(at(x + dx, y + dy))
    }
    const spawnCells = new Set(
        spawns.map(({ x, y }) =>
            at(Math.floor(x / tileSize), Math.floor(y / tileSize))
        )
    )

    const halls = rooms
        .slice()
        .sort((a, b) => b.width * b.height - a.width * a.height)
    if (chamber) halls.unshift(chamber)
    const openCount = solid.filter((cell) => !cell).length
    for (const hall of halls) {
        if (hall.width < 6 || hall.height < 5) continue
        const count = Math.min(4, Math.floor((hall.width - 2) / 2))
        const left = hall.x + Math.floor((hall.width - 1) / 2) - count + 1
        const columns = Array.from(
            { length: count },
            (_, index) => left + index * 2
        )
        const rows = Array.from(
            { length: hall.height - 4 },
            (_, index) => hall.y + 3 + index
        )
        const center = hall.y + Math.floor(hall.height / 2)
        rows.sort((a, b) => Math.abs(center - a) - Math.abs(center - b))
        for (const y of rows) {
            if (
                columns.some((x) =>
                    [y - 2, y - 1, y].some(
                        (row) => solid[at(x, row)] || reserved.has(at(x, row))
                    )
                )
            ) {
                continue
            }
            const bases = new Set(columns.map((x) => at(x, y)))
            if (
                [...bases].some((cell) => spawnCells.has(cell)) ||
                reachableCount(walkDistances(grid, [stairs[0]], bases)) !==
                    openCount - count
            )
                continue
            for (const base of bases) {
                solid[base] = 1
                surfaces[base] = 0
            }
            return columns.map((x, index) =>
                columnObject(140 + index, locationId, x, y)
            )
        }
    }
    return []
}

function columnObject(id, locationId, x, y) {
    const baseY = (y + 0.5) * tileSize
    return {
        id,
        name: 'dungeon-column',
        type: 'depth_prop',
        x: x * tileSize,
        y: baseY - columnFoot,
        width: tileSize,
        height: columnTiles.length * tileSize,
        rotation: 0,
        visible: true,
        properties: [
            {
                name: 'propId',
                type: 'string',
                value: `${locationId}:column:${x}:${y}`,
            },
            { name: 'baseY', type: 'float', value: baseY },
            { name: 'columns', type: 'int', value: 1 },
            {
                name: 'tiles',
                type: 'string',
                value: JSON.stringify(columnTiles),
            },
        ],
    }
}
