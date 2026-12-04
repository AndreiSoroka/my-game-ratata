import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { h } from 'vue'

import { useHeroName } from '../../../game/names/useHeroName'
import { createCharacterResumeSession } from './characterResumeSession'
import { useCharacterEntry } from './useCharacterEntry'

beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
})

it('uses the proving-ground capability that arrives while a join is waiting for readiness', async () => {
    const readiness = Promise.withResolvers<boolean>()
    let debug = false
    const { entry, activate, wrapper } = mountEntry(
        () => readiness.promise,
        () => debug
    )
    try {
        const pending = entry.joinGame()
        debug = true
        readiness.resolve(true)
        await pending
        expect(activate).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({ nickname: 'Hero', archetype: 'slime', heroClass: undefined })
        )
    } finally {
        wrapper.unmount()
    }
})

it('automatically resumes the saved identity without submitting a new species or background', async () => {
    const token = 'A'.repeat(43)
    createCharacterResumeSession().remember('Previous', token)
    const { activate, wrapper } = mountEntry(
        async () => true,
        () => true
    )
    try {
        await flushPromises()
        expect(activate).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({
                nickname: 'Previous',
                resumeToken: token,
                archetype: undefined,
                heroClass: undefined,
            })
        )
    } finally {
        wrapper.unmount()
    }
})

function mountEntry(canEnterWorld: () => Promise<boolean>, debugCharacterSelection: () => boolean) {
    const activate = vi
        .fn<Parameters<typeof useCharacterEntry>[0]['activate']>()
        .mockResolvedValue()
    let entry!: ReturnType<typeof useCharacterEntry>
    const wrapper = mount({
        setup() {
            const heroName = useHeroName()
            heroName.setManually('Hero')
            entry = useCharacterEntry({
                heroName,
                selectedCharacter: () => ({ archetype: 'slime', heroClass: 'cleric' }),
                canEnterWorld,
                debugCharacterSelection,
                started: () => false,
                activate,
            })
            return () => h('div')
        },
    })
    return { activate, entry, wrapper }
}
