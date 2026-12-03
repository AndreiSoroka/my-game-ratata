import { interiorSpawnPoints, separated } from './generate-dungeon-spawns.mjs'

/** Place at most one fat zombie per ordinary room without touching other spawn streams. */
export function fatZombieSpawnPoints({
    count,
    rooms,
    clear,
    existing,
    zombies,
    tileSize,
    roll,
}) {
    const roomsWithSpace = rooms
        .filter(
            ({ x, y, width, height }) =>
                !zombies.some(
                    (zombie) =>
                        zombie.x >= x * tileSize &&
                        zombie.x < (x + width) * tileSize &&
                        zombie.y >= y * tileSize &&
                        zombie.y < (y + height) * tileSize
                )
        )
        .map((room) =>
            interiorSpawnPoints(
                room,
                tileSize,
                (point) =>
                    clear(point) && separated(point, existing, tileSize * 2)
            )
        )
        .filter((points) => points.length > 0)
    const spawns = []
    while (spawns.length < count && roomsWithSpace.length > 0) {
        const [room] = roomsWithSpace.splice(roll(roomsWithSpace.length), 1)
        const choices = room.filter((point) =>
            separated(point, spawns, tileSize * 2)
        )
        if (choices.length > 0) spawns.push(choices[roll(choices.length)])
    }
    return spawns
}
