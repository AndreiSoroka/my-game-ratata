import {
    type AutomationCommand,
    type MarkerDefinition,
    SCENARIO_MAX_SCENARIOS,
    type ScenarioDefinition,
    type ScenarioStep,
    validateScenarioDefinition,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'

export interface ScenarioLibrary {
    markers: MarkerDefinition[]
    scenarios: ScenarioDefinition[]
    nextMarker: number
}
export function createScenarioLibrary(): ScenarioLibrary {
    return { markers: [], scenarios: [], nextMarker: 1 }
}
export function editScenarioLibrary(
    actor: GameCharacter,
    library: ScenarioLibrary,
    command: AutomationCommand
): string | null {
    switch (command.type) {
        case 'marker_create': {
            if (library.markers.length >= 64) {
                return 'Можно сохранить не больше 64 меток.'
            }
            const number = library.nextMarker++
            library.markers.push({
                id: `marker-${String(number)}`,
                number,
                name: command.name ?? `Метка ${String(number)}`,
                locationId: actor.locationId,
                position: { ...actor.position },
            })
            return null
        }
        case 'marker_rename': {
            const marker = library.markers.find(
                (entry) => entry.id === command.markerId
            )
            if (marker === undefined) {
                return 'Метка не найдена.'
            }
            marker.name = command.name
            return null
        }
        case 'marker_delete':
            library.markers = library.markers.filter(
                (entry) => entry.id !== command.markerId
            )
            return null
        case 'scenario_save':
            return saveScenario(library, command.scenario, actor.locationId)
        case 'scenario_delete':
            library.scenarios = library.scenarios.filter(
                (entry) => entry.id !== command.scenarioId
            )
            return null
        default:
            return 'Неизвестная команда библиотеки.'
    }
}
function saveScenario(
    library: ScenarioLibrary,
    input: ScenarioDefinition,
    locationId: string
): string | null {
    const result = validateScenarioDefinition(input, {
        markers: library.markers,
    })
    if (!result.ok) {
        return result.message
    }
    const scenario = result.scenario
    pinScenarioTargets(scenario, locationId)
    const index = library.scenarios.findIndex(
        (entry) => entry.id === scenario.id
    )
    if (index < 0 && library.scenarios.length >= SCENARIO_MAX_SCENARIOS) {
        return 'Можно сохранить не больше 16 сценариев.'
    }
    if (index < 0) {
        library.scenarios.push(scenario)
    } else {
        library.scenarios[index] = scenario
    }
    return null
}
function pinScenarioTargets(
    scenario: ScenarioDefinition,
    locationId: string
): void {
    for (const step of allScenarioSteps(scenario)) {
        if (step.kind === 'deposit' && step.chestId !== undefined) {
            step.locationId ??= locationId
        }
        if (
            step.kind === 'go' &&
            step.destination.kind === 'visible' &&
            step.destination.target !== 'cart' &&
            step.destination.targetId !== undefined
        ) {
            step.destination.locationId ??= locationId
        }
    }
}
export function resolveScenarioMarkers(
    definition: ScenarioDefinition,
    library: ScenarioLibrary
): ScenarioDefinition | undefined {
    const copy = structuredClone(definition)
    for (const step of allScenarioSteps(copy)) {
        if (step.kind !== 'go' || step.destination.kind !== 'marker') {
            continue
        }
        const id = step.destination.markerId
        const marker = library.markers.find((entry) => entry.id === id)
        if (marker === undefined) {
            return undefined
        }
        step.destination = {
            kind: 'point',
            locationId: marker.locationId,
            position: { ...marker.position },
        }
    }
    return copy
}

function allScenarioSteps(definition: ScenarioDefinition): ScenarioStep[] {
    return [
        ...definition.main,
        ...definition.sequences.flatMap((sequence) => sequence.steps),
    ]
}

export function scenarioLibraryFor(
    libraries: Map<string, ScenarioLibrary>,
    id: string
): ScenarioLibrary {
    let library = libraries.get(id)
    if (library === undefined) {
        library = createScenarioLibrary()
        libraries.set(id, library)
    }
    return library
}
