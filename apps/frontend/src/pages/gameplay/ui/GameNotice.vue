<script setup lang="ts">
import './gameNotice.css'

import { ref } from 'vue'

import { UiFrame } from '@/shared/ui/common'

import { useGameOverlayHeight } from '../model/useGameOverlayHeight'

defineProps<{ text: string }>()
const notice = ref<HTMLElement>()
useGameOverlayHeight(notice, '--ratata-game-notice-height')
</script>

<template>
    <p ref="notice" class="game-notice game-frame-host" role="status" aria-live="polite">
        <UiFrame variant="panel" />{{ text }}
    </p>
</template>
