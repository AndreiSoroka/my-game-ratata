import {
    type AuthoredPhrase,
    authoredPhrase,
    type PartyInvitationSnapshot,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { GuildService } from './guild'
import { resetMartyrStreak } from './martyr'
import type { NoticeStore } from './notices'
import {
    cancelPartyInvitations,
    nearbyPlayers,
    type PartyRecord,
} from './partyRules'
import { parkCart } from './worldCart'

export function answerPartyInvitation(
    actor: GameCharacter,
    invitationId: string,
    accept: boolean,
    now: number,
    context: {
        invitations: Map<string, PartyInvitationSnapshot>
        characters: ReadonlyMap<string, GameCharacter>
        parties: ReadonlyMap<string, PartyRecord>
        membership: Map<string, string>
        guild: GuildService
        notices: NoticeStore
    }
): AuthoredPhrase {
    const invitation = context.invitations.get(invitationId)
    if (invitation?.toId !== actor.id || invitation.expiresAt <= now) {
        return authoredPhrase('party.invitationUnavailable')
    }
    context.invitations.delete(invitationId)
    if (!accept) {
        context.notices.set(
            invitation.fromId,
            authoredPhrase('party.memberDeclined', { player: actor.nickname })
        )
        return authoredPhrase('party.invitationDeclined')
    }
    const leader = context.characters.get(invitation.fromId)
    const party = context.parties.get(
        context.membership.get(invitation.fromId) ?? ''
    )
    if (
        !nearbyPlayers(actor, leader) ||
        party?.leaderId !== invitation.fromId ||
        party.members.size >= 4 ||
        context.membership.has(actor.id)
    ) {
        return authoredPhrase('party.membershipChanged')
    }
    if (context.guild.hasActiveJob(`solo:${actor.id}`)) {
        return authoredPhrase('party.personalContractActive')
    }
    parkCart(actor)
    resetMartyrStreak(actor)
    party.members.add(actor.id)
    context.guild.addLateMember(party.id, actor)
    context.membership.set(actor.id, party.id)
    cancelPartyInvitations(context.invitations, actor.id)
    context.notices.set(
        leader.id,
        authoredPhrase('party.memberJoined', { player: actor.nickname })
    )
    return authoredPhrase('party.joined')
}
