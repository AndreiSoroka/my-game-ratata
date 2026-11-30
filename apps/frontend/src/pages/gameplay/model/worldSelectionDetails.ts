import type { CharacterSnapshot, WorldCombatTarget, WorldSnapshot } from '@my-game-ratata/contracts'
import { computed, type ComputedRef } from 'vue'

import type { WorldSelectionTarget } from '../../../game/ui/worldTargetSelection'
import type { TargetStatusData } from './targetStatus'

interface SelectionDetailsProps {
    player: CharacterSnapshot
    snapshot: WorldSnapshot
    characters: CharacterSnapshot[]
}

export function worldSelectionDetails(
    props: SelectionDetailsProps,
    selected: ComputedRef<WorldSelectionTarget | undefined>,
    focused: ComputedRef<WorldSelectionTarget | undefined>,
    source: ComputedRef<TargetStatusData['source'] | undefined>
) {
    const selectedId = computed(() =>
        selected.value?.kind === 'character' ? selected.value.id : undefined
    )
    const selectedGraveId = computed(() =>
        selected.value?.kind === 'grave' ? selected.value.id : undefined
    )
    const prayerFocusId = computed(() =>
        source.value === 'manual' && selected.value?.relationship !== 'hostile'
            ? selectedId.value
            : undefined
    )
    const prayerFocusGrave = computed<WorldCombatTarget | undefined>(() => {
        const id = selectedGraveId.value
        return id !== undefined && source.value === 'manual' ? { kind: 'grave', id } : undefined
    })
    const grave = computed(() => {
        const focus = focused.value
        return focus?.kind === 'grave'
            ? props.snapshot.graves?.find((entry) => entry.id === focus.id)
            : undefined
    })
    const target = computed(() => {
        const focus = focused.value
        if (focus?.kind !== 'character') return undefined
        return focus.relationship === 'self'
            ? props.player
            : props.characters.find((actor) => actor.id === focus.id)
    })
    const targetStatus = computed<TargetStatusData | undefined>(() => {
        const choice = selected.value
        const selectionSource = source.value
        if (!choice || !selectionSource || !props.player.alive) return undefined
        const health = target.value?.health ?? grave.value?.health
        return {
            key: choice.key,
            name: choice.name,
            source: selectionSource,
            ...(health && { health }),
        }
    })
    return {
        selectedId,
        selectedGraveId,
        prayerFocusId,
        prayerFocusGrave,
        grave,
        target,
        targetStatus,
    }
}
