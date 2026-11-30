import type { GameLocale } from '@my-game-ratata/contracts'

import type { GameCharacter } from './character'
import type { NpcConversationSource } from './npcReplyQueue'
import type { GameRoom } from './room'
import type { NpcHeardSpeech } from './roomNpcConversations'
import { lastEatenSlimeAlly } from './slimeMealMemory'

export function replyToSlimeMealQuestion(
    room: GameRoom,
    recipient: GameCharacter,
    npc: GameCharacter,
    event: NpcHeardSpeech,
    source: NpcConversationSource
): boolean {
    if (npc.id !== 'npc_magic_slime_1') {
        return false
    }
    const locale = room.localeFor(recipient.id)
    const reply = kaplyaMealReply(npc, event.text, locale)
    return (
        reply !== undefined &&
        room.social.npcSpeech.turns.publishReply(
            npc,
            recipient,
            source,
            reply,
            event.at,
            locale
        )
    )
}

export function kaplyaMealReply(
    npc: GameCharacter,
    message: string,
    locale: GameLocale
): string | undefined {
    if (npc.id !== 'npc_magic_slime_1') {
        return undefined
    }
    const text = normalized(message)
    const question =
        text.includes('?') ||
        /(?:почему|зачем|кто|кого|что|как|why|who|what|how|did you)/u.test(text)
    if (!question || !referencesMeal(npc, text)) {
        return undefined
    }
    return locale === 'en'
        ? 'I didn’t mean to. Instincts. By the time I thought it through, they’d already finished eating.'
        : 'Я не хотело. Это всё инстинкты. Пока я думало, они уже доели.'
}

function normalized(text: string): string {
    return text.toLocaleLowerCase().replaceAll('ё', 'е')
}

function referencesMeal(npc: GameCharacter, text: string): boolean {
    const eating =
        /(?:съел[аои]?|сожрал[аои]?|поглотил[аои]?|пожрал[аои]?|\bate\b|\bdevoured\b|\bdid you eat\b)/u.test(
            text
        )
    const named = lastEatenSlimeAlly(npc, (name) =>
        text.includes(normalized(name))
    )
    if (
        named !== undefined &&
        (eating || /(?:случил|пропал|куда|where|happened)/u.test(text))
    ) {
        return true
    }
    return (
        eating &&
        referencesUnnamedAlly(text) &&
        lastEatenSlimeAlly(npc) !== undefined
    )
}

function referencesUnnamedAlly(text: string): boolean {
    return (
        /(?:съел[аои]?|сожрал[аои]?|поглотил[аои]?|пожрал[аои]?)\s+(?:(?:моего|нашего|своего|этого|мою|нашу|свою|эту)\s+)?(?:союзника|товарища|друга|подругу|сопартийца)[\s?!.,]*$/u.test(
            text
        ) ||
        /\b(?:ate|devoured|did you eat)\s+(?:(?:my|our|your|the|that)\s+)?(?:ally|companion|friend|teammate)[\s?!.,]*$/u.test(
            text
        )
    )
}
