import type { ExchangeSnapshot } from '@my-game-ratata/contracts'

import { characterName } from '@/shared/lib/i18n'

export type ExchangeInvitationSnapshot = Pick<
    ExchangeSnapshot,
    'id' | 'status' | 'partnerName' | 'incoming'
> &
    Partial<Pick<ExchangeSnapshot, 'partnerId'>>

export type ExchangeInvitationDirection = 'incoming' | 'outgoing'

interface ExchangeInvitation {
    id: string
    partnerName: string
    direction: ExchangeInvitationDirection
}

export function projectExchangeInvitation(
    exchange: ExchangeInvitationSnapshot | null | undefined
): ExchangeInvitation | undefined {
    if (exchange?.status !== 'invited') return undefined
    return {
        id: exchange.id,
        partnerName:
            exchange.partnerId === undefined
                ? exchange.partnerName
                : characterName(exchange.partnerId, exchange.partnerName),
        direction: exchange.incoming ? 'incoming' : 'outgoing',
    }
}
