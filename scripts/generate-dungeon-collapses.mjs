import { seededRoll, walkDistances } from './generate-dungeons.mjs'

// Original 0x72 Dungeon atlas: row 9, column 6.
export const dungeonHoleGid = 2048 + 9 * 32 + 6

const layer = (map, name) => map.layers.find((entry) => entry.name === name)
const objects = (map, name) => layer(map, name)?.objects ?? []
const property = (object, name) =>
    object.properties.find((entry) => entry.name === name)?.value

function layout({ id, map }) {
    const rooms = objects(map, 'Dungeon rooms')
    const passages = objects(map, 'Dungeon passages')
    const [up, down] = ['up', 'down'].map((direction) =>
        passages.find((entry) => property(entry, 'direction') === direction)
    )
    const { width, height, tilewidth, tileheight } = map
    const at = (x, y) => y * width + x
    const cell = ({ x, y }) =>
        at(Math.floor(x / tilewidth), Math.floor(y / tileheight))
    const solid = layer(map, 'Collision').data
    const stone = layer(map, 'Stone floor').data
    const surfaces = layer(map, 'Footstep surfaces').data
    const furnishing = layer(map, 'Exit arch and wall torches').data
    const closedDoors = new Set()
    const reserved = new Set(
        [
            ...objects(map, 'Dungeon lights'),
            ...objects(map, 'Dungeon spawns'),
        ].map(cell)
    )
    for (const secret of objects(map, 'Dungeon secrets')) {
        reserved.add(cell(secret) + width)
        for (const patch of JSON.parse(property(secret, 'tiles')))
            reserved.add(patch.index)
    }
    for (const door of objects(map, 'World interactions')) {
        if (door.type !== 'door') continue
        if (property(door, 'doorState') !== 'open')
            reserveBounds(closedDoors, at, tilewidth, tileheight, door)
        // A collapse must leave both sides of the threshold available for opening it.
        reserveBounds(reserved, at, tilewidth, tileheight, {
            ...door,
            y: door.y - tileheight,
            height: door.height + 2 * tileheight,
        })
    }
    for (const prop of objects(map, 'Depth props')) {
        if (prop.name === 'dungeon-column')
            reserveBounds(reserved, at, tilewidth, tileheight, prop)
    }
    return {
        id,
        rooms,
        passages,
        up,
        down,
        width,
        height,
        tilewidth,
        tileheight,
        at,
        cell,
        solid,
        stone,
        surfaces,
        furnishing,
        reserved,
        closedDoors,
        walkable: solid.filter((value) => value === 0).length,
    }
}

function reserveBounds(reserved, at, tilewidth, tileheight, bounds) {
    const right = Math.ceil((bounds.x + bounds.width) / tilewidth)
    const bottom = Math.ceil((bounds.y + bounds.height) / tileheight)
    for (let y = Math.floor(bounds.y / tileheight); y < bottom; y++)
        for (let x = Math.floor(bounds.x / tilewidth); x < right; x++)
            reserved.add(at(x, y))
}

function contains({ x, y, width, height }, point) {
    return (
        point.x >= x &&
        point.x < x + width &&
        point.y >= y &&
        point.y < y + height
    )
}

function isOrdinaryFloor(floor, point) {
    const room = floor.rooms.find((room) => contains(room, point))
    if (!room) return false
    const index = floor.cell(point)
    return (
        floor.solid[index] === 0 &&
        floor.stone[index] > 0 &&
        floor.surfaces[index] > 0 &&
        floor.furnishing[index] === 0 &&
        !floor.reserved.has(index) &&
        hasRoomSquare(floor, room, point) &&
        floor.passages.every(
            (passage) =>
                Math.hypot(
                    point.x - property(passage, 'arrivalX'),
                    point.y - property(passage, 'arrivalY')
                ) >=
                2 * floor.tilewidth
        )
    )
}

function hasRoomSquare(floor, room, { x, y }) {
    const sides = [-1, 1]
    return sides.some((horizontal) =>
        sides.some((vertical) => {
            const besideX = x + horizontal * floor.tilewidth
            const besideY = y + vertical * floor.tileheight
            const neighbors = [
                { x: besideX, y },
                { x, y: besideY },
                { x: besideX, y: besideY },
            ]
            return neighbors.every((point) => {
                const index = floor.cell(point)
                return (
                    contains(room, point) &&
                    floor.solid[index] === 0 &&
                    floor.stone[index] > 0
                )
            })
        })
    )
}

function reciprocal(upper, lower) {
    return (
        upper.down &&
        lower.up &&
        property(upper.down, 'destinationLocationId') === lower.id &&
        property(upper.down, 'destinationPassageId') ===
            property(lower.up, 'id') &&
        property(lower.up, 'destinationLocationId') === upper.id &&
        property(lower.up, 'destinationPassageId') ===
            property(upper.down, 'id')
    )
}

function destinationOf(position, upper, lower) {
    return {
        x: position.x + lower.up.x - upper.down.x,
        y: position.y + lower.up.y - upper.down.y,
    }
}

function keepsRoutes(floor, index) {
    const arrival = floor.cell({
        x: property(floor.up, 'arrivalX'),
        y: property(floor.up, 'arrivalY'),
    })
    const hole = new Set([index])
    const distances = walkDistances(floor, [arrival], hole)
    if (
        distances.reduce(
            (openCells, distance) => openCells + Number(distance >= 0),
            0
        ) !==
        floor.walkable - 1
    ) {
        return false
    }
    if (!floor.closedDoors.size) return true

    // Test the component that contains the hole before and after the collapse.
    // The entrance may be outside this component when a door is closed.
    const { closedDoors, solid, width } = floor
    const neighbor = [index - 1, index + 1, index - width, index + width].find(
        (cell) => !solid[cell] && !closedDoors.has(cell)
    )
    if (neighbor === undefined) return false
    const before = walkDistances(floor, [index], closedDoors)
    const after = walkDistances(
        floor,
        [neighbor],
        new Set([...closedDoors, index])
    )
    return before.every(
        (distance, cell) => distance < 0 || cell === index || after[cell] >= 0
    )
}

function candidates(upper, lower) {
    const result = []
    for (const room of upper.rooms) {
        for (
            let y = room.y + upper.tileheight / 2;
            y < room.y + room.height;
            y += upper.tileheight
        ) {
            for (
                let x = room.x + upper.tilewidth / 2;
                x < room.x + room.width;
                x += upper.tilewidth
            ) {
                const position = { x, y }
                const destination = destinationOf(position, upper, lower)
                if (
                    isOrdinaryFloor(upper, position) &&
                    isOrdinaryFloor(lower, destination)
                )
                    result.push({ position, destination })
            }
        }
    }
    return result
}

/** Match complete floor layouts by their reciprocal stairs before publishing maps. */
export function generateDungeonCollapses(floors, seed, debugFixtures) {
    const layouts = floors.map(layout)
    const byId = new Map(layouts.map((floor) => [floor.id, floor]))
    const result = []
    for (const upper of layouts) {
        const fixture = debugFixtures?.[upper.id]
        if (debugFixtures && !fixture) continue
        if (!upper.down) continue
        const lower = byId.get(property(upper.down, 'destinationLocationId'))
        if (!lower || !reciprocal(upper, lower)) {
            throw new Error(`Invalid collapsing floor pair for ${upper.id}`)
        }
        const roll = seededRoll(`${seed}:${upper.id}:${lower.id}:collapse`)
        const minimumWeightKg = fixture?.minimumWeightKg ?? 55 + roll(21)
        const choices = fixture ? [fixture] : candidates(upper, lower)
        const start = choices.length === 0 ? 0 : roll(choices.length)
        const choice = choices
            .slice(start)
            .concat(choices.slice(0, start))
            .find(({ position, destination }) =>
                validPlacement(upper, lower, position, destination)
            )
        if (!choice) {
            if (fixture)
                throw new Error(`Invalid debug trap fixture on ${upper.id}`)
            continue
        }
        const { position, destination } = choice
        const cell = upper.cell(position)
        lower.reserved.add(lower.cell(destination))
        result.push({
            id: `${upper.id}:collapse`,
            locationId: upper.id,
            cell,
            position,
            destinationLocationId: lower.id,
            destination,
            minimumWeightKg,
            holeGid: dungeonHoleGid,
            surfaceGid: upper.surfaces[cell],
        })
    }
    if (debugFixtures && result.length !== Object.keys(debugFixtures).length) {
        throw new Error('Unmatched debug collapsing floor fixture')
    }
    return result
}

function validPlacement(upper, lower, position, destination) {
    const aligned = destinationOf(position, upper, lower)
    return (
        aligned.x === destination.x &&
        aligned.y === destination.y &&
        isOrdinaryFloor(upper, position) &&
        isOrdinaryFloor(lower, destination) &&
        keepsRoutes(upper, upper.cell(position))
    )
}
