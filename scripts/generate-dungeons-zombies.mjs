import { interiorSpawnPoints, separated } from './generate-dungeon-spawns.mjs'

const populationLimits = { small: 1, medium: 2, large: 3 }

/** Place at most one fat zombie per ordinary room without touching other spawn streams. */
export function fatZombieSpawnPoints({
    floor,
    size,
    rooms,
    clear,
    skeletons,
    tileSize,
    roll,
}) {
    if (floor < 2) return []
    const limit = 1 + roll(populationLimits[size])
    const roomsWithSpace = rooms
        .filter((room) => !room.noSpawns)
        .map((room) =>
            interiorSpawnPoints(
                room,
                tileSize,
                (point) =>
                    clear(point) && separated(point, skeletons, tileSize * 2)
            )
        )
        .filter((points) => points.length > 0)
    const spawns = []
    while (spawns.length < limit && roomsWithSpace.length > 0) {
        const [room] = roomsWithSpace.splice(roll(roomsWithSpace.length), 1)
        const choices = room.filter((point) =>
            separated(point, spawns, tileSize * 2)
        )
        if (choices.length > 0) spawns.push(choices[roll(choices.length)])
    }
    return spawns
}
