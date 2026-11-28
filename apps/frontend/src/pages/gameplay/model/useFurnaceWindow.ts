import type { WorldSnapshot } from '@my-game-ratata/contracts'
import { computed, type Ref, ref, watch } from 'vue'

import type { RatataGame } from '../../../game/runtime/ratataGame'

interface FurnaceWindowOptions {
    snapshot: Ref<WorldSnapshot | undefined>
    status: Ref<string>
    game: Ref<RatataGame | undefined>
    characterId?: () => string | undefined
    closeContainers: () => void
}

export function useFurnaceWindow(options: FurnaceWindowOptions, closeAutomation: () => void) {
    const selected = ref<string>()
    const furnace = computed(() => {
        const snapshot = options.snapshot.value
        if (selected.value === undefined || !snapshot || options.status.value !== 'Connected')
            return
        const player = snapshot.characters.find(({ id }) => id === options.characterId?.())
        if (!player?.alive) return
        const object = snapshot.adventure?.worldObjects?.find(
            ({ id, kind }) => id === selected.value && kind === 'furnace'
        )
        if (
            object?.furnace &&
            options.game.value?.isInteractionVisible(object.position, object.bounds)
        )
            return object
    })
    watch(furnace, (object) => {
        if (object === undefined) closeFurnace()
    })
    function closeFurnace(): void {
        selected.value = undefined
    }
    function openFurnace(id: string): void {
        selected.value = id
        if (furnace.value === undefined) {
            closeFurnace()
            return
        }
        options.closeContainers()
        closeAutomation()
    }
    return { furnace, openFurnace, closeFurnace }
}
