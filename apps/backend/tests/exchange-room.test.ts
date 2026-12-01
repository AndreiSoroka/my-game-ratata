import { afterEach, expect, it, vi } from 'vitest'

import { createItemInstance } from '../src/game/inventory'
import type { GameRoom } from '../src/game/room'
import {
    joinScenarioRoom,
    nearbyScenarioPoint,
    openScenarioRoom,
    walkToScenarioPoint,
} from './scenarioRoomHelpers'

let room: GameRoom | undefined
afterEach(() => {
    room?.stop()
    room = undefined
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

it('validates exchange socket commands, keeps offers private, and commits a shared receipt', () => {
    room = openScenarioRoom()
    const alice = joinScenarioRoom(room, 'Exchange Alice')
    const bob = joinScenarioRoom(room, 'Exchange Bob')
    const bystander = joinScenarioRoom(room, 'Exchange Bystander')
    walkToScenarioPoint(bob, alice.actor.position)
    const sword = createItemInstance('simple_sword')
    alice.actor.inventory.push(sword)
    room.adventureForWorkers().walletFor(bob.actor.id).gold = 5
    alice.send({ type: 'exchange_invite', targetId: bob.actor.id })
    const invite = room.social.exchanges.snapshot(bob.actor.id)
    const exchangeId = invite?.id ?? ''
    expect(invite?.incoming).toBe(true)
    expect(
        room.snapshot(
            Date.now(),
            bystander.actor.locationId,
            bystander.actor.id
        ).social?.exchange
    ).toBeNull()
    bob.send({ type: 'exchange_answer', exchangeId, accept: true })
    alice.send({
        type: 'exchange_offer',
        exchangeId,
        revision: room.social.exchanges.snapshot(alice.actor.id)?.revision ?? 0,
        gold: 0,
        items: [{ instanceId: sword.instanceId, quantity: 1 }],
    })
    bob.send({
        type: 'exchange_offer',
        exchangeId,
        revision: room.social.exchanges.snapshot(bob.actor.id)?.revision ?? 0,
        gold: 5,
        items: [],
    })
    const revision =
        room.social.exchanges.snapshot(alice.actor.id)?.revision ?? 0
    bystander.send({ type: 'exchange_accept', exchangeId, revision })
    expect(room.social.exchanges.snapshot(alice.actor.id)?.own.accepted).toBe(
        false
    )
    alice.send({ type: 'exchange_accept', exchangeId, revision })
    bob.send({ type: 'exchange_accept', exchangeId, revision })
    expect(room.social.exchanges.snapshot(alice.actor.id)?.status).toBe(
        'completed'
    )
    expect(
        bob.actor.inventory.some((item) => item.instanceId === sword.instanceId)
    ).toBe(true)
    expect(room.adventureForWorkers().walletFor(alice.actor.id).gold).toBe(5)
    const receipt = room.social.exchanges.snapshot(bob.actor.id)?.receiptId
    const history = room.social.society.history
    const location = alice.actor.locationId
    const received = history.knownIncidents(bob.actor.id, location)
    expect(received).toMatchObject([
        { kind: 'honest_exchange', actorId: alice.actor.id, firsthand: true },
    ])
    expect(history.knownIncidents(alice.actor.id, location)).toMatchObject([
        { kind: 'honest_exchange', actorId: bob.actor.id, firsthand: true },
    ])
    expect(history.knownIncidents(bystander.actor.id, location)).toEqual([])
    const reputation = history.knownReputation(
        bob.actor.id,
        location,
        alice.actor.id
    )
    expect(reputation).toEqual({ honesty: 6, usefulness: 2, danger: 0 })
    alice.send({ type: 'exchange_accept', exchangeId, revision })
    expect(room.social.exchanges.snapshot(bob.actor.id)?.receiptId).toBe(
        receipt
    )
    expect(room.adventureForWorkers().walletFor(alice.actor.id).gold).toBe(5)
    expect(history.knownIncidents(bob.actor.id, location)).toEqual(received)
    expect(
        history.knownReputation(bob.actor.id, location, alice.actor.id)
    ).toEqual(reputation)
})

it('uses the exchange panel only when it projects the exact rejected proposal', () => {
    const game = openScenarioRoom()
    room = game
    const alice = joinScenarioRoom(game, 'Proposal Alice')
    const bob = joinScenarioRoom(game, 'Proposal Bob')
    walkToScenarioPoint(bob, alice.actor.position)
    const exchange = ({ actor }: typeof alice) =>
        game.snapshot(Date.now(), actor.locationId, actor.id).social?.exchange
    const notices = ({ sent }: typeof alice) =>
        sent.flatMap((message) =>
            message.type === 'event' && message.event.kind === 'notice'
                ? [message.event]
                : []
        )
    const open = () => {
        alice.send({ type: 'exchange_invite', targetId: bob.actor.id })
        const exchangeId = exchange(alice)?.id ?? ''
        bob.send({ type: 'exchange_answer', exchangeId, accept: true })
        expect(exchange(alice)?.status).toBe('active')
        return exchangeId
    }
    const exchangeId = open()
    const legacy = {
        type: 'exchange_offer' as const,
        exchangeId,
        revision: 1,
        items: [],
        gold: Number.MAX_SAFE_INTEGER,
    }
    const command = { ...legacy, requestId: 'first-proposal' }
    const error = 'Вещи или свободное золото больше недоступны.'
    alice.send(command)
    alice.send(command)
    expect(exchange(alice)?.own).toMatchObject({
        lastRequestId: command.requestId,
        requestError: error,
        requestErrorMessage: { key: 'authored.exchange.assetsUnavailable' },
    })
    expect(exchange(bob)?.own).not.toHaveProperty('requestError')
    expect(notices(alice)).toEqual([])

    alice.send(legacy)
    alice.send({ ...command, gold: command.gold - 1 })
    alice.send({ ...command, requestId: 'second-proposal' })
    alice.send(command)
    expect(notices(alice).map((notice) => notice.textMessage?.key)).toEqual([
        'authored.exchange.assetsUnavailable',
        'authored.exchange.requestReused',
        'authored.exchange.assetsUnavailable',
    ])

    alice.send({ type: 'exchange_cancel', exchangeId })
    const next = { ...command, exchangeId: open() }
    alice.send(next)
    alice.send(command)
    alice.send({ type: 'exchange_cancel', exchangeId: next.exchangeId })
    alice.send(next)
    expect(notices(alice).map((notice) => notice.textMessage?.key)).toEqual([
        'authored.exchange.assetsUnavailable',
        'authored.exchange.requestReused',
        'authored.exchange.assetsUnavailable',
        'authored.exchange.assetsUnavailable',
        'authored.exchange.assetsUnavailable',
    ])
    expect(notices(alice).every((notice) => notice.text === undefined)).toBe(
        true
    )
    expect(notices(bob)).toEqual([])
})

it('credits the giver of a settled gift once and ignores a rapid round trip of the same item', () => {
    const game = openScenarioRoom()
    room = game
    const alice = joinScenarioRoom(game, 'First giver')
    const bob = joinScenarioRoom(game, 'Second giver')
    walkToScenarioPoint(bob, alice.actor.position)
    const sword = createItemInstance('simple_sword')
    alice.actor.inventory.push(sword)
    const history = game.social.society.history
    const location = alice.actor.locationId

    const gift = (giver: typeof alice, receiver: typeof bob) => {
        giver.send({ type: 'exchange_invite', targetId: receiver.actor.id })
        const exchange = () => game.social.exchanges.snapshot(giver.actor.id)
        const exchangeId = exchange()?.id ?? ''
        receiver.send({ type: 'exchange_answer', exchangeId, accept: true })
        giver.send({
            type: 'exchange_offer',
            exchangeId,
            revision: exchange()?.revision ?? 0,
            gold: 0,
            items: [{ instanceId: sword.instanceId, quantity: 1 }],
        })
        const revision = exchange()?.revision ?? 0
        giver.send({ type: 'exchange_accept', exchangeId, revision })
        receiver.send({ type: 'exchange_accept', exchangeId, revision })
        expect(exchange()?.status).toBe('completed')
        return exchange()?.receiptId
    }

    const receipt = gift(alice, bob)
    expect(history.knownIncidents(bob.actor.id, location)).toMatchObject([
        { kind: 'help', actorId: alice.actor.id, targetId: bob.actor.id },
    ])
    expect(history.knownIncidents(alice.actor.id, location)).toEqual([])
    expect(
        history.knownReputation(bob.actor.id, location, alice.actor.id)
    ).toEqual({ honesty: 1, usefulness: 6, danger: 0 })
    expect(gift(bob, alice)).not.toBe(receipt)
    expect(alice.actor.inventory).toContainEqual(sword)
    expect(history.knownIncidents(alice.actor.id, location)).toEqual([])
    expect(history.knownIncidents(bob.actor.id, location)).toHaveLength(1)

    vi.setSystemTime(Date.now() + 5 * 60_000)
    gift(alice, bob)
    expect(history.knownIncidents(bob.actor.id, location)).toHaveLength(2)
})

it('pauses a stationary route beyond its failure timeout and revalidates it on exchange close', () => {
    room = openScenarioRoom()
    const alice = joinScenarioRoom(room, 'Pausing Alice')
    const bob = joinScenarioRoom(room, 'Pausing Bob')
    walkToScenarioPoint(bob, alice.actor.position)
    const destination = nearbyScenarioPoint(room, alice.actor)
    alice.send({ type: 'move_to', target: destination })
    const position = { ...alice.actor.position }
    alice.send({ type: 'exchange_invite', targetId: bob.actor.id })
    const exchangeId = room.social.exchanges.snapshot(alice.actor.id)?.id ?? ''
    expect(room.social.exchanges.isPaused(alice.actor.id)).toBe(true)
    expect(room.social.exchanges.isPaused(bob.actor.id)).toBe(false)
    // This test observes authoritative movement, so avoid serializing 600 unused snapshots
    // while advancing the logical timeout. Reliable exchange events still get delivered.
    Object.assign(alice.socket, { getBufferedAmount: () => 1 })
    Object.assign(bob.socket, { getBufferedAmount: () => 1 })
    alice.send({ type: 'move_input', axis: { x: 1, y: 0 } })
    vi.advanceTimersByTime(15_000)
    expect(alice.actor.position).toEqual(position)
    alice.send({ type: 'exchange_cancel', exchangeId })
    expect(room.social.exchanges.isPaused(alice.actor.id)).toBe(false)
    expect(alice.actor.hasPath()).toBe(true)
    vi.advanceTimersByTime(500)
    expect(alice.actor.position).not.toEqual(position)
})

it('preserves a party invitation while exchange pauses its participants', () => {
    const game = openScenarioRoom()
    room = game
    const alice = joinScenarioRoom(game, 'Party Alice')
    const bob = joinScenarioRoom(game, 'Party Bob')
    walkToScenarioPoint(bob, alice.actor.position)
    const party = ({ actor }: typeof alice) =>
        game.snapshot(Date.now(), actor.locationId, actor.id).party
    const responseCount = () =>
        [...alice.sent, ...bob.sent].filter(
            ({ type }) => type === 'event' || type === 'error'
        ).length

    alice.send({ type: 'party_invite', targetId: bob.actor.id })
    const invitation = party(bob)?.invitations[0]
    if (invitation === undefined) {
        throw new Error('Missing party invitation')
    }
    const cancel = {
        type: 'party_cancel',
        invitationId: invitation.id,
    } as const

    alice.send({ type: 'exchange_invite', targetId: bob.actor.id })
    const exchangeId = game.social.exchanges.snapshot(alice.actor.id)?.id ?? ''
    expect(game.social.exchanges.isPaused(alice.actor.id)).toBe(true)
    const senderParty = party(alice)
    const beforeCancel = responseCount()
    alice.send(cancel)
    expect(responseCount()).toBe(beforeCancel)
    expect(party(alice)).toEqual(senderParty)

    bob.send({ type: 'exchange_answer', exchangeId, accept: true })
    expect(game.social.exchanges.isPaused(bob.actor.id)).toBe(true)
    const recipientParty = party(bob)
    const beforeAccept = responseCount()
    bob.send({
        type: 'party_answer',
        invitationId: invitation.id,
        accept: true,
    })
    expect(responseCount()).toBe(beforeAccept)
    expect(party(bob)).toEqual(recipientParty)
    expect(party(bob)?.invitations).toEqual([invitation])
    expect(party(bob)?.partyId).toBeNull()

    alice.send({ type: 'exchange_cancel', exchangeId })
    alice.send(cancel)
    expect(party(alice)?.invitations).toEqual([])
    expect(party(bob)?.invitations).toEqual([])
})
