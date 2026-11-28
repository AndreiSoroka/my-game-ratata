import type { QuestRewardMode } from '@my-game-ratata/contracts'

import type { AdventureService } from './adventure'
import { chooseAdventureReply } from './adventureDialogue'
import { resolveAdventureNpc } from './adventureNpc'
import type { PlayerAdventure } from './adventureState'
import type { GameCharacter } from './character'
import {
    chooseHerbalismLesson,
    herbalismOffer,
    isHerbalismChoice,
} from './herbalismDialogue'
import type { NavigationService } from './navigation'
import { setAuthoredNotice } from './notices'
import { chooseNpcQuestDialogue } from './npcQuestDialogue'
import type { QuestGoldAwarder } from './questRewards'

export function createAdventureChoice(context: {
    service: AdventureService
    stateFor: (id: string) => PlayerAdventure
    now: () => number
    members: (id: string) => readonly string[]
    award: QuestGoldAwarder
    cityStory?: import('./cityStoryQuests').CityStoryQuests
}) {
    return (
        actor: GameCharacter,
        choiceId: string,
        locationNPCs: GameCharacter[],
        navigation?: NavigationService,
        now = context.now(),
        rewardMode?: QuestRewardMode
    ) => {
        const state = context.stateFor(actor.id)
        if (isHerbalismChoice(choiceId)) {
            const teacher = resolveAdventureNpc(
                actor,
                state.dialogue?.npcId,
                locationNPCs,
                now,
                navigation
            )
            chooseHerbalismLesson(actor, teacher, state, choiceId, now)
            return []
        }
        if (
            herbalismOffer(state.dialogue) !== undefined &&
            choiceId !== 'leave' &&
            choiceId !== 'close'
        ) {
            setAuthoredNotice(state, 'notice.dialogueChoiceUnavailable')
            return []
        }
        return (
            chooseNpcQuestDialogue(
                context.service,
                actor,
                state,
                choiceId,
                now
            ) ??
            chooseAdventureReply(
                actor,
                choiceId,
                locationNPCs,
                state,
                now,
                navigation,
                {
                    ...(rewardMode === undefined ? {} : { rewardMode }),
                    memberIds: context.members(actor.id),
                    award: context.award,
                    ...(context.cityStory === undefined
                        ? {}
                        : { cityStory: context.cityStory }),
                }
            )
        )
    }
}
