<script setup lang="ts">
import { ref } from 'vue'

import { GameplayScreen } from '@/pages/gameplay'
import { JoinGameScreen, useStartGameReadiness } from '@/pages/start-game'

const started = ref(false)
const {
    status: readiness,
    canEnter,
    debugCharacterSelection,
} = useStartGameReadiness(() => !started.value)
</script>

<template>
    <GameplayScreen
        v-model:started="started"
        :can-enter-world="canEnter"
        :debug-character-selection="debugCharacterSelection"
    >
        <template #start="start">
            <JoinGameScreen
                :nickname="start.nickname"
                :hero-class="start.heroClass"
                :archetype="start.archetype"
                :debug-character-selection="debugCharacterSelection"
                :joining="start.joining"
                :readiness="readiness"
                :error-message="start.errorMessage"
                @update:nickname="start.setNickname"
                @update:hero-class="start.setHeroClass"
                @update:archetype="start.setArchetype"
                @join="start.join"
                @nickname-edited="start.editNickname"
                @regenerate-name="start.regenerateName"
            />
        </template>
    </GameplayScreen>
</template>
