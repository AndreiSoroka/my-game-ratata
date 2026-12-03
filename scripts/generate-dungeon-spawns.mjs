export function dungeonSpawnClearance({
    entrances,
    secretEntry,
    grid,
    floor,
    furnishings,
    columns,
    doors,
    tileSize,
}) {
    const obstacles = [
        ...columns,
        ...doors.map(({ x, y, width, height }) => ({
            x,
            y: y - tileSize,
            width,
            height: height + 2 * tileSize,
        })),
    ]
    return (position) => {
        const { x, y } = position
        const cell = grid.at(Math.floor(x / tileSize), Math.floor(y / tileSize))
        return (
            grid.solid[cell] === 0 &&
            floor[cell] > 0 &&
            furnishings[cell] === 0 &&
            separated(position, entrances, 6 * tileSize) &&
            (secretEntry === undefined ||
                separated(position, [secretEntry], 3 * tileSize)) &&
            obstacles.every(
                (bounds) =>
                    x < bounds.x ||
                    x >= bounds.x + bounds.width ||
                    y < bounds.y ||
                    y >= bounds.y + bounds.height
            )
        )
    }
}

export function interiorSpawnPoints(room, tileSize, clear) {
    const points = []
    for (let y = room.y + 1; y < room.y + room.height - 1; y++) {
        for (let x = room.x + 1; x < room.x + room.width - 1; x++) {
            const point = { x: (x + 0.5) * tileSize, y: (y + 0.5) * tileSize }
            if (clear(point)) points.push(point)
        }
    }
    return points
}

export function skeletonSpawnPoints({ rooms, clear, count, tileSize, roll }) {
    let remaining = rooms
        .filter((room) => !room.noSpawns)
        .map((room) => interiorSpawnPoints(room, tileSize, clear))
        .filter((points) => points.length > 0)
    const spawns = []
    while (spawns.length < count && remaining.length > 0) {
        const nextRound = []
        while (spawns.length < count && remaining.length > 0) {
            const [choices] = remaining.splice(roll(remaining.length), 1)
            const available = choices.filter((point) =>
                separated(point, spawns, 2 * tileSize)
            )
            if (available.length === 0) continue
            const position = available[roll(available.length)]
            spawns.push(position)
            nextRound.push(
                available.filter((point) =>
                    separated(point, [position], 2 * tileSize)
                )
            )
        }
        remaining = nextRound
    }
    return spawns
}

export function separated(point, others, radius) {
    return others.every(
        ({ x, y }) => (point.x - x) ** 2 + (point.y - y) ** 2 > radius ** 2
    )
}
