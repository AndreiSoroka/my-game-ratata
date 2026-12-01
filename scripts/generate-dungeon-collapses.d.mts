export interface DebugDungeonCollapseFixture {
    position: { x: number; y: number }
    destination: { x: number; y: number }
    minimumWeightKg: number
}

export const dungeonHoleGid: number

export function generateDungeonCollapses(
    floors: readonly { id: string; map: unknown }[],
    seed: string | number,
    debugFixtures?: Readonly<Record<string, DebugDungeonCollapseFixture>>
): unknown[]
