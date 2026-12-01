import {
    type AuthoredPhrase,
    authoredPhrase,
    type PartyInvitationSnapshot,
} from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import { canObserveRoomCharacter } from './characterSight'
import type { GuildService } from './guild'
import type { NavigationService } from './navigation'
import {
    nearbyPlayers,
    PARTY_INVITATION_RANGE,
    type PartyRecord,
    pendingPartyInvitation,
} from './partyRules'
import { parkCart } from './worldCart'

interface PartyInviteContext {
    characters: ReadonlyMap<string, GameCharacter>
    membership: Map<string, string>
    parties: Map<string, PartyRecord>
    invitations: Map<string, PartyInvitationSnapshot>
    guild: GuildService
    newPartyId: () => string
    newInvitationId: () => string
}

export function inviteToParty(
    actor: GameCharacter,
    targetId: string,
    now: number,
    context: PartyInviteContext,
    navigation?: NavigationService
): AuthoredPhrase | undefined {
    const { characters, membership, parties, invitations, guild, newPartyId } =
        context
    if (
        pendingPartyInvitation(invitations.values(), actor.id, targetId) !==
        undefined
    ) {
        return undefined
    }
    const target = characters.get(targetId)
    if (
        !nearbyPlayers(actor, target) ||
        !canObserveRoomCharacter(actor, target, navigation, now)
    ) {
        return inviteRangeNotice(navigation?.grid.tileWidth)
    }
    if (membership.has(target.id)) {
        return authoredPhrase('party.alreadyMember')
    }
    let party = parties.get(membership.get(actor.id) ?? '')
    if (party === undefined) {
        party = {
            id: newPartyId(),
            leaderId: actor.id,
            members: new Set([actor.id]),
        }
        parties.set(party.id, party)
        membership.set(actor.id, party.id)
        guild.moveJob(`solo:${actor.id}`, party.id)
    }
    if (party.leaderId !== actor.id || party.members.size >= 4) {
        return authoredPhrase('party.invitePermission')
    }
    parkCart(actor)
    const invitation: PartyInvitationSnapshot = {
        id: context.newInvitationId(),
        fromId: actor.id,
        fromName: actor.nickname,
        toId: target.id,
        toName: target.nickname,
        expiresAt: now + 30_000,
    }
    invitations.set(invitation.id, invitation)
    return undefined
}

function inviteRangeNotice(tileWidth: number | undefined): AuthoredPhrase {
    if (
        tileWidth === undefined ||
        !Number.isFinite(tileWidth) ||
        tileWidth <= 0
    ) {
        return authoredPhrase('party.findNearby')
    }
    return authoredPhrase('party.findWithinRange', {
        range: Math.round((PARTY_INVITATION_RANGE / tileWidth) * 100) / 100,
    })
}

export function cancelPartyInvitation(
    invitations: Map<string, PartyInvitationSnapshot>,
    invitationId: string,
    senderId: string
): AuthoredPhrase | undefined {
    if (invitations.get(invitationId)?.fromId !== senderId) {
        return authoredPhrase('party.invitationUnavailable')
    }
    invitations.delete(invitationId)
    return undefined
}
