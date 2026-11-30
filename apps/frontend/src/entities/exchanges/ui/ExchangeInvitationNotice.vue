<script setup lang="ts">
import { computed } from 'vue'

import { tGame } from '@/shared/lib/i18n'
import { InvitationNotice } from '@/shared/ui/common'

import type { ExchangeInvitationDirection } from '../model/exchangeInvitation'

const props = defineProps<{ partnerName: string; direction: ExchangeInvitationDirection }>()
const emit = defineEmits<{ accept: []; decline: []; cancel: [] }>()
const incoming = computed(() => props.direction === 'incoming')
</script>

<template>
    <InvitationNotice
        class="exchange-invitation"
        :title="tGame(incoming ? 'game.trade.tradeInvitation' : 'game.trade.invitationSent')"
        :primary-label="tGame(incoming ? 'game.trade.startTrading' : 'game.trade.cancelInvitation')"
        :secondary-label="incoming ? tGame('game.trade.decline') : undefined"
        @primary="incoming ? emit('accept') : emit('cancel')"
        @secondary="emit('decline')"
    >
        <template v-if="incoming">
            <strong>{{ partnerName }}</strong> {{ tGame('game.trade.wantsTradeWithYou') }}
        </template>
        <template v-else>
            {{ tGame('game.trade.waitingFor') }} <strong>{{ `«${partnerName}»` }}</strong>
            {{ tGame('game.trade.answerTradeInvitation') }}
        </template>
    </InvitationNotice>
</template>
