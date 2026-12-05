import type { WorldDirection } from './world.ts'
import type { MapTextPair } from './worldMapLabels.ts'

export const worldSignDirections: Record<
    WorldDirection,
    {
        previousRoadName: string
        gate: MapTextPair
        where: string
        toward: string
    }
> = {
    north: {
        previousRoadName: 'Северный путь',
        gate: ['Северные ворота', 'North Gate'],
        where: 'севере',
        toward: 'север',
    },
    east: {
        previousRoadName: 'Восточный путь',
        gate: ['Восточные ворота', 'East Gate'],
        where: 'востоке',
        toward: 'восток',
    },
    south: {
        previousRoadName: 'Южный путь',
        gate: ['Южные ворота', 'South Gate'],
        where: 'юге',
        toward: 'юг',
    },
    west: {
        previousRoadName: 'Западный путь',
        gate: ['Западные ворота', 'West Gate'],
        where: 'западе',
        toward: 'запад',
    },
}
