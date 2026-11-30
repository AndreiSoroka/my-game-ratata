import type { ClientMessage } from '@my-game-ratata/contracts'
import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'

import { characterFixture, worldFixture } from '@/game/testing/characterFixture'
import { exchangeFixture } from '@/game/testing/socialFixtures'

import SocialPanels from './SocialPanels.vue'

it.each([
    ['a sent trade invitation', exchangeFixture({ status: 'invited' })],
    ['an accepted incoming trade', exchangeFixture({ status: 'active', incoming: true })],
] as const)('allows a party invitation to be answered once %s closes', async (_, exchange) => {
    const player = characterFixture('self')
    const snapshot = {
        ...worldFixture([player]),
        social: { exchange },
        party: {
            activeJobs: [],
            invitations: [
                {
                    id: 'party-invite',
                    fromId: 'friend',
                    fromName: 'Мира',
                    toId: player.id,
                    toName: player.nickname,
                    expiresAt: 130_000,
                },
            ],
            jobs: [],
            leaderId: null,
            members: [],
            notice: null,
            partyId: null,
        },
    }
    const view = mount(SocialPanels, {
        props: { snapshot, player, characters: [player], connected: true },
    })
    const partyCommands = () =>
        (view.emitted<[ClientMessage]>('command') ?? [])
            .flat()
            .filter((message) => message.type.startsWith('party_'))
    try {
        const notice = view.get('section.invitation-notice:not(.exchange-invitation)')
        expect(notice.attributes('inert')).toBeDefined()
        await notice.get('button').trigger('click')
        expect(partyCommands()).toEqual([])

        await view.setProps({
            snapshot: { ...snapshot, social: { exchange: null } },
        })
        expect(notice.attributes('inert')).toBeUndefined()
        await notice.get('button').trigger('click')
        expect(partyCommands()).toEqual([
            { type: 'party_answer', invitationId: 'party-invite', accept: true },
        ])
    } finally {
        view.unmount()
    }
})
