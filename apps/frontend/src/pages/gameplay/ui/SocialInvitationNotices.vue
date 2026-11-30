<script setup lang="ts">
import type { ClientMessage, WorldSnapshot } from '@my-game-ratata/contracts'
import { computed, ref } from 'vue'

import { characterName, tGame } from '@/shared/lib/i18n'
import { InvitationNotice } from '@/shared/ui/common'
import { ExchangeInvitationWidget } from '@/widgets/exchanges'

const props = defineProps<{
    snapshot: WorldSnapshot
    playerId: string
    available: boolean
    canActOnInvitation: boolean
    exchangeWindowVisible: boolean
    whisperVisible: boolean
}>()
const emit = defineEmits<{ command: [message: ClientMessage]; restoreFocus: [] }>()
const element = ref<HTMLElement>()
const exchange = computed(() => props.snapshot.social?.exchange)
const tradeInvitation = computed(() =>
    exchange.value?.status === 'invited' ? exchange.value : undefined
)
const partyInvitations = computed(() =>
    (props.snapshot.party?.invitations ?? [])
        .filter(
            (invitation) =>
                invitation.expiresAt > props.snapshot.serverTime &&
                (invitation.fromId === props.playerId || invitation.toId === props.playerId)
        )
        .map((invitation) => {
            const incoming = invitation.toId === props.playerId
            return {
                id: invitation.id,
                incoming,
                partnerName: incoming
                    ? characterName(invitation.fromId, invitation.fromName)
                    : characterName(invitation.toId, invitation.toName),
            }
        })
)
const canActOnPartyInvitation = computed(
    () =>
        props.canActOnInvitation &&
        exchange.value?.status !== 'active' &&
        !props.exchangeWindowVisible &&
        tradeInvitation.value?.incoming !== false
)

function answerInvitation(exchangeId: string, accept: boolean): void {
    const current = exchange.value
    if (
        !props.canActOnInvitation ||
        current?.id !== exchangeId ||
        current.status !== 'invited' ||
        !current.incoming
    )
        return
    emit('command', { type: 'exchange_answer', exchangeId, accept })
    if (!accept) emit('restoreFocus')
}
function cancelInvitation(exchangeId: string): void {
    const current = exchange.value
    if (
        !props.canActOnInvitation ||
        current?.id !== exchangeId ||
        current.status !== 'invited' ||
        current.incoming
    )
        return
    emit('command', { type: 'exchange_cancel', exchangeId })
    emit('restoreFocus')
}
function respondToPartyInvitation(invitationId: string, accept: boolean): void {
    if (!canActOnPartyInvitation.value) return
    const invitation = partyInvitations.value.find((entry) => entry.id === invitationId)
    if (!invitation) return
    if (invitation.incoming) emit('command', { type: 'party_answer', invitationId, accept })
    else emit('command', { type: 'party_cancel', invitationId })
    emit('restoreFocus')
}

defineExpose({ element })
</script>

<template>
    <div
        v-if="available && (tradeInvitation || partyInvitations.length)"
        ref="element"
        class="social-notices"
        role="group"
        :aria-label="
            tGame(partyInvitations.length ? 'game.invitation.label' : 'game.world.tradeInvitations')
        "
    >
        <ExchangeInvitationWidget
            v-if="tradeInvitation"
            :exchange="tradeInvitation"
            class="social-notices__invitation"
            :class="{ 'social-notices__invitation--over-whisper': whisperVisible }"
            :inert="!canActOnInvitation || undefined"
            data-game-input-owner
            @pointerdown.stop
            @accept="answerInvitation($event, true)"
            @decline="answerInvitation($event, false)"
            @cancel="cancelInvitation"
        />
        <InvitationNotice
            v-for="invitation in partyInvitations"
            :key="invitation.id"
            class="social-notices__invitation"
            :class="{ 'social-notices__invitation--over-whisper': whisperVisible }"
            :title="
                tGame(
                    invitation.incoming
                        ? 'game.invitation.partyInvitation'
                        : 'game.world.invitationSent'
                )
            "
            :primary-label="
                tGame(
                    invitation.incoming
                        ? 'game.world.acceptInvitation'
                        : 'game.invitation.cancelPartyInvitation'
                )
            "
            :secondary-label="invitation.incoming ? tGame('game.trade.decline') : undefined"
            :inert="!canActOnPartyInvitation || undefined"
            data-game-input-owner
            @pointerdown.stop
            @primary="respondToPartyInvitation(invitation.id, true)"
            @secondary="respondToPartyInvitation(invitation.id, false)"
        >
            <template v-if="invitation.incoming">
                <strong>{{ invitation.partnerName }}</strong>
                {{ tGame('game.invitation.invitesYouToParty') }}
            </template>
            <template v-else>
                {{ tGame('game.trade.waitingFor') }}
                <strong>{{ `«${invitation.partnerName}»` }}</strong>
                {{ tGame('game.invitation.answerPartyInvitation') }}
            </template>
        </InvitationNotice>
    </div>
</template>
