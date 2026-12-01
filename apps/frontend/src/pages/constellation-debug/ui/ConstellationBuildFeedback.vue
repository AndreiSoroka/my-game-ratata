<script setup lang="ts">
import type { ConstellationNodeSnapshot } from '@my-game-ratata/contracts'
import { computed, nextTick, ref, watch } from 'vue'

import { gameLocale, tGame, tLocalized } from '@/shared/lib/i18n'
import { UiButton, UiFrame } from '@/shared/ui/common'

import type { BuildCascade, BuildFeedback, BuildNoticePause } from '../model/useConstellationBuild'

const props = defineProps<{
    feedback?: BuildFeedback
    cascade?: BuildCascade
    nodes: ConstellationNodeSnapshot[]
}>()
const emit = defineEmits<{
    inspect: [id: string]
    pause: [reason: BuildNoticePause]
    resume: [reason: BuildNoticePause]
}>()
const notice = ref<HTMLElement>()
function nodeName(id: string): string {
    const node = props.nodes.find((entry) => entry.id === id)
    return tLocalized(node?.nameMessage, node?.name ?? id)
}
const cascadeNames = computed(() =>
    new Intl.ListFormat(gameLocale.value).format(props.cascade?.ids.slice(0, 3).map(nodeName) ?? [])
)
const feedbackText = computed(
    () =>
        props.feedback?.text ??
        tGame('game.constellationDebug.needParents', {
            names: new Intl.ListFormat(gameLocale.value).format(
                props.feedback?.missingParents.map((id) =>
                    tGame('game.constellationDebug.quotedStar', { name: nodeName(id) })
                ) ?? []
            ),
        })
)
function focusOut(event: FocusEvent): void {
    if (!(event.relatedTarget instanceof Node) || !notice.value?.contains(event.relatedTarget))
        emit('resume', 'focus')
}
watch(
    () => props.feedback?.id ?? props.cascade?.id,
    async () => {
        await nextTick()
        if (notice.value?.matches(':hover')) emit('pause', 'pointer')
        if (document.activeElement && notice.value?.contains(document.activeElement))
            emit('pause', 'focus')
    }
)
</script>
<template>
    <section
        v-if="feedback || cascade"
        ref="notice"
        class="build-feedback game-frame-host"
        :class="{ 'build-feedback--info': !feedback }"
        aria-live="polite"
        aria-atomic="true"
        data-testid="debug-build-feedback"
        @pointerenter="emit('pause', 'pointer')"
        @pointerleave="emit('resume', 'pointer')"
        @focusin="emit('pause', 'focus')"
        @focusout="focusOut"
    >
        <UiFrame variant="panel" />
        <div
            v-if="feedback"
            :key="feedback.id"
            class="build-blocked"
            role="status"
            data-testid="debug-build-blocked"
        >
            <p>{{ feedbackText }}</p>
            <UiButton
                size="compact"
                v-for="id in feedback.missingParents"
                :key="id"
                :data-find-parent="id"
                @click="emit('inspect', id)"
            >
                {{ tGame('game.constellationDebug.showParent', { name: nodeName(id) }) }}
            </UiButton>
        </div>
        <div v-else-if="cascade" :key="cascade.id" role="status" data-testid="debug-build-cascade">
            <strong>{{
                tGame('game.constellationDebug.disabledStars', { count: cascade.ids.length })
            }}</strong>
            <p>
                {{
                    tGame(
                        cascade.ids.length > 3
                            ? 'game.constellationDebug.extraDisabledStars'
                            : 'game.constellationDebug.listedDisabledStars',
                        {
                            names: cascadeNames,
                            count: cascade.ids.length - 3,
                        }
                    )
                }}
            </p>
        </div>
    </section>
</template>
<style scoped>
.build-feedback {
    position: fixed;
    right: 16px;
    bottom: max(16px, env(safe-area-inset-bottom));
    z-index: 30;
    box-sizing: border-box;
    width: min(360px, calc(100vw - 32px));
    padding: 12px 16px;
    border: 1px solid transparent;
    color: #f4dfae;
    font-size: 12px;
    line-height: 1.5;
}
.build-feedback--info {
    pointer-events: none;
}
p {
    margin: 0;
}
strong + p {
    margin-top: 4px;
}
.build-blocked {
    display: grid;
    gap: 8px;
}
button {
    min-height: 44px;
    border: 1px solid transparent;
    padding: 8px 10px;
    text-align: left;
    cursor: pointer;
}
</style>
