export const DUNGEON_MASONRY_SOURCE = 'tilesets/Novogorod/dungeon-masonry.json'
export const DUNGEON_MASONRY_FIRST_GID = 3240
export const DUNGEON_MASONRY_COLUMN_TILE = 128
export const DUNGEON_MASONRY_RAIL_WIDTH = 5
// Add to a nonempty wall mask when the rail ends at the cap of the facade below it.
export const DUNGEON_MASONRY_RAIL_TO_CAP = 128

// A local tile ID records exposed sides and returns that join diagonally to the floor.
export const DUNGEON_MASONRY = {
    horizontal: 1,
    west: 2,
    east: 4,
    northWest: 8,
    northEast: 16,
    southWest: 32,
    southEast: 64,
} as const

export const DUNGEON_MASONRY_CORNERS = [
    { piece: DUNGEON_MASONRY.northWest, x: -1, y: -1 },
    { piece: DUNGEON_MASONRY.northEast, x: 1, y: -1 },
    { piece: DUNGEON_MASONRY.southWest, x: -1, y: 1 },
    { piece: DUNGEON_MASONRY.southEast, x: 1, y: 1 },
] as const
