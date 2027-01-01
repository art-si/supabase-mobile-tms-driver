<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobilePickerTrigger from '@mobile-core/components/MobilePickerTrigger.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileSearch from '@mobile-core/components/MobileSearch.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import MobileSelectionMark from '@mobile-core/components/MobileSelectionMark.vue'
import { serviceChoices, type ServiceKind } from '@/api/operations/driver-service-list'
import type { EligibleAppointmentWaybill } from '@/api/operations/appointment'
import { useDriverServiceList } from '@/composables/useDriverServiceList'

defineOptions({ options: { virtualHost: true, styleIsolation: 'apply-shared' }, name: 'DriverServicePicker' })
const props = defineProps<{ kind: ServiceKind; field: string; label: string; value?: string; selected?: string; disabled?: boolean; invalid?: boolean }>()
const emit = defineEmits<{ select: [row: EligibleAppointmentWaybill] }>()
const opened = ref(false), search = ref(''), keyword = ref<string>(), keyboard = ref(0)
const appointmentSnap = ref<number>()
const settled = computed(() => search.value.trim() === keyword.value)
const { items, next, error, moreError, loading: requesting, loadingMore, clear, load, requestMore } = useDriverServiceList(
  (token, cursor) => serviceChoices(token, props.kind, keyword.value, cursor), () => opened.value && settled.value)
const pulling = ref(false)
const loading = computed(() => requesting.value && !pulling.value)
function setAppointmentSnap(value: number) {
  // #ifdef APP-HARMONY && VUE3-VAPOR
  if (opened.value && props.field === 'appointment-waybill') appointmentSnap.value = value
  // #endif
}
// No query has settled while MobileSearch is debouncing, even if the user
// types back to the previous keyword. Do not flash the no-results message.
watch(() => search.value.trim(), query => {
  // Keep H5's expanded search stop through blur and clearing. A drag takes precedence.
  if (query && appointmentSnap.value == null) setAppointmentSnap(.9)
  keyword.value = undefined
  clear()
}, { flush: 'sync' })
watch(() => props.kind, () => { opened.value = false })
watch(opened, active => {
  clear()
  keyboard.value = 0
  search.value = ''
  keyword.value = ''
  if (active) {
    appointmentSnap.value = undefined
    void load()
  }
})
function find(text: string) {
  keyword.value = text.trim()
  if (opened.value) void load()
}
function location(row: EligibleAppointmentWaybill) {
  return [row.station, row.plateNo].filter(Boolean).join(' · ')
}
// #ifdef H5
// Keep the current rows behind the pull header. Typing clears the old
// request synchronously, so the next search immediately owns its status.
watch(requesting, active => { if (!active) pulling.value = false }, { flush: 'sync' })
// #endif
function refresh() {
  if (requesting.value) return
  void load()
  // #ifdef H5
  pulling.value = requesting.value
  // #endif
}
function pick(row: EligibleAppointmentWaybill) {
  if (!opened.value || props.disabled || !settled.value || pulling.value) return
  emit('select', row)
  opened.value = false
}
</script>
<template>
  <MobilePickerTrigger :id="field" :label="label" :value="value" placeholder="选择运单…" :expanded="opened"
    :disabled="disabled" :invalid="invalid" @click="opened = true" />
  <MobileBottomSheet v-model="opened" :title="label" :trigger-id="field" close-label="关闭运单选择" material="glass" content-insets
    :snap="appointmentSnap" @update:snap="setAppointmentSnap"
    :keyboard-height="keyboard" :refreshable="settled && !loadingMore" :refreshing="requesting && !loadingMore"
    @refresh="refresh" @reach-bottom="requestMore(true)" hide-footer glass-controls menu-backdrop>
    <template #toolbar>
      <MobileSearch v-model="search" :name="field + '-search'" label="搜索运单" placeholder="运单号、车牌或地点"
        live liquid fit-keyboard separate-clear :clear-focus-active="opened && !disabled"
        @search="find" @keyboard="keyboard = $event" />
    </template>
    <view class="service-picker driver-stack">
      <MobileLoadError v-if="error" :message="error" inline @retry="load()" />
      <MobileLoadingStatus v-else-if="!settled || (loading && !loadingMore)" block label="正在查询运单…" />
      <view v-else-if="items.length" class="mobile-group">
        <MobileAction v-for="(row, index) in items" :key="row.id" class="mobile-row driver-service-option" variant="row"
          :aria-label="row.waybillNo" :aria-pressed="selected === row.id" :disabled="pulling" @click="pick(row)">
          <!-- #ifdef APP-HARMONY && VUE3-VAPOR -->
          <view v-if="index > 0" class="mobile-row__divider" aria-hidden="true" />
          <!-- #endif -->
          <view class="mobile-row__body"><text class="mobile-row__label">{{ row.waybillNo }}</text>
            <text v-if="row.station || row.plateNo" class="mobile-row__detail">{{ location(row) }}</text></view>
          <MobileSelectionMark :selected="selected === row.id" />
        </MobileAction>
      </view>
      <text v-else class="driver-copy">没有符合条件的运单。</text>
      <MobileListFooter v-if="next || moreError" auto-load :auto-load-key="next?.id || ''"
        :can-load-more="!!next && settled" :loading="loadingMore" :error="moreError" @more="requestMore" />
    </view>
  </MobileBottomSheet>
</template>
<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;
.service-picker { @include native-layout.sheet-content-insets(12px, 12px); }
/* #ifdef APP-HARMONY && VUE3-VAPOR */
// Vapor adds padding outside the action's 48px minimum. Inset the text
// instead so a single line keeps that target and long locations can wrap.
.driver-service-option.mobile-action { padding-top: 0; padding-bottom: 0; }
.mobile-row__body { padding-top: 10px; padding-bottom: 10px; }
.mobile-row__label { font-size: 15px; line-height: 1.35; }
.mobile-row__detail { margin-top: 4px; font-size: 13px; line-height: 1.45; }
/* #endif */
</style>
