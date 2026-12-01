import { GENERATED_NPC_NAMES } from '../contracts/src/npcNames.ts'
import { PORTABLE_LIGHT_RADIUS } from '../contracts/src/portableLights.ts'
import { worldDungeonNames } from '../contracts/src/worldMapLabels.ts'
import { recordProp } from './generate-depth.mjs'
import {
    addDungeonArchitecture,
    addDungeonColumns,
    dungeonDoorObjects,
    walkDistances,
} from './generate-dungeons-architecture.mjs'
import {
    createSecretLayerObjects,
    secretReserveRows,
} from './generate-dungeons-secrets.mjs'
import {
    naturalWideStair,
    wideStairGid,
    wideStairShape,
    wideStairSides,
    wideStairTiles,
} from './generate-dungeon-stairs.mjs'
import {
    stampSpring,
    wallFixtureObject,
    wallTorchId,
} from './generate-dungeon-wall-fixtures.mjs'
import { fatZombieSpawnPoints } from './generate-dungeons-zombies.mjs'
import { pavingGid } from './generate-ground.mjs'

export { walkDistances } from './generate-dungeons-architecture.mjs'

const tileSize = 16
const originalGid = 2048
const propGid = 3072
const towerGid = 3074
const connectedWallsGid = 3101
const surfaceExitGid = 3157
const wallCornerGid = 3161
const doubleSideWall = wallCornerGid + 14
const doubleSideWallWithCap = wallCornerGid + 15
const originalTileset = {
    firstgid: originalGid,
    source: 'tilesets/0x72Dungeon/dungeon.json',
}
const propTileset = {
    firstgid: propGid,
    source: 'tilesets/Novogorod/dungeon-props.json',
}
const connectedWallsTileset = {
    firstgid: connectedWallsGid,
    source: 'tilesets/0x72Dungeon/low-walls.json',
}
const stairTileset = {
    firstgid: wideStairGid,
    source: 'tilesets/Novogorod/dungeon-wide-stairs.json',
}
const surfaceExitTileset = {
    firstgid: surfaceExitGid,
    source: 'tilesets/Novogorod/dungeon-surface-exit.json',
}
const wallCornerTileset = {
    firstgid: wallCornerGid,
    source: 'tilesets/Novogorod/dungeon-wall-corners.json',
}
export const towerTileset = {
    firstgid: towerGid,
    source: 'tilesets/Novogorod/dungeon-towers.json',
}

export function dungeonTowerGroundCell(column, row) {
    return (row === 1 && column === 1) || (row === 2 && column !== 1)
}

const profiles = {
    small: {
        columns: 3,
        rows: 2,
        cellWidth: 12,
        cellHeight: 13,
        minimum: 3,
        maximum: 9,
        maximumRooms: 5,
    },
    medium: {
        columns: 3,
        rows: 3,
        cellWidth: 21,
        cellHeight: 19,
        minimum: 5,
        maximum: 15,
        maximumRooms: 7,
    },
    large: {
        columns: 3,
        rows: 3,
        cellWidth: 37,
        cellHeight: 35,
        minimum: 8,
        maximum: 30,
        maximumRooms: 9,
    },
}
const dungeonTypes = ['small', 'large', 'medium-1', 'medium-2']
const floorCountThresholds = [30, 55, 80, 92, 100]
export const maximumDungeonFloorCount = floorCountThresholds.length
const spawnNames = {
    skeleton: GENERATED_NPC_NAMES.skeleton[0],
    fat_zombie: GENERATED_NPC_NAMES.fatZombie[0],
    slime: GENERATED_NPC_NAMES.slime[0],
    unarmed_skeleton: GENERATED_NPC_NAMES.skeleton[0],
}

export function seededRoll(seed) {
    let state = 2166136261
    for (const character of String(seed)) {
        state = Math.imul(state ^ character.charCodeAt(0), 16777619) >>> 0
    }
    return (limit) => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0
        return Math.floor((state / 4294967296) * limit)
    }
}

export function generateDungeonRegion(seed, surfaceLocations) {
    const roll = seededRoll(`dungeons:${seed}`)
    const locations = [...surfaceLocations]
    const count = 2 + roll(3)
    const firstTowerVariant = roll(3)
    return dungeonTypes.slice(0, count).map((id, index) => {
        const [surface] = locations.splice(roll(locations.length), 1)
        const dungeonId = `dungeon-${id}`
        const depthRoll = seededRoll(`${seed}:${dungeonId}:depth`)(100)
        return {
            id: dungeonId,
            name: worldDungeonNames[dungeonId][0],
            size: id.startsWith('medium') ? 'medium' : id,
            surfaceLocationId: surface.id,
            dangerLevel: surface.dangerLevel,
            towerVariant: (firstTowerVariant + index) % 3,
            floorCount:
                1 +
                floorCountThresholds.findIndex(
                    (threshold) => depthRoll < threshold
                ),
        }
    })
}

function dungeonFloorId(dungeonId, floor) {
    return floor === 1 ? dungeonId : `${dungeonId}-floor-${floor}`
}

export function generateDungeonFloors(dungeon) {
    return Array.from({ length: dungeon.floorCount }, (_, index) => ({
        ...dungeon,
        id: dungeonFloorId(dungeon.id, index + 1),
        dungeonId: dungeon.id,
        floor: index + 1,
    }))
}

const prop = (name, type, value) => ({ name, type, value })
const tileCenter = (tile) => (tile + 0.5) * tileSize
const originalTile = (x, y) => originalGid + y * 32 + x
const connectedWall = (x, y) => connectedWallsGid + y * 12 + x

function point(id, name, type, x, y, properties = []) {
    return {
        id,
        name,
        type,
        x,
        y,
        width: 0,
        height: 0,
        rotation: 0,
        visible: true,
        point: true,
        properties,
    }
}

function objectLayer(id, name, objects) {
    return {
        id,
        name,
        objects,
        type: 'objectgroup',
        draworder: 'topdown',
        opacity: 1,
        visible: false,
    }
}

function passage(id, link, x, y, arrivalX, arrivalY, trigger = []) {
    return point(
        id,
        link.name,
        'dungeon_passage',
        tileCenter(x),
        tileCenter(y),
        [
            prop('id', 'string', link.id),
            prop('destinationLocationId', 'string', link.destinationLocationId),
            prop('destinationPassageId', 'string', link.destinationPassageId),
            prop('direction', 'string', link.direction),
            prop('arrivalX', 'int', tileCenter(arrivalX)),
            prop('arrivalY', 'int', tileCenter(arrivalY)),
            ...(link.radius === undefined
                ? []
                : [prop('triggerRadius', 'int', link.radius)]),
            ...trigger,
        ]
    )
}

function stairTrigger(arch, width) {
    const topLeft = Math.min(...arch)
    return rectangularTrigger(topLeft % width, Math.floor(topLeft / width), 2)
}

function rectangularTrigger(x, y, tiles) {
    return [
        prop('triggerX', 'int', x * tileSize),
        prop('triggerY', 'int', y * tileSize),
        prop('triggerWidth', 'int', tiles * tileSize),
        prop('triggerHeight', 'int', tiles * tileSize),
    ]
}

export function addDungeonTower(
    ctx,
    definition,
    buildings,
    landmarks,
    anchors
) {
    const {
        at,
        width,
        height,
        plants,
        structures,
        objects,
        solid,
        reserved,
        roads,
        terrain,
    } = ctx
    const border = [at(Math.floor(width / 2), 3)]
    const reachable = walkDistances(ctx, border)
    const distance = walkDistances(
        ctx,
        roads.flatMap((road, cell) =>
            road && reachable[cell] >= 0 ? [cell] : []
        )
    )
    const roll = seededRoll(
        `${definition.id}:${definition.surfaceLocationId}:tower`
    )
    const protectedCells = new Set()
    for (const object of [...buildings, ...landmarks, ...anchors]) {
        const minX = Math.floor(object.x / tileSize)
        const minY = Math.floor(object.y / tileSize)
        const maxX = minX + Math.ceil(object.width / tileSize)
        const maxY = minY + Math.ceil(object.height / tileSize)
        for (let y = minY - 1; y <= maxY + 1; y++)
            for (let x = minX - 1; x <= maxX + 1; x++)
                protectedCells.add(at(x, y))
    }
    const candidates = []
    for (let y = 7; y < height - 6; y++) {
        for (let x = 5; x < width - 5; x++) {
            const approach = at(x, y + 1)
            if (
                distance[approach] < 0 ||
                protectedCells.has(approach) ||
                objects[approach] ||
                structures[approach]
            )
                continue
            const footprint = []
            for (let dy = -2; dy <= 0; dy++) {
                for (let dx = -1; dx <= 1; dx++)
                    footprint.push(at(x + dx, y + dy))
            }
            if (
                footprint.some(
                    (cell) =>
                        roads[cell] ||
                        protectedCells.has(cell) ||
                        structures[cell] ||
                        (solid[cell] && !objects[cell])
                )
            )
                continue
            // Keep settlement reservations. Only the open border strip can act
            // as a fallback when the preferred sites have no room for a tower.
            const overlapsReservation = footprint.some((cell) => reserved[cell])
            if (overlapsReservation && y > 9) continue
            const clearing = footprint.filter((cell) => objects[cell]).length
            candidates.push({
                x,
                y,
                approach,
                footprint,
                score:
                    (overlapsReservation ? 10_000 : 0) +
                    clearing * 30 +
                    distance[approach] * 5 +
                    roll(40),
            })
        }
    }
    const best = candidates
        .sort((a, b) => a.score - b.score)
        .find(
            ({ footprint, approach }) =>
                walkDistances(ctx, border, new Set(footprint))[approach] >= 0
        )
    if (!best)
        throw new Error(
            `No reachable dungeon tower site in ${definition.surfaceLocationId}`
        )
    const { x, y } = best
    const tiles = []
    for (let dy = 0; dy < 3; dy++) {
        for (let dx = 0; dx < 3; dx++) {
            const cell = at(x + dx - 1, y + dy - 2)
            const tile = towerGid + dy * 9 + definition.towerVariant * 3 + dx
            tiles.push(tile)
            objects[cell] = tile
            plants[cell] = 0
            reserved[cell] = true
            solid[cell] = Number(dungeonTowerGroundCell(dx, dy))
        }
    }
    for (const dy of [0, 1]) {
        const cell = at(x, y + dy)
        terrain[cell] = pavingGid
        plants[cell] = 0
        reserved[cell] = true
    }
    recordProp(ctx, x - 1, y - 2, 3, 3, tiles, 'dungeon tower')
    return objectLayer(22, 'Dungeon passages', [
        createDungeonTowerPassage(definition, x, y, 70000),
    ])
}

export function createDungeonTowerPassage(definition, x, y, id) {
    return passage(
        id,
        {
            id: `${definition.id}:entrance`,
            name: 'Вход в подземелье',
            destinationLocationId: definition.id,
            destinationPassageId: `${definition.id}:exit`,
            direction: 'down',
        },
        x,
        y,
        x,
        y + 1,
        rectangularTrigger(x, y, 1)
    )
}

function createRooms(profile, roll, size, totalRooms, needsSecondLanding) {
    const { columns, rows, cellWidth, cellHeight, minimum, maximum } = profile
    const slots = Array.from({ length: columns * rows }, (_, index) => index)
    const entrySlot = slots.splice(columns * (rows - 1) + roll(columns), 1)[0]
    const selected = [entrySlot]
    while (selected.length < totalRooms)
        selected.push(slots.splice(roll(slots.length), 1)[0])
    if (size === 'large') {
        const topSlot = selected.findIndex((slot) => slot < columns)
        if (topSlot > 1)
            [selected[1], selected[topSlot]] = [selected[topSlot], selected[1]]
    }
    return selected.map((slot, index) => {
        const widthRoll = minimum + roll(maximum - minimum + 1)
        const heightRoll = minimum + roll(maximum - minimum + 1)
        const landing = index === 0 || (index === 2 && needsSecondLanding)
        const width =
            index === 1 && size === 'large'
                ? 30
                : index === 1 && size === 'small'
                  ? 3
                  : landing
                    ? Math.max(5, widthRoll)
                    : widthRoll
        const height =
            index === 1 && size === 'large'
                ? 30
                : index === 1 && size === 'small'
                  ? 3
                  : landing
                    ? Math.max(5, heightRoll)
                    : heightRoll
        const x = 5 + (slot % columns) * cellWidth + roll(cellWidth - width - 3)
        const y =
            secretReserveRows +
            5 +
            Math.floor(slot / columns) * cellHeight +
            roll(cellHeight - height - 3)
        return {
            x,
            y,
            width,
            height,
            centerX: x + Math.floor(width / 2),
            centerY: y + Math.floor(height / 2),
        }
    })
}

function connectRooms(rooms, carve, roll) {
    const reached = [rooms[0]]
    const remaining = rooms.slice(1)
    while (remaining.length) {
        let best
        for (const origin of reached) {
            for (const [index, destination] of remaining.entries()) {
                const distance =
                    Math.abs(destination.centerX - origin.centerX) +
                    Math.abs(destination.centerY - origin.centerY)
                if (!best || distance < best.distance)
                    best = { origin, destination, index, distance }
            }
        }
        const { origin, destination, index } = best
        let x = origin.centerX
        let y = origin.centerY
        const goalX = destination.centerX
        const goalY = destination.centerY
        const horizontal = roll(2) === 0
        while (x !== goalX || y !== goalY) {
            if (y === goalY || (horizontal && x !== goalX))
                x += Math.sign(goalX - x)
            else y += Math.sign(goalY - y)
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) carve(x + dx, y + dy)
        }
        reached.push(...remaining.splice(index, 1))
    }
}

function wallTile(open, x, y) {
    const left = open(x - 1, y)
    const right = open(x + 1, y)
    if (open(x, y + 1)) return originalTile(left ? 1 : right ? 3 : 2, 1)
    if (open(x, y - 1))
        return left || right
            ? connectedWall(left ? 4 : 7, 1)
            : connectedWall(5, 3)
    // The straight side pieces run the full height at the edge facing the floor.
    if (left && right) return doubleSideWall
    if (left) return originalTile(2, 10)
    if (right) return originalTile(3, 10)
    return open(x, y + 2) ? originalTile(2, 0) : 0
}

function isSouthWallFace(gid) {
    return gid >= originalTile(1, 1) && gid <= originalTile(3, 1)
}

export function wallTorchMounts(width, solid, walls, furnishings, secrets) {
    const straightFace = originalTile(2, 1)
    const changedMounts = new Set()
    for (const secret of secrets) {
        const tiles = secret.properties.find(({ name }) => name === 'tiles')
        for (const { index, solid, wallGid } of JSON.parse(tiles.value)) {
            if (!solid || !isSouthWallFace(wallGid)) changedMounts.add(index)
            // This furnishing is painted onto the south face. A revealed floor
            // behind straight masonry would make the same sprite visible from the north.
            if (!solid && walls[index + width] === straightFace)
                changedMounts.add(index + width)
        }
    }
    return (x, y) => {
        const mount = (y - 1) * width + x
        return (
            solid[mount] === 1 &&
            (walls[mount] !== straightFace || solid[mount - width] === 1) &&
            solid[mount + width] === 0 &&
            isSouthWallFace(walls[mount]) &&
            furnishings[mount] === 0 &&
            !changedMounts.has(mount)
        )
    }
}

function cornerWallTile(open, floor, x, y) {
    if (floor(x + 1, y + 1)) return wallCornerGid + 2
    if (floor(x - 1, y + 1)) return wallCornerGid + 3
    if (floor(x + 1, y - 1)) return wallCornerGid + 4
    if (floor(x - 1, y - 1)) return wallCornerGid + 5
    // The north cap is a separate tile directly above the corner facade.
    if (open(x + 1, y + 1) || open(x - 1, y + 1)) return 0
    if (floor(x + 1, y + 2)) return wallCornerGid
    return floor(x - 1, y + 2) ? wallCornerGid + 1 : 0
}

function roomDoorway(room, grid, outward, wide = false) {
    const { at, solid } = grid
    const y = outward < 0 ? room.y - 1 : room.y + room.height
    const open = (x, row) => solid[at(x, row)] === 0
    const openCells = (x, row) =>
        Number(open(x, row)) + Number(open(x + 1, row))
    const candidates = Array.from({ length: room.width - 1 }, (_, index) => {
        const x = room.x + index
        return {
            x,
            openFlanks: Number(open(x - 1, y)) + Number(open(x + 2, y)),
            wallOverlap: openCells(x, y + 2 * outward),
            archOverlap: openCells(x, y + outward) + openCells(x, y),
            distance: Math.abs(x + 0.5 - room.centerX),
        }
    })
    candidates.sort(
        (a, b) =>
            a.openFlanks - b.openFlanks ||
            a.wallOverlap - b.wallOverlap ||
            a.archOverlap - b.archOverlap ||
            a.distance - b.distance
    )
    for (const { x, openFlanks } of candidates) {
        if (wide) {
            const stair = wideStairShape(
                room,
                grid,
                outward < 0 ? 'south' : 'north',
                x - room.x
            )
            if (
                stair.wall.every((cell) => solid[cell]) ||
                doorwayKeepsRoutes(grid, room, stair.arch, stair.wall)
            ) {
                return stair
            }
            continue
        }
        const arch = [
            at(x, y + outward),
            at(x + 1, y + outward),
            at(x, y),
            at(x + 1, y),
        ]
        const backing = [at(x, y + 2 * outward), at(x + 1, y + 2 * outward)]
        const flanks =
            openFlanks === 2 ? [at(x - 1, y), at(x + 2, y)] : [undefined]
        for (const flank of flanks) {
            const wall = flank === undefined ? backing : [...backing, flank]
            if (
                wall.every((cell) => solid[cell]) ||
                doorwayKeepsRoutes(grid, room, arch, wall)
            ) {
                return {
                    x: x + 0.5,
                    y,
                    arrivalX: x + 0.5,
                    arrivalY: y - outward,
                    approach: [at(x, y - outward), at(x + 1, y - outward)],
                    arch,
                    backing,
                    wall,
                }
            }
        }
    }
    throw new Error('Dungeon entrance room has no connected doorway')
}

function doorwayKeepsRoutes(grid, room, arch, wall) {
    const solid = grid.solid.slice()
    for (const cell of arch) solid[cell] = 0
    for (const cell of wall) solid[cell] = 1
    const distances = walkDistances({ ...grid, solid }, [
        grid.at(room.centerX, room.centerY),
    ])
    return solid.every((blocked, cell) => blocked || distances[cell] >= 0)
}

function roomDistance(a, b) {
    return Math.abs(a.centerX - b.centerX) + Math.abs(a.centerY - b.centerY)
}

function floorLinks(definition) {
    const { id, dungeonId = id, floor = 1, floorCount } = definition
    const up = {
        id: `${id}:${floor === 1 ? 'exit' : 'up'}`,
        destinationLocationId:
            floor === 1
                ? definition.surfaceLocationId
                : dungeonFloorId(dungeonId, floor - 1),
        destinationPassageId:
            floor === 1
                ? `${dungeonId}:entrance`
                : `${dungeonFloorId(dungeonId, floor - 1)}:down`,
        direction: 'up',
        name: floor === 1 ? 'Выход на поверхность' : 'Лестница наверх',
        surfaceExit: floor === 1,
        radius: floor === 1 ? 12 : undefined,
    }
    if (floor >= floorCount) return [up]
    const lowerFloorId = dungeonFloorId(dungeonId, floor + 1)
    return [
        up,
        {
            id: `${id}:down`,
            destinationLocationId: lowerFloorId,
            destinationPassageId: `${lowerFloorId}:up`,
            direction: 'down',
            name: 'Лестница вниз',
        },
    ]
}

function carvePassages(links, rooms, grid, fixed, roll) {
    const entry = rooms[0]
    const distant = rooms
        .slice(1)
        .sort((a, b) => roomDistance(b, entry) - roomDistance(a, entry))
    const preferred =
        distant.find(({ width, height }) => width >= 5 && height >= 5) ??
        rooms[1] ??
        entry
    const surface = links[0].surfaceExit
    const commit = ({ arch, wall }) => {
        for (const cell of arch) grid.solid[cell] = 0
        for (const cell of wall) grid.solid[cell] = 1
    }

    if (fixed) {
        const up = roomDoorway(entry, grid, -1, !surface)
        commit(up)
        if (links.length === 1) return [{ ...up, room: entry, link: links[0] }]
        const down = roomDoorway(preferred, grid, 1, true)
        commit(down)
        return [
            { ...up, room: entry, link: links[0] },
            { ...down, link: links[1] },
        ]
    }

    const orientationOrder = () => {
        const start = roll(wideStairSides.length)
        return [
            ...wideStairSides.slice(start),
            ...wideStairSides.slice(0, start),
        ]
    }
    let up = surface
        ? { ...roomDoorway(entry, grid, -1), room: entry }
        : naturalWideStair(rooms, grid, orientationOrder())
    const reserved = (stair) =>
        new Set(stair ? [...stair.arch, ...stair.wall, ...stair.approach] : [])
    const downRooms = [
        preferred,
        ...distant.filter((room) => room !== preferred),
    ]
    if (entry !== preferred) downRooms.push(entry)
    let down =
        links[1] && up
            ? naturalWideStair(
                  downRooms,
                  grid,
                  orientationOrder(),
                  reserved(up)
              )
            : undefined
    if (!up || (links[1] && !down)) {
        // The three-wide corridors cannot extend beyond the outer room edges.
        // Opposite extremes guarantee two independent recesses even in one room.
        const northernmost = rooms.reduce((a, b) => (a.y <= b.y ? a : b))
        const southernmost = rooms.reduce((a, b) =>
            a.y + a.height >= b.y + b.height ? a : b
        )
        if (!surface) up = naturalWideStair([northernmost], grid, ['south'])
        if (links[1])
            down = naturalWideStair(
                [southernmost],
                grid,
                ['north'],
                reserved(up)
            )
    }
    if (!up || (links[1] && !down))
        throw new Error('No safe dungeon staircase placement')
    commit(up)
    if (!down) return [{ ...up, link: links[0] }]
    commit(down)
    return [
        { ...up, link: links[0] },
        { ...down, link: links[1] },
    ]
}

function passageTiles(entrance) {
    if (entrance.link.surfaceExit) {
        return [
            surfaceExitGid,
            surfaceExitGid + 1,
            surfaceExitGid + 2,
            surfaceExitGid + 3,
        ]
    }
    return wideStairTiles(entrance)
}

function wallGids(
    { width, height, at, solid },
    upperSteps,
    passageCells,
    secretMouths
) {
    const walls = Array(solid.length).fill(0)
    // The upper steps sit behind the wall face and must not interrupt its cap.
    const open = (x, y) => solid[at(x, y)] === 0 && !upperSteps.has(at(x, y))
    const floor = (x, y) => open(x, y) && !passageCells.has(at(x, y))
    for (let y = 1; y < height - 1; y++)
        for (let x = 1; x < width - 1; x++) {
            const cell = at(x, y)
            if (solid[cell])
                walls[cell] =
                    wallTile(open, x, y) || cornerWallTile(open, floor, x, y)
        }
    // Thin walls have a floor tile above the face. Draw the four-pixel top course
    // over that floor fringe so the corridor shoulder joins the side masonry.
    for (let y = 2; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            if (!isSouthWallFace(walls[at(x, y)]) || !floor(x, y + 1)) continue
            const cap = at(x, y - 1)
            if (floor(x, y - 1)) walls[cap] = originalTile(2, 0)
            else if (walls[cap] === originalTile(3, 10))
                walls[cap] = wallCornerGid + 6
            else if (walls[cap] === originalTile(2, 10))
                walls[cap] = wallCornerGid + 7
            else if (walls[cap] === doubleSideWall)
                walls[cap] = doubleSideWallWithCap
        }
    }
    for (let y = 1; y < height - 2; y++) {
        for (let x = 1; x < width - 1; x++) {
            const cell = at(x, y)
            const below = walls[cell + width]
            // Continue the brick courses through the turn, including where the
            // side rail ends here or meets a facade rather than another rail.
            if (walls[cell] === connectedWall(7, 1))
                walls[cell] =
                    wallCornerGid +
                    (below === originalTile(3, 10) || below === doubleSideWall
                        ? 10
                        : 13)
            if (walls[cell] === connectedWall(4, 1))
                walls[cell] =
                    wallCornerGid +
                    (below === originalTile(2, 10) || below === doubleSideWall
                        ? 11
                        : 12)
        }
    }
    for (const { x, y } of secretMouths) {
        if (!open(x, y) || !open(x, y - 1)) continue
        // A newly exposed side face must retain the room's cap along its base.
        for (const [index, side] of [-1, 1].entries()) {
            const column = x + side
            if (!open(column, y + 1)) continue
            const cell = at(column, y - 1)
            const sideWall = originalTile(side === -1 ? 3 : 2, 10)
            if (walls[cell] === sideWall)
                walls[cell] = wallCornerGid + 6 + index
            else if (walls[cell] === doubleSideWall)
                walls[cell] = doubleSideWallWithCap
        }
    }
    return walls
}

const stairCopingLayerName = 'Dungeon stair coping'

function stairWalls(walls, entrances, { solid, width }) {
    const southFace = originalTile(2, 1)
    const northFace = connectedWall(5, 3)
    const westRail = originalTile(3, 10)
    const eastRail = originalTile(2, 10)
    for (const { entrySide, flanks, backing } of entrances) {
        if (entrySide === undefined) {
            for (const cell of backing) walls[cell] = 0
            continue
        }
        const horizontal = entrySide === 'west' || entrySide === 'east'
        if (horizontal) {
            sideStairWalls(walls, flanks, backing, solid, width, entrySide)
            continue
        }
        const flankTiles = [westRail, eastRail]
        for (const [index, side] of flanks.entries()) {
            for (const cell of side) {
                const gid = walls[cell]
                if (gid === wallCornerGid + 6 || gid === wallCornerGid + 7)
                    continue
                if (cell === side[0]) {
                    if (
                        entrySide === 'north' &&
                        (gid === wallCornerGid + 10 ||
                            gid === wallCornerGid + 11)
                    ) {
                        // Keep the side rail joined to the room wall.
                        continue
                    }
                    if (isSouthWallFace(gid) || gid === northFace) continue
                }
                walls[cell] = flankTiles[index]
            }
        }
        const backTile = entrySide === 'north' ? northFace : southFace
        for (const cell of backing) walls[cell] = backTile
        if (entrySide === 'south') {
            // Return both side rails around the rear facade where it meets solid masonry.
            for (const [index, cell] of [
                backing[0] - 1,
                backing[1] + 1,
            ].entries()) {
                if (solid[cell] && !walls[cell])
                    walls[cell] = wallCornerGid + 2 + index
            }
        }
    }
    return walls
}

function sideStairWalls(walls, [upper, lower], backing, solid, width, side) {
    const southFace = originalTile(2, 1)
    const northFace = connectedWall(5, 3)
    const east = side === 'east'
    const rail = originalTile(east ? 3 : 2, 10)
    const cap = originalTile(2, 0)
    const railAndCap = wallCornerGid + (east ? 6 : 7)
    for (const cell of upper) {
        if (!isSouthWallFace(walls[cell])) walls[cell] = southFace
        const above = cell - width
        if (walls[above] === rail) walls[above] = railAndCap
        else if (!walls[above]) walls[above] = cap
    }
    const rearUpper = backing[0] - width
    if (solid[rearUpper] && !walls[rearUpper])
        walls[rearUpper] = wallCornerGid + (east ? 2 : 3)
    const rearCap = rearUpper - width
    if (solid[rearCap] && !walls[rearCap])
        walls[rearCap] = wallCornerGid + (east ? 0 : 1)

    for (const cell of lower) {
        const mouthJoin =
            cell === lower[0] &&
            walls[cell] === wallCornerGid + (east ? 10 : 11)
        if (!solid[cell + width] || mouthJoin) continue
        walls[cell] = northFace
    }
    const rearLower = backing[1] + width
    if (solid[rearLower] && !walls[rearLower])
        walls[rearLower] = wallCornerGid + (east ? 4 : 5)
    for (const cell of backing) {
        if (walls[cell] !== railAndCap) walls[cell] = rail
    }
}

function sideStairCoping(entrances, { solid, width }) {
    const caps = entrances.flatMap(({ entrySide, flanks }) =>
        entrySide === 'east' || entrySide === 'west'
            ? flanks[1].filter((cell) => !solid[cell + width])
            : []
    )
    if (!caps.length) return undefined
    const coping = Array(solid.length).fill(0)
    for (const cell of caps) coping[cell - width] = originalTile(2, 0)
    return coping
}

export function generateDungeonMap(definition, seed, regionName, fixedLayout) {
    const {
        id,
        size,
        dungeonId = id,
        floor: floorNumber = 1,
        floorCount,
    } = definition
    const stream = `${fixedLayout === undefined ? seed : 'fixed'}:${dungeonId}:${floorNumber}`
    const roll = seededRoll(`${stream}:layout`)
    const profile = profiles[size]
    const links = floorLinks(definition)
    const roomCount = definition.useMaximumRooms
        ? profile.maximumRooms
        : 1 + seededRoll(`${stream}:rooms`)(profile.maximumRooms)
    const rooms =
        fixedLayout?.rooms ??
        createRooms(profile, roll, size, roomCount, links.length > 1)
    const width = fixedLayout?.width ?? profile.columns * profile.cellWidth + 6
    const height =
        fixedLayout?.height ??
        profile.rows * profile.cellHeight + 6 + secretReserveRows
    const at = (x, y) => y * width + x
    const solid = Array(width * height).fill(1)
    const floor = Array(solid.length).fill(0)
    const furnishings = Array(solid.length).fill(0)
    const carve = (x, y) => {
        solid[at(x, y)] = 0
    }
    const open = (x, y) => solid[at(x, y)] === 0
    for (const room of [...rooms, ...(fixedLayout?.corridors ?? [])])
        for (let y = room.y; y < room.y + room.height; y++)
            for (let x = room.x; x < room.x + room.width; x++) carve(x, y)
    if (fixedLayout?.corridors === undefined) connectRooms(rooms, carve, roll)
    const grid = { width, height, at, solid }
    const entry = rooms[0]
    const entrances = carvePassages(
        links,
        rooms,
        grid,
        fixedLayout !== undefined,
        seededRoll(`${stream}:stairs`)
    )
    const architecture =
        fixedLayout === undefined
            ? addDungeonArchitecture(
                  grid,
                  rooms,
                  entrances,
                  seededRoll(`${stream}:architecture`)
              )
            : undefined
    const [upstairs] = entrances
    const upperSteps = new Set(
        upstairs.link.surfaceExit ? upstairs.arch.slice(0, 2) : []
    )
    const passageCells = new Set(entrances.flatMap(({ arch }) => arch))
    const protectedWalls = new Set(entrances.flatMap(({ wall }) => wall))
    const buildWalls = (layout, secretMouths = []) =>
        stairWalls(
            wallGids(layout, upperSteps, passageCells, secretMouths),
            entrances,
            layout
        )
    const walls = buildWalls(grid)
    const stairCoping = sideStairCoping(entrances, grid)
    const floorVariants = [
        [1, 4],
        [2, 4],
        [3, 4],
        [1, 5],
        [2, 5],
        [3, 5],
        [1, 6],
        [2, 6],
    ]
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const cell = at(x, y)
            if (open(x, y))
                floor[cell] = originalTile(
                    ...floorVariants[
                        roll(100) < 77 ? 0 : roll(floorVariants.length)
                    ]
                )
        }
    }
    const entrySouthY = entry.y + entry.height - 1
    const distanceFromEntrySouth = (room) =>
        Math.abs(room.centerX - entry.centerX) +
        Math.abs(room.centerY - entrySouthY)
    const distantRooms = rooms
        .slice(1)
        .sort((a, b) => distanceFromEntrySouth(b) - distanceFromEntrySouth(a))
    for (const entrance of entrances) {
        const { arch } = entrance
        const tiles = passageTiles(entrance)
        for (const [index, cell] of arch.entries()) {
            floor[cell] = 0
            furnishings[cell] = tiles[index]
        }
    }
    const guardRooms = distantRooms.filter(
        (room) =>
            !room.noSpawns &&
            !entrances.some((entrance) => entrance.room === room)
    )
    const spawnCount = Math.min(
        guardRooms.length,
        size === 'large' ? 4 : size === 'medium' ? 3 : 2
    )
    const spawnRooms = guardRooms.slice(0, 1)
    while (spawnRooms.length < spawnCount) {
        const options = guardRooms.filter((room) => !spawnRooms.includes(room))
        const separation = (room) =>
            Math.min(
                ...[
                    ...entrances.map((entrance) => entrance.room),
                    ...spawnRooms,
                ].map((other) => roomDistance(room, other))
            )
        spawnRooms.push(
            options.sort((a, b) => separation(b) - separation(a))[0]
        )
    }
    const spawnTiles =
        fixedLayout?.spawns ??
        spawnRooms.map(({ centerX, centerY }) => ({
            x: centerX,
            y: centerY,
            type: 'skeleton',
        }))
    const spawns = spawnTiles.map(({ x, y, type }, index) =>
        point(35 + index, spawnNames[type], type, tileCenter(x), tileCenter(y))
    )
    const stoneSurface = originalTile(1, 4)
    const surfaces = solid.map((blocked) => (blocked ? 0 : stoneSurface))
    const passages = entrances.map(
        ({ link, x, y, arrivalX, arrivalY, arch, entrySide }, index) =>
            passage(
                10 + index,
                link,
                x,
                y,
                arrivalX,
                arrivalY,
                entrySide === undefined
                    ? []
                    : [
                          ...stairTrigger(arch, width),
                          prop('entrySide', 'string', entrySide),
                      ]
            )
    )
    const secrets =
        fixedLayout === undefined || fixedLayout.secret !== undefined
            ? createSecretLayerObjects({
                  id,
                  grid,
                  floor,
                  walls,
                  protectedWalls,
                  surfaces,
                  stoneSurface,
                  floorVariantCount: floorVariants.length,
                  roll: seededRoll(`${stream}:secret`),
                  ...(fixedLayout?.secret === undefined
                      ? {}
                      : {
                            layout: fixedLayout.secret,
                            rewardRoll: seededRoll(`${seed}:${id}:loot`),
                        }),
                  floorGid: (choice) => originalTile(...floorVariants[choice]),
                  wallGids: buildWalls,
                  point,
                  prop,
              })
            : []
    const canMountTorch = wallTorchMounts(
        width,
        solid,
        walls,
        furnishings,
        secrets
    )
    const litTorchLandingClearance = 94
    const lights = []
    const fixtures = []
    for (const [index, room] of distantRooms.entries()) {
        const y = room.y
        const candidates = Array.from(
            { length: room.width - 2 },
            (_, column) => room.x + column + 1
        ).filter((x) => canMountTorch(x, y))
        if (!candidates.length) continue
        const x = candidates[roll(candidates.length)]
        const lightX = tileCenter(x)
        const lightY = y * tileSize + 3
        const lit =
            index % 2 === 0 &&
            entrances.every(
                (entrance) =>
                    Math.hypot(
                        lightX - tileCenter(entrance.arrivalX),
                        lightY - tileCenter(entrance.arrivalY)
                    ) > litTorchLandingClearance
            )
        furnishings[at(x, y - 1)] = propGid + (lit ? 1 : 0)
        if (lit) {
            fixtures.push({ x, y: y - 1, kind: 'torch' })
            lights.push(
                point(20 + index, 'Настенный факел', 'torch', lightX, lightY, [
                    prop('radius', 'int', PORTABLE_LIGHT_RADIUS.torch),
                    prop('lit', 'bool', true),
                    prop('torchId', 'string', wallTorchId(id, x, y - 1)),
                ])
            )
        }
    }
    const nearEntryTorch = [entry.centerX - 1, entry.centerX + 1].find((x) =>
        canMountTorch(x, entry.y)
    )
    if (nearEntryTorch !== undefined)
        furnishings[at(nearEntryTorch, entry.y - 1)] = propGid
    const springSites =
        fixedLayout === undefined
            ? rooms.flatMap(({ x, y, width }) =>
                  Array.from({ length: width - 2 }, (_, index) => ({
                      x: x + index + 1,
                      y,
                  })).filter(
                      ({ x, y }) =>
                          canMountTorch(x, y) && furnishings[at(x, y)] === 0
                  )
              )
            : []
    const spring =
        springSites[seededRoll(`${stream}:spring`)(springSites.length)]
    if (spring) {
        stampSpring(furnishings, width, spring.x, spring.y - 1)
        fixtures.push({ x: spring.x, y: spring.y - 1, kind: 'spring' })
    }
    const chamber = architecture?.chamber
    const doors = dungeonDoorObjects(
        id,
        fixedLayout?.doors ?? architecture?.doors ?? []
    )
    const columns = architecture
        ? addDungeonColumns({
              grid,
              rooms,
              architecture,
              surfaces,
              points: [
                  ...passages,
                  ...lights,
                  ...secrets,
                  ...(spring
                      ? [{ x: tileCenter(spring.x), y: tileCenter(spring.y) }]
                      : []),
              ],
              spawns,
              locationId: id,
          })
        : []
    const fatZombiePositions =
        fixedLayout === undefined
            ? fatZombieSpawnPoints({
                  floor: floorNumber,
                  size,
                  rooms,
                  grid,
                  passages: entrances.map(({ arrivalX, arrivalY }) => ({
                      x: tileCenter(arrivalX),
                      y: tileCenter(arrivalY),
                  })),
                  skeletons: spawns,
                  secretEntry: secrets[0],
                  tileSize,
                  roll: seededRoll(`${stream}:fat-zombie-spawns`),
              })
            : []
    const fatZombies = fatZombiePositions.map(({ x, y }, index) =>
        point(70 + index, spawnNames.fat_zombie, 'fat_zombie', x, y)
    )
    const interactions = [
        ...doors,
        ...fixtures.map(({ x, y, kind }, index) =>
            wallFixtureObject(150 + index, id, x, y, kind)
        ),
    ]
    const tileLayer = (
        layerId,
        name,
        data,
        visible = true,
        properties = []
    ) => ({
        id: layerId,
        name,
        type: 'tilelayer',
        opacity: 1,
        x: 0,
        y: 0,
        width,
        height,
        visible,
        data,
        properties,
    })
    return {
        compressionlevel: -1,
        height,
        infinite: false,
        layers: [
            tileLayer(1, 'Stone floor', floor),
            tileLayer(2, 'Dungeon walls', walls),
            tileLayer(3, 'Exit arch and wall torches', furnishings),
            ...(stairCoping
                ? [tileLayer(14, stairCopingLayerName, stairCoping)]
                : []),
            tileLayer(4, 'Collision', solid, false, [
                prop('solid', 'bool', true),
            ]),
            tileLayer(5, 'Footstep surfaces', surfaces, false, [
                prop(`surface.${stoneSurface}`, 'string', 'stone'),
            ]),
            objectLayer(6, 'Dungeon passages', passages),
            objectLayer(7, 'Dungeon lights', lights),
            objectLayer(
                8,
                'Dungeon rooms',
                rooms.map((room, index) => ({
                    ...point(
                        50 + index,
                        `Room ${index + 1}`,
                        'room',
                        room.x * tileSize,
                        room.y * tileSize
                    ),
                    point: false,
                    width: room.width * tileSize,
                    height: room.height * tileSize,
                }))
            ),
            objectLayer(9, 'Dungeon spawns', [...spawns, ...fatZombies]),
            ...(secrets.length === 0
                ? []
                : [objectLayer(10, 'Dungeon secrets', secrets)]),
            ...(chamber === undefined
                ? []
                : [
                      objectLayer(11, 'Dungeon chambers', [
                          {
                              ...point(
                                  130,
                                  'Chamber',
                                  'room',
                                  chamber.x * tileSize,
                                  chamber.y * tileSize
                              ),
                              point: false,
                              width: chamber.width * tileSize,
                              height: chamber.height * tileSize,
                          },
                      ]),
                  ]),
            ...(interactions.length === 0
                ? []
                : [objectLayer(12, 'World interactions', interactions)]),
            ...(columns.length === 0
                ? []
                : [objectLayer(13, 'Depth props', columns)]),
        ],
        nextlayerid: stairCoping
            ? 15
            : columns.length
              ? 14
              : interactions.length
                ? 13
                : 11,
        nextobjectid: fixtures.length
            ? 150 + fixtures.length
            : columns.length
              ? columns.at(-1).id + 1
              : chamber !== undefined
                ? 131
                : doors.length
                  ? doors.at(-1).id + 1
                  : 103,
        orientation: 'orthogonal',
        properties: [
            prop('locationName', 'string', definition.name),
            prop('locationId', 'string', id),
            prop('regionName', 'string', regionName),
            prop('dungeon', 'bool', true),
            prop('dungeonSize', 'string', size),
            prop('dungeonId', 'string', dungeonId),
            prop('dungeonFloor', 'int', floorNumber),
            prop('dungeonFloorCount', 'int', floorCount),
            prop('dangerLevel', 'int', definition.dangerLevel),
            ...(fixedLayout === undefined
                ? [prop('generationSeed', 'string', String(seed))]
                : []),
            prop('generationVersion', 'int', fixedLayout === undefined ? 3 : 2),
        ],
        renderorder: 'right-down',
        tiledversion: '1.11.2',
        tileheight: tileSize,
        tilesets: [
            { firstgid: 198, source: 'tilesets/MysticWoods/objects.json' },
            originalTileset,
            propTileset,
            connectedWallsTileset,
            ...(upstairs.link.surfaceExit ? [surfaceExitTileset] : []),
            wallCornerTileset,
            ...(entrances.some(({ link }) => !link.surfaceExit)
                ? [stairTileset]
                : []),
        ],
        tilewidth: tileSize,
        type: 'map',
        version: '1.10',
        width,
    }
}
