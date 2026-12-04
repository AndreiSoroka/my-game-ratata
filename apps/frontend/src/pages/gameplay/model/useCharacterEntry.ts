import type { CharacterArchetype, HeroClass } from '@my-game-ratata/contracts'
import { onBeforeUnmount, onMounted } from 'vue'

import type { useHeroName } from '../../../game/names/useHeroName'
import { createCharacterResumeSession } from './characterResumeSession'

type HeroName = ReturnType<typeof useHeroName>
type EntryRequest = ReturnType<HeroName['attempt']> & {
    archetype: CharacterArchetype | undefined
    heroClass: HeroClass | undefined
    requestResumeToken: boolean
    resumeToken?: string | undefined
    onResumeToken: (nickname: string, token: string) => void
    onJoinRejected: (code: string | undefined) => void
}

export function useCharacterEntry(options: {
    heroName: Pick<HeroName, 'attempt' | 'setManually'>
    selectedCharacter: () => { archetype: CharacterArchetype; heroClass: HeroClass }
    debugCharacterSelection: () => boolean
    canEnterWorld: () => Promise<boolean>
    started: () => boolean
    activate: (request: EntryRequest) => Promise<void>
}) {
    const resume = createCharacterResumeSession()
    let entering = false
    let disposed = false

    function readDraft() {
        return {
            ...options.heroName.attempt(),
            ...options.selectedCharacter(),
        }
    }

    function joinSelection(draft: ReturnType<typeof readDraft>, automatic: boolean) {
        const archetype =
            !automatic && options.debugCharacterSelection() ? draft.archetype : undefined
        const useBackground = !automatic && (archetype === undefined || archetype === 'human')
        return { archetype, heroClass: useBackground ? draft.heroClass : undefined }
    }

    async function enter(automatic: boolean): Promise<void> {
        if (entering || options.started() || disposed) return
        const attempt = readDraft()
        entering = true
        try {
            if (!(await options.canEnterWorld()) || disposed || options.started()) return
            const current = readDraft()
            if (
                current.nickname !== attempt.nickname ||
                current.createOnly !== attempt.createOnly ||
                current.archetype !== attempt.archetype ||
                current.heroClass !== attempt.heroClass
            )
                return
            const token = attempt.createOnly ? undefined : resume.tokenFor(attempt.nickname)
            await options.activate({
                ...attempt,
                ...joinSelection(attempt, automatic),
                requestResumeToken: resume.canPersist,
                resumeToken: token,
                onResumeToken: resume.remember,
                onJoinRejected: (code) => {
                    if (code === 'resume_invalid' && token) resume.forget(attempt.nickname, token)
                },
            })
        } finally {
            entering = false
        }
    }

    onMounted(() => {
        const previous = resume.automatic()
        if (!previous || options.started()) return
        options.heroName.setManually(previous)
        void enter(true)
    })
    onBeforeUnmount(() => {
        disposed = true
    })

    return {
        joinGame: () => enter(false),
        pauseEntry: resume.pause,
        retireCharacter: resume.retire,
    }
}
