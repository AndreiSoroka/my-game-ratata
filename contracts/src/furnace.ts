export const FURNACE_DURATION_MS = 30_000
export const FURNACE_ITEM_IDS = ['axe', 'old_sword', 'simple_sword'] as const
export const FURNACE_FUEL_OPTIONS = {
    wood: { wood: 5, brushwood: 1 },
    brushwood: { brushwood: 30 },
} as const

export type FurnaceFuel = keyof typeof FURNACE_FUEL_OPTIONS
export type FurnaceInput =
    { kind: 'ore' } | { kind: 'item'; instanceId: string }

export type FurnaceClientMessage =
    | {
          type: 'furnace_start'
          furnaceId: string
          requestId: string
          input: FurnaceInput
          fuel: FurnaceFuel
      }
    | { type: 'furnace_collect'; furnaceId: string; requestId: string }

export type FurnaceSnapshot =
    | { status: 'idle' }
    | { status: 'working'; readyAt: number }
    | { status: 'ready' }

export interface FurnaceActivitySnapshot {
    id: string
    readyAt: number
}
