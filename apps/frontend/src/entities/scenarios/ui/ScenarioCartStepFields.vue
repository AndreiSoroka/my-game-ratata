<script setup lang="ts">
import type { ScenarioStep } from '@my-game-ratata/contracts'
import { computed } from 'vue'

import { tGame } from '@/shared/lib/i18n'
import { UiSelect } from '@/shared/ui/common'

import { scenarioTargetLabel, type ScenarioVisibleTarget } from '../model/scenarioDestination'

const props = defineProps<{ targets: ScenarioVisibleTarget[] }>()
const modelValue = defineModel<Extract<ScenarioStep, { kind: 'cart' }>>({ required: true })
const carts = computed(() => props.targets.filter((entry) => entry.kind === 'cart'))
const cartId = computed(() =>
    modelValue.value.action === 'attach' ? (modelValue.value.cartId ?? '') : ''
)
const missingCart = computed(
    () => cartId.value !== '' && !carts.value.some((entry) => entry.id === cartId.value)
)
function changeAction(event: Event): void {
    const action = (event.target as HTMLSelectElement).value === 'detach' ? 'detach' : 'attach'
    const { id, kind } = modelValue.value
    modelValue.value = { id, kind, action }
}
function changeTarget(event: Event): void {
    const selected = (event.target as HTMLSelectElement).value
    const { id, kind } = modelValue.value
    modelValue.value = {
        id,
        kind,
        action: 'attach',
        ...(selected && carts.value.some((entry) => entry.id === selected)
            ? { cartId: selected }
            : {}),
    }
}
</script>

<template>
    <label>
        {{ tGame('game.automation.cartAction') }}
        <UiSelect :border-width="4" :value="modelValue.action" @change="changeAction">
            <option value="attach">{{ tGame('game.automation.attachCart') }}</option>
            <option value="detach">{{ tGame('game.automation.detachCart') }}</option>
        </UiSelect>
    </label>
    <label v-if="modelValue.action === 'attach'">
        {{ tGame('game.automation.cart') }}
        <UiSelect :border-width="4" :value="cartId" @change="changeTarget">
            <option value="">{{ tGame('game.automation.nearestValidTarget') }}</option>
            <option v-for="target in carts" :key="target.id" :value="target.id">
                {{ scenarioTargetLabel(target) }}
            </option>
            <option v-if="missingCart" :value="cartId" disabled>
                {{ tGame('game.automation.selectedTargetIsCurrentlyOut') }}
            </option>
        </UiSelect>
    </label>
</template>
