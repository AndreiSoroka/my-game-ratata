import type {
    CharacterSnapshot,
    PartyInvitationSnapshot,
    WorldSnapshot,
} from '@my-game-ratata/contracts'
import type { Meta, StoryObj } from '@storybook/web-components-vite'

import { characterFixture, worldFixture } from '@/game/testing/characterFixture'
import { exchangeFixture, whisperFixture } from '@/game/testing/socialFixtures'
import { renderVueStory } from '@/shared/lib/storybook'

import SocialPanels from './SocialPanels.vue'

const player = characterFixture('self')
type Args = {
    snapshot: WorldSnapshot
    player: CharacterSnapshot
    characters: CharacterSnapshot[]
    connected: boolean
}
const meta = {
    title: 'Pages/gameplay/SocialPanels',
    parameters: { backgrounds: { disable: false } },
    args: {
        player,
        characters: [player],
        snapshot: {
            ...worldFixture([player]),
            social: { whisper: whisperFixture(), exchange: null },
        },
        connected: true,
    },
    render: (args) => renderVueStory(SocialPanels, { ...args }),
} satisfies Meta<Args>
export default meta
type Story = StoryObj<Args>

export const Default: Story = {}
export const Invitation: Story = {
    args: {
        snapshot: {
            ...worldFixture([player]),
            social: {
                whisper: null,
                exchange: exchangeFixture({ status: 'invited', incoming: true }),
            },
        },
    },
}

function partyInvitationSnapshot(invitation: PartyInvitationSnapshot): WorldSnapshot {
    return {
        ...worldFixture([player]),
        party: {
            activeJobs: [],
            invitations: [invitation],
            jobs: [],
            leaderId: null,
            members: [],
            notice: null,
            partyId: null,
        },
    }
}

export const IncomingPartyInvitation: Story = {
    args: {
        snapshot: partyInvitationSnapshot({
            id: 'party-invitation-1',
            fromId: 'mira',
            fromName: 'Мира',
            toId: player.id,
            toName: player.nickname,
            expiresAt: 130_000,
        }),
    },
}

export const OutgoingPartyInvitation: Story = {
    args: {
        snapshot: partyInvitationSnapshot({
            id: 'party-invitation-2',
            fromId: player.id,
            fromName: player.nickname,
            toId: 'mira',
            toName: 'Мира',
            expiresAt: 130_000,
        }),
    },
}
