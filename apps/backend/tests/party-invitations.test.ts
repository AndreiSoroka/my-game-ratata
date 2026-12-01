import type { PartyClientMessage } from '@my-game-ratata/contracts'
import { expect, it } from 'vitest'

import { GameCharacter } from '../src/game/character'
import { PartyService } from '../src/game/parties'

function fixture() {
    const party = new PartyService()
    const players = ['leader', 'friend', 'other', 'fourth'].map(
        (id) =>
            new GameCharacter({
                id,
                nickname: id,
                archetype: 'human',
                controllerKind: 'network_player',
                spawnPosition: { x: 100, y: 100 },
            })
    )
    const [leader, friend, other, fourth] = players as [
        GameCharacter,
        GameCharacter,
        GameCharacter,
        GameCharacter,
    ]
    const command = (
        actor: GameCharacter,
        message: PartyClientMessage,
        now = 1000
    ) => party.handle(actor, message, players, now)
    const invite = (from: GameCharacter, to: GameCharacter, now = 1000) => {
        command(from, { type: 'party_invite', targetId: to.id }, now)
        const receipt = party
            .snapshot(to.id)
            .invitations.find((entry) => entry.fromId === from.id)
        if (receipt === undefined) {
            throw new Error('Missing invitation')
        }
        return receipt
    }
    const join = (from: GameCharacter, to: GameCharacter) => {
        const receipt = invite(from, to)
        command(to, {
            type: 'party_answer',
            invitationId: receipt.id,
            accept: true,
        })
    }
    return {
        party,
        players,
        leader,
        friend,
        other,
        fourth,
        command,
        invite,
        join,
    }
}

it('keeps new, reciprocal and repeated invitations in the cards without notice receipts', () => {
    const { party, leader, friend, command, invite } = fixture()
    const invitation = invite(leader, friend)
    command(friend, { type: 'party_invite', targetId: leader.id })
    expect(party.snapshot(friend.id).partyId).toBeNull()
    command(leader, { type: 'party_invite', targetId: friend.id })
    for (const actor of [leader, friend]) {
        expect(party.snapshot(actor.id)).toMatchObject({
            invitations: [invitation],
            notice: null,
            noticeId: 0,
        })
        expect(party.snapshot(actor.id)).not.toHaveProperty('noticeMessage')
    }
})

it.each([
    [
        true,
        'Ты вступил в группу по собственной воле.',
        'friend присоединился к группе.',
    ],
    [
        false,
        'Ты отказался от приглашения.',
        'friend отклонил приглашение в группу.',
    ],
] as const)(
    'publishes the answer to both parties when accept is %s',
    (accept, recipientNotice, senderNotice) => {
        const { party, leader, friend, other, command, invite } = fixture()
        const invitation = invite(leader, friend)
        command(friend, {
            type: 'party_answer',
            invitationId: invitation.id,
            accept,
        })

        expect(party.sameParty(leader.id, friend.id)).toBe(accept)
        expect(party.snapshot(friend.id)).toMatchObject({
            invitations: [],
            notice: recipientNotice,
            noticeMessage: {
                key: accept
                    ? 'authored.party.joined'
                    : 'authored.party.invitationDeclined',
            },
            noticeId: 1,
        })
        expect(party.snapshot(leader.id)).toMatchObject({
            invitations: [],
            notice: senderNotice,
            noticeMessage: {
                key: accept
                    ? 'authored.party.memberJoined'
                    : 'authored.party.memberDeclined',
                params: { player: friend.nickname },
            },
            noticeId: 1,
        })
        expect(party.snapshot(other.id)).toMatchObject({
            notice: null,
            noticeId: 0,
        })
    }
)

it('requires sight of a crouching player for a new invitation by ID', () => {
    const { party, leader, friend, command, invite } = fixture()
    friend.position.x = leader.position.x + 50
    friend.movement.mode = 'sneaking'
    leader.facing = 'left'
    command(leader, { type: 'party_invite', targetId: friend.id })
    expect(party.snapshot(friend.id).invitations).toEqual([])
    expect(party.snapshot(leader.id).partyId).toBeNull()

    leader.facing = 'right'
    expect(invite(leader, friend).toId).toBe(friend.id)
})

it('accepting one invitation removes other pending invitations for the joining character', () => {
    const { party, leader, friend, other, invite, command } = fixture()
    const accepted = invite(leader, friend)
    const stale = invite(other, friend)
    command(friend, {
        type: 'party_answer',
        invitationId: accepted.id,
        accept: true,
    })
    expect(party.snapshot(friend.id).invitations).toEqual([])
    expect(party.snapshot(other.id).invitations).toEqual([])
    command(friend, {
        type: 'party_answer',
        invitationId: stale.id,
        accept: true,
    })
    expect(party.snapshot(friend.id).leaderId).toBe(leader.id)
    expect(party.snapshot(other.id).members.map((member) => member.id)).toEqual(
        [other.id]
    )
})

it.each(['leave', 'offline', 'retired', 'dead', 'missing', 'expired'] as const)(
    'cleans up pending invitation when its sender becomes %s',
    (reason) => {
        const { party, players, leader, friend, invite, command } = fixture()
        const invitation = invite(leader, friend)
        if (reason === 'leave') {
            command(leader, { type: 'party_leave' })
        }
        if (reason === 'offline') {
            leader.tags.add('offline')
        }
        if (reason === 'retired') {
            leader.tags.add('state.retired')
        }
        if (reason === 'dead') {
            leader.applyDamage(leader.hp, 1500)
        }
        const characters =
            reason === 'missing'
                ? players.filter((actor) => actor !== leader)
                : players
        const now = reason === 'expired' ? invitation.expiresAt : 2000
        party.update(characters, now)
        expect(party.snapshot(friend.id)).toMatchObject({
            invitations: [],
            notice: null,
            noticeId: 0,
        })
        party.handle(
            friend,
            { type: 'party_answer', invitationId: invitation.id, accept: true },
            characters,
            now
        )
        expect(party.snapshot(friend.id).partyId).toBeNull()
    }
)

it('an old acceptance never consumes the replacement invitation after the original expires', () => {
    const { party, leader, friend, invite, command } = fixture()
    const old = invite(leader, friend)
    const replacement = invite(leader, friend, old.expiresAt)
    expect(replacement.id).not.toBe(old.id)
    command(
        friend,
        { type: 'party_answer', invitationId: old.id, accept: true },
        old.expiresAt
    )
    expect(party.snapshot(friend.id).partyId).toBeNull()
    expect(party.snapshot(friend.id).invitations).toEqual([replacement])
    command(
        friend,
        { type: 'party_answer', invitationId: replacement.id, accept: true },
        old.expiresAt
    )
    expect(party.snapshot(friend.id).leaderId).toBe(leader.id)
})

it('only the sender can cancel an invitation and the cancelled receipt cannot be accepted or affect a replacement', () => {
    const { party, leader, friend, other, invite, command } = fixture()
    const invitation = invite(leader, friend)
    const unrelated = invite(leader, other)
    const cancel = {
        type: 'party_cancel',
        invitationId: invitation.id,
    } as const
    command(friend, cancel)
    command(other, cancel)
    expect(party.snapshot(friend.id).invitations).toEqual([invitation])

    const recipientNotice = party.snapshot(friend.id).noticeId
    command(leader, cancel)
    expect(party.snapshot(leader.id)).toMatchObject({
        invitations: [unrelated],
        notice: null,
        noticeId: 0,
    })
    expect(party.snapshot(friend.id)).toMatchObject({
        invitations: [],
        noticeId: recipientNotice,
    })

    const replacement = invite(leader, friend)
    command(leader, cancel)
    command(friend, {
        type: 'party_answer',
        invitationId: invitation.id,
        accept: true,
    })
    expect(party.snapshot(friend.id).partyId).toBeNull()
    expect(party.snapshot(friend.id).invitations).toEqual([replacement])
})

it.each(['accept', 'cancel'] as const)(
    'resolves %s first when acceptance and cancellation have the same timestamp',
    (first) => {
        const { party, leader, friend, invite, command } = fixture()
        const invitation = invite(leader, friend)
        const now = invitation.expiresAt - 1
        const resolve = {
            accept: () =>
                command(
                    friend,
                    {
                        type: 'party_answer',
                        invitationId: invitation.id,
                        accept: true,
                    },
                    now
                ),
            cancel: () =>
                command(
                    leader,
                    { type: 'party_cancel', invitationId: invitation.id },
                    now
                ),
        }
        resolve[first]()
        resolve[first === 'accept' ? 'cancel' : 'accept']()

        expect(party.snapshot(leader.id).invitations).toEqual([])
        expect(party.snapshot(friend.id).invitations).toEqual([])
        expect(party.sameParty(leader.id, friend.id)).toBe(first === 'accept')
    }
)

it('expires before processing cancellation at the exact deadline', () => {
    const { party, leader, friend, invite, command } = fixture()
    const invitation = invite(leader, friend)
    command(
        leader,
        { type: 'party_cancel', invitationId: invitation.id },
        invitation.expiresAt
    )

    expect(party.snapshot(leader.id).notice).toBe(
        'Приглашение недоступно или истекло.'
    )
    expect(party.snapshot(friend.id).invitations).toEqual([])
    expect(party.sameParty(leader.id, friend.id)).toBe(false)
})

it('retains a downed member at zero percent and promotes the next leader without leaking raw HP', () => {
    const { party, players, leader, friend, other, join, command } = fixture()
    join(leader, friend)
    join(leader, other)
    friend.applyDamage(friend.hp, 1500)
    other.hp = other.maxHp * 0.375
    other.locationId = 'map-2-1'
    party.update(players, 2000)
    const snapshot = party.snapshot(leader.id)
    expect(
        snapshot.members.find((member) => member.id === friend.id)
    ).toMatchObject({ alive: false, hpPercent: 0, online: true })
    expect(
        snapshot.members.find((member) => member.id === other.id)
    ).toMatchObject({ hpPercent: 37, locationId: 'map-2-1' })
    expect(
        snapshot.members.every(
            (member) => !('hp' in member) && !('maxHp' in member)
        )
    ).toBe(true)
    command(leader, { type: 'party_leave' }, 2000)
    const promoted = party.snapshot(friend.id)
    expect(promoted.leaderId).toBe(friend.id)
    expect(promoted.members.map((member) => member.id)).toEqual([
        friend.id,
        other.id,
    ])
})
