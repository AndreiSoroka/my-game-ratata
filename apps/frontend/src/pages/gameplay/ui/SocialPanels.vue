<script setup lang="ts">
import './socialWindows.css'

import type { CharacterSnapshot, ClientMessage, WorldSnapshot } from '@my-game-ratata/contracts'
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import { focusWorldInput } from '@/game/ui/keyboardOwnership'
import { tGame } from '@/shared/lib/i18n'
import { UiButton } from '@/shared/ui/common'

import { marketWindowContext } from '../model/marketWindowContext'
import ExchangeWindow from './ExchangeSessionWindow.vue'
import QuestOfferWindow from './QuestOfferWindow.vue'
import QuestTurnInWindow from './QuestTurnInWindow.vue'
import SocialInvitationNotices from './SocialInvitationNotices.vue'
import WhisperWindow from './WhisperWindow.vue'

const props = defineProps<{
    snapshot: WorldSnapshot
    player: CharacterSnapshot
    characters: CharacterSnapshot[]
    connected: boolean
}>()
const emit = defineEmits<{ command: [message: ClientMessage]; open: [] }>()
const marketContext = inject(marketWindowContext, undefined)
const adventureWindowOpen = computed(
    () =>
        marketContext?.shopOpen.value === true ||
        props.snapshot.adventure?.dialogue?.kind === 'herb_lesson'
)
const whisperTarget = ref<string>()
const openedExchangeId = ref<string>()
const hiddenExchangeId = ref<string>()
const hints = ref<HTMLElement>()
const notices = ref<InstanceType<typeof SocialInvitationNotices>>()
const social = computed(() => props.snapshot.social)
const whisper = computed(() => social.value?.whisper)
const exchange = computed(() => social.value?.exchange)
const available = computed(() => props.player.alive && props.connected)
const turnInVisible = computed(() => available.value && Boolean(social.value?.questTurnIn))
const visibleQuestOffer = computed(() =>
    available.value && !turnInVisible.value ? social.value?.questOffer : undefined
)
const hasQuestWindow = computed(() => turnInVisible.value || Boolean(visibleQuestOffer.value))
const canActOnInvitation = computed(() => available.value && !hasQuestWindow.value)
const visibleExchange = computed(() => {
    const current = exchange.value
    if (
        canActOnInvitation.value &&
        current &&
        hiddenExchangeId.value !== current.id &&
        (current.status === 'active' ||
            (current.status === 'cancelled' && openedExchangeId.value === current.id))
    )
        return current
    return undefined
})
const whisperVisible = computed(
    () =>
        canActOnInvitation.value &&
        !visibleExchange.value &&
        Boolean(whisper.value) &&
        whisper.value?.partnerId === whisperTarget.value
)
const hasOpenWindow = computed(
    () =>
        hasQuestWindow.value ||
        Boolean(visibleExchange.value) ||
        (whisperVisible.value && !adventureWindowOpen.value)
)
watch(
    () => (whisperVisible.value ? whisper.value?.partnerId : undefined),
    (partnerId) => {
        if (marketContext) marketContext.whisperPartnerId.value = partnerId
    },
    { immediate: true }
)
onBeforeUnmount(() => {
    if (marketContext) marketContext.whisperPartnerId.value = undefined
})
function prepare(): void {
    emit('open')
    emit('command', { type: 'release_input' })
}
function command(message: ClientMessage): void {
    if (message.type === 'whisper_open') {
        whisperTarget.value = message.targetId
        prepare()
    }
    if (
        (message.type === 'quest_offer_answer' || message.type === 'quest_turn_in_confirm') &&
        message.accept
    )
        whisperTarget.value = undefined
    if (
        message.type === 'quest_turn_in_confirm' &&
        !message.accept &&
        whisper.value?.available &&
        whisper.value.partnerId === social.value?.questTurnIn?.issuerId
    )
        whisperTarget.value = whisper.value.partnerId
    emit('command', message)
}
function showWhisper(): void {
    whisperTarget.value = whisper.value?.partnerId
    prepare()
}
function restoreFocus(): void {
    void nextTick(() => focusWorldInput())
}
function closeWhisper(): void {
    whisperTarget.value = undefined
    emit('command', { type: 'whisper_close' })
    restoreFocus()
}
function closeExchange(): void {
    const current = visibleExchange.value
    hiddenExchangeId.value = current?.id
    openedExchangeId.value = undefined
    if (current?.status === 'active')
        emit('command', { type: 'exchange_cancel', exchangeId: current.id })
    restoreFocus()
}
watch(
    () => props.player.id,
    () => {
        whisperTarget.value = undefined
        openedExchangeId.value = undefined
        hiddenExchangeId.value = undefined
    }
)
watch(
    () => (visibleExchange.value?.status === 'active' ? visibleExchange.value.id : undefined),
    (id) => {
        if (id === undefined || openedExchangeId.value === id) return
        openedExchangeId.value = id
        prepare()
    },
    { immediate: true }
)
watch(
    () => `${exchange.value?.id ?? ''}:${exchange.value?.status ?? ''}`,
    () => {
        if (exchange.value?.status !== 'completed') return
        hiddenExchangeId.value = exchange.value.id
        openedExchangeId.value = undefined
        whisperTarget.value = undefined
        restoreFocus()
    },
    { immediate: true }
)
watch(
    [
        () => visibleQuestOffer.value?.id,
        () => (turnInVisible.value ? social.value?.questTurnIn?.id : undefined),
    ],
    ([offerId, turnInId], previous) => {
        if (!offerId && !turnInId) {
            if (available.value && previous?.some(Boolean) && !whisperVisible.value) restoreFocus()
            return
        }
        prepare()
        if (turnInId) whisperTarget.value = undefined
        const issuerId = visibleQuestOffer.value?.issuerId
        if (issuerId && whisper.value?.partnerId !== issuerId)
            emit('command', { type: 'whisper_open', targetId: issuerId })
    },
    { immediate: true }
)
watch(available, (value) => {
    if (!value) whisperTarget.value = undefined
})
watch(
    [() => notices.value?.element, hints],
    ([noticePanel, hintPanel], _, onCleanup) => {
        const container = (noticePanel ?? hintPanel)?.closest<HTMLElement>('.game-screen')
        if (!container) return
        const measure = (): void => {
            container.style.setProperty(
                '--ratata-social-notices-height',
                `${Math.ceil(noticePanel?.getBoundingClientRect().height ?? 0)}px`
            )
            container.style.setProperty(
                '--ratata-social-hints-height',
                `${Math.ceil(hintPanel?.getBoundingClientRect().height ?? 0)}px`
            )
        }
        measure()
        const resize =
            typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
        if (noticePanel) resize?.observe(noticePanel)
        if (hintPanel) resize?.observe(hintPanel)
        onCleanup(() => {
            resize?.disconnect()
            container.style.removeProperty('--ratata-social-notices-height')
            container.style.removeProperty('--ratata-social-hints-height')
        })
    },
    { flush: 'post' }
)
defineExpose({ command, hasOpenWindow })
</script>
<template>
    <SocialInvitationNotices
        ref="notices"
        :snapshot="snapshot"
        :player-id="player.id"
        :available="available"
        :can-act-on-invitation="canActOnInvitation"
        :exchange-window-visible="Boolean(visibleExchange)"
        :whisper-visible="whisperVisible"
        @command="emit('command', $event)"
        @restore-focus="restoreFocus"
    />
    <div
        v-if="available && whisper && !hasOpenWindow && !adventureWindowOpen"
        ref="hints"
        class="social-hints"
    >
        <UiButton variant="success" @click="showWhisper">
            {{ tGame('game.world.whisper') }} {{ whisper.partnerName
            }}{{ whisper.messages.length ? tGame('game.world.newSpeechSuffix') : '' }}
        </UiButton>
    </div>
    <QuestTurnInWindow
        v-if="turnInVisible && social?.questTurnIn"
        :key="social.questTurnIn.id"
        :prompt="social.questTurnIn"
        :server-time="snapshot.serverTime"
        :player-id="player.id"
        :conversation="whisper"
        @command="command"
    />
    <QuestOfferWindow
        v-else-if="visibleQuestOffer"
        :key="visibleQuestOffer.id"
        :offer="visibleQuestOffer"
        :characters="characters"
        :server-time="snapshot.serverTime"
        :player-id="player.id"
        :conversation="whisper"
        @command="command"
    />
    <ExchangeWindow
        v-else-if="visibleExchange"
        :key="visibleExchange.id"
        :exchange="visibleExchange"
        :player="player"
        :gold="snapshot.adventure?.gold ?? 0"
        :conversation="whisper"
        @close="closeExchange"
        @command="command"
    />
    <WhisperWindow
        v-else-if="whisperVisible && whisper"
        :suspended="adventureWindowOpen"
        :conversation="whisper"
        :player-id="player.id"
        @close="closeWhisper"
        @command="command"
    />
</template>
