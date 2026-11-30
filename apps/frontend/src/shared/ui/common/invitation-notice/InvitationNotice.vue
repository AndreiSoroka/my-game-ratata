<script setup lang="ts">
import { useId } from 'vue'

import { FantasyBorder } from '@/shared/ui/external/fantasy-ui-borders/border'
import { lightUiColors } from '@/shared/ui/theme'

import { UiButton, type UiButtonColors } from '../button'

defineProps<{ title: string; primaryLabel: string; secondaryLabel?: string }>()
const emit = defineEmits<{ primary: []; secondary: [] }>()
const headingId = useId()
const secondaryColors: UiButtonColors = {
    highlighted: {
        text: lightUiColors.panel.title,
        border: lightUiColors.border.wood,
        backgroundTop: 'transparent',
        backgroundBottom: 'transparent',
    },
    edge: 'transparent',
    shadow: 'transparent',
}
</script>

<template>
    <section class="invitation-notice" :aria-labelledby="headingId">
        <FantasyBorder
            border="border-014"
            :color="lightUiColors.border.wood"
            class="invitation-notice__content"
        >
            <h2 :id="headingId" class="invitation-notice__heading">{{ title }}</h2>
            <p class="invitation-notice__message" role="status"><slot /></p>
            <div class="invitation-notice__actions">
                <UiButton
                    class="invitation-notice__button"
                    appearance="panel"
                    panel="panel-001"
                    @click="emit('primary')"
                >
                    {{ primaryLabel }}
                </UiButton>
                <UiButton
                    v-if="secondaryLabel"
                    class="invitation-notice__button"
                    appearance="ghost"
                    border="border-001"
                    :colors="secondaryColors"
                    @click="emit('secondary')"
                >
                    {{ secondaryLabel }}
                </UiButton>
            </div>
        </FantasyBorder>
    </section>
</template>

<style scoped>
.invitation-notice {
    min-inline-size: 0;
}

.invitation-notice__content {
    display: grid;
    gap: 8px;
    justify-items: center;
    padding: 8px;
    background: var(--ui-light-panel-coffee);
    color: var(--ui-light-panel-text);
    text-align: center;
}

.invitation-notice__heading {
    margin: 0;
    color: var(--ui-light-panel-title);
    font: 500 20px/1.2 var(--ratata-font-family, sans-serif);
    overflow-wrap: anywhere;
}

.invitation-notice__message {
    max-inline-size: 100%;
    margin: 0;
    font:
        13px/1.35 system-ui,
        sans-serif;
    overflow-wrap: anywhere;
}

.invitation-notice__message :slotted(strong) {
    color: var(--ui-light-panel-title);
}

.invitation-notice__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    min-inline-size: 0;
    max-inline-size: 100%;
}

.invitation-notice__button {
    --ui-button-panel-padding: 3px 6px;
    min-inline-size: 0;
    font-size: 14px;
}

@media (max-width: 400px) {
    .invitation-notice__heading {
        font-size: 17px;
    }
}
</style>
