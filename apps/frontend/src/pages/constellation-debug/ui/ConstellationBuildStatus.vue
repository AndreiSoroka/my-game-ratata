<script setup lang="ts">
import { tGame } from '@/shared/lib/i18n'
import { UiButton, UiFrame } from '@/shared/ui/common'
defineProps<{ name: string; enabled: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
</script>
<template>
    <div class="build-status game-frame-host">
        <UiFrame variant="panel" />
        <span>{{
            enabled
                ? tGame('game.constellationDebug.starIncluded')
                : tGame('game.constellationDebug.starExcluded')
        }}</span>
        <UiButton
            size="compact"
            role="switch"
            data-testid="selected-star-toggle"
            :aria-label="tGame('game.constellationDebug.inBuild', { name })"
            :aria-checked="enabled"
            @click="emit('toggle')"
        >
            {{
                enabled
                    ? tGame('game.constellationDebug.disable')
                    : tGame('game.constellationDebug.enable')
            }}
        </UiButton>
    </div>
</template>
<style scoped>
.build-status {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    border: 1px solid transparent;
    border-bottom: 0;
    color: #b8cbd3;
    font-size: 12px;
}
button {
    min-height: 44px;
    padding: 8px 12px;
    border: 1px solid transparent;
    cursor: pointer;
}
</style>
