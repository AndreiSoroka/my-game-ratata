<script setup lang="ts">
import { tGame } from '@/shared/lib/i18n'
import { UiButton, UiFrame } from '@/shared/ui/common'
defineProps<{ count: number; total: number }>()
const emit = defineEmits<{ clear: []; all: []; reset: [] }>()
</script>
<template>
    <section
        class="build-toolbar game-frame-host"
        :aria-label="tGame('game.constellationDebug.characterBuild')"
    >
        <UiFrame variant="panel" />
        <p data-testid="debug-build-count">
            {{ tGame('game.constellationDebug.buildCount', { count, total }) }}
        </p>
        <div>
            <UiButton size="compact" data-testid="debug-build-clear" @click="emit('clear')">
                {{ tGame('game.constellationDebug.disableAll') }}
            </UiButton>
            <UiButton size="compact" data-testid="debug-build-all" @click="emit('all')">
                {{ tGame('game.constellationDebug.enableAll') }}
            </UiButton>
            <UiButton size="compact" data-testid="debug-build-reset" @click="emit('reset')">
                {{ tGame('game.constellationDebug.classBuild') }}
            </UiButton>
        </div>
    </section>
</template>
<style scoped>
.build-toolbar {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) repeat(3, auto);
    align-items: center;
    gap: 12px;
    justify-content: space-between;
    margin-bottom: 16px;
    padding: 12px;
    border: 1px solid transparent;
}
p {
    margin: 0;
    color: #b8cbd3;
    font-size: 13px;
}
div {
    display: contents;
}
button {
    min-height: 44px;
    padding: 8px 12px;
    border: 1px solid transparent;
    cursor: pointer;
}
@media (max-width: 650px) {
    .build-toolbar {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}
</style>
