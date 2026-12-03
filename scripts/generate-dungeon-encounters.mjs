const encounterProfiles = ['skeletons', 'traps', 'mixed']
const encounterBudgets = {
    skeletons: {
        small: { skeletons: 6, spikes: 1, collapses: 1 },
        medium: { skeletons: 10, spikes: 1, collapses: 1 },
        large: { skeletons: 14, spikes: 2, collapses: 1 },
    },
    traps: {
        small: { skeletons: 1, spikes: 6, collapses: 2 },
        medium: { skeletons: 1, spikes: 10, collapses: 3 },
        large: { skeletons: 2, spikes: 14, collapses: 4 },
    },
    mixed: {
        small: { skeletons: 3, spikes: 2, collapses: 1 },
        medium: { skeletons: 5, spikes: 4, collapses: 1 },
        large: { skeletons: 7, spikes: 6, collapses: 2 },
    },
}

const trapYieldByFloor = [100, 115, 130, 145, 160]
const skeletonBonusByFloor = [0, 0, 1, 1, 2]
const fatZombieLimits = { small: 1, medium: 2, large: 3 }
const dungeonSizes = ['small', 'medium', 'large']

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

export function dungeonEncounterProfile(seed, dungeonId, floorNumber) {
    const roll = seededRoll(`${seed}:${dungeonId}:floor-profiles`)
    let previous = encounterProfiles[roll(encounterProfiles.length)]
    const seen = new Set([previous])
    for (let floor = 2; floor <= floorNumber; floor++) {
        const weights = encounterProfiles.map((type) =>
            type === previous ? 1 : seen.has(type) ? 3 : 6
        )
        let selection = roll(weights.reduce((sum, weight) => sum + weight, 0))
        const index = weights.findIndex((weight) => {
            selection -= weight
            return selection < 0
        })
        previous = encounterProfiles[index]
        seen.add(previous)
    }
    return previous
}

export function dungeonProfileBudgets(profile, size) {
    return encounterBudgets[profile][size]
}

export function readDungeonProfile(map) {
    const value = map.properties?.find(
        ({ name }) => name === 'dungeonProfile'
    )?.value
    return encounterProfiles.includes(value) ? value : undefined
}

export const tiledProperty = (object, name) =>
    object.properties?.find((entry) => entry.name === name)?.value

export function readDungeonFloorSize(map) {
    const size = tiledProperty(map, 'dungeonFloorSize')
    if (dungeonSizes.includes(size)) return size
    const base = tiledProperty(map, 'dungeonSize')
    return dungeonSizes.includes(base) ? base : undefined
}

export function dungeonFloorPointPlan(profile, size, floor, fatZombies = 0) {
    const baseline = dungeonProfileBudgets(profile, size)
    const tier = Math.min(floor - 1, trapYieldByFloor.length - 1)
    const trapPoints = baseline.spikes + baseline.collapses
    const trapYieldPercent = trapYieldByFloor[tier]
    const targetTraps = Math.floor((trapPoints * trapYieldPercent + 99) / 100)
    const targetCollapses = Math.floor(
        (2 * targetTraps * baseline.collapses + trapPoints) / (2 * trapPoints)
    )
    const skeletons = baseline.skeletons + skeletonBonusByFloor[tier]
    return {
        skeletons,
        fatZombies,
        mobPoints: skeletons + fatZombies,
        trapPoints,
        targetTraps,
        targetCollapses,
        trapYieldPercent,
    }
}

export function fatZombieRoll(map, seed) {
    const dungeonId = tiledProperty(map, 'dungeonId')
    const floor = tiledProperty(map, 'dungeonFloor')
    const roll = seededRoll(`${seed}:${dungeonId}:${floor}:fat-zombie-spawns`)
    const quota = 1 + roll(fatZombieLimits[readDungeonFloorSize(map)])
    return { roll, quota }
}

export function readDungeonFloorPointPlan(map, seed) {
    const profile = readDungeonProfile(map)
    if (profile === undefined) return undefined
    const size = readDungeonFloorSize(map)
    const floor = tiledProperty(map, 'dungeonFloor')
    const fatZombies =
        profile === 'mixed' && floor >= 2 ? fatZombieRoll(map, seed).quota : 0
    return dungeonFloorPointPlan(profile, size, floor, fatZombies)
}

export function dungeonFloorPointReport(plan, spentMobPoints, placedTraps) {
    const { mobPoints, trapPoints, targetTraps, trapYieldPercent } = plan
    const spentTrapPoints =
        placedTraps === 0
            ? 0
            : Math.floor((100 * (placedTraps - 1)) / trapYieldPercent) + 1
    const unusedMobPoints = mobPoints - spentMobPoints
    const unusedTrapPoints = trapPoints - spentTrapPoints
    return {
        mobPoints,
        spentMobPoints,
        unusedMobPoints,
        trapPoints,
        spentTrapPoints,
        unusedTrapPoints,
        targetTraps,
        placedTraps,
        bonusPoints: unusedMobPoints + unusedTrapPoints,
        trapYieldPercent,
    }
}
