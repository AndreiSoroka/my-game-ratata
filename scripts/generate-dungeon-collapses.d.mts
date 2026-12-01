export interface DebugDungeonCollapseFixture {
    position: { x: number; y: number }
    destination: { x: number; y: number }
    minimumWeightKg: number
}

export const dungeonHoleGid: number
export const alternateStairGid: number

export function generateDungeonCollapses(
    floors: readonly { id: string; map: unknown }[],
    seed: string | number,
    debugFixtures?: Readonly<Record<string, DebugDungeonCollapseFixture>>
): unknown[]

export function addAlternateDungeonStairs(
    floors: readonly { id: string; map: unknown }[],
    seed: string | number,
    collapses: readonly {
        locationId: string
        cell: number
        destinationLocationId: string
        destination: DebugDungeonCollapseFixture['destination']
    }[]
): void
