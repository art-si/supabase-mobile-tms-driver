<script setup lang="ts">
import { showMobileNotice } from '@mobile-core/mobile-notice'
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import { computed, ref } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { createLatestRequest } from '@mobile-core/latest-request'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import { useFormLeave } from '@mobile-core/form-leave'
import MobileEmptyState from '@mobile-core/components/MobileEmptyState.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobilePickerTrigger from '@mobile-core/components/MobilePickerTrigger.vue'
import DriverServicePicker from '@/components/business/layout/DriverServicePicker/index.vue'
import { serviceChoices } from '@/api/operations/driver-service-list'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobilePageSkeleton from '@mobile-core/components/MobilePageSkeleton.vue'
import { revealControl, usePageFieldKeyboard } from '@mobile-core/form-focus'
import MobileCalendarDate from '@mobile-core/components/MobileCalendarDate.vue'
import {
  appointmentError, submitDriverAppointment,
  type AppointmentKind, type EligibleAppointmentWaybill
} from '@/api/operations/appointment'
import { usePageTheme } from '@/composables/usePageTheme'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/utils/format'
import { appointmentKind, appointmentTypes, watchAppointmentQuery } from '../../utils/appointment'

const { theme, themeName, screenClass } = usePageTheme()
const auth = useAuthStore()
const kind = ref<AppointmentKind>('pickup')
const info = computed(() => appointmentTypes[kind.value])
const listUrl = computed(() => `/pages/appointment/index?kind=${kind.value}`)
const requestedId = ref('')
const eligible = ref<EligibleAppointmentWaybill[] | null>(null)
const selectedId = ref('')
const selected = computed(() => eligible.value?.find(item => item.id === selectedId.value))
const choices = computed(() => eligible.value?.map(item => ({
  id: item.id, name: [item.waybillNo, item.station].filter(Boolean).join(' · ')
})) || [])
function choose(row: EligibleAppointmentWaybill) {
  if (!eligible.value) return
  if (!eligible.value.some(item => item.id === row.id)) eligible.value = [...eligible.value, row]
  selectedId.value = row.id
}
const scheduledAt = ref<number>()
const formattedDate = computed(() => scheduledAt.value ? formatDateTime(new Date(scheduledAt.value).toISOString()) : '')
const dateOpen = ref(false)
const remark = ref('')
const loading = ref(false)
const saving = ref(false)
const submitted = ref(false)
const { adjustPosition, fieldKeyboard, keyboardInset } = usePageFieldKeyboard(
  () => !!eligible.value?.length && !dateOpen.value && !saving.value,
  {
    dockId: 'appointment-actions',
    group: { headingId: 'appointment-schedule', startId: 'appointment-time', endId: 'appointment-guidance' }
  }
)
const { leaveOpen, confirmBack, settleLeave } = useFormLeave(
  () => !submitted.value && !!(scheduledAt.value || remark.value.trim() || (choices.value.length > 1 && selectedId.value)),
  () => saving.value && !submitted.value
)
const error = ref('')
const saveError = ref('')
const validatedAt = ref(0)
const waybillError = computed(() => validatedAt.value && !selected.value ? '请选择预约运单。' : '')
const dateError = computed(() => {
  if (!validatedAt.value) return ''
  if (!scheduledAt.value) return '请选择预计入场时间。'
  return scheduledAt.value <= validatedAt.value ? '入场时间须晚于当前时间。' : ''
})
const defaultDate = new Date()
defaultDate.setMinutes(0, 0, 0)
defaultDate.setHours(defaultDate.getHours() + 1)
const requests = createLatestRequest()
let entryKind: AppointmentKind = 'pickup'

onLoad(query => {
  kind.value = appointmentKind(query?.kind)
  entryKind = kind.value
  requestedId.value = typeof query?.id === 'string' ? query.id : ''
  void load()
})
onUnload(requests.invalidate)
watchAppointmentQuery('Apply', query => {
  const nextKind = appointmentKind(query.kind)
  const nextId = typeof query.id === 'string' ? query.id : ''
  if (nextKind === kind.value && nextId === requestedId.value) return
  requests.invalidate()
  kind.value = nextKind
  requestedId.value = nextId
  eligible.value = null
  selectedId.value = ''
  scheduledAt.value = undefined
  dateOpen.value = false
  remark.value = ''
  loading.value = false
  saving.value = false
  submitted.value = false
  settleLeave(false)
  saveError.value = ''
  validatedAt.value = 0
  void load()
})

async function load() {
  if (loading.value) return
  const isCurrent = requests.snapshot()
  const requestKind = kind.value
  loading.value = true
  error.value = ''
  try {
    if (!await auth.ensureValidSession() || !isCurrent()) return
    const context = await auth.withFreshAccess(token => serviceChoices(token, requestKind, '', null, requestedId.value, 2))
    if (!isCurrent()) return
    const candidates = context.records
    eligible.value = candidates
    if (candidates.length === 1) selectedId.value = candidates[0]?.id || ''
  } catch (cause) {
    if (isCurrent()) error.value = appointmentError(cause, '申请信息同步失败，请稍后重试。')
  } finally {
    if (isCurrent()) loading.value = false
  }
}

function backToRecords() {
  const pages = getCurrentPages()
  if (kind.value === entryKind && pages[pages.length - 2]?.route === 'pages/appointment/index') uni.navigateBack()
  else uni.redirectTo({ url: listUrl.value })
}

async function submit() {
  if (saving.value) return
  saveError.value = ''
  validatedAt.value = Date.now()
  const waybill = selected.value
  const time = scheduledAt.value
  if (!waybill || !time || time <= validatedAt.value) {
    await revealControl(!waybill ? 'appointment-waybill' : 'appointment-time')
    return
  }
  const isCurrent = requests.snapshot()
  const requestKind = kind.value
  const requestRemark = remark.value
  saving.value = true
  try {
    await auth.withFreshAccess(token => submitDriverAppointment(
      token, requestKind, waybill.id, new Date(time).toISOString(), requestRemark
    ), false)
    if (!isCurrent()) return
    submitted.value = true
    backToRecords()
    showMobileNotice({ title: '申请已提交，等待调度确认', icon: 'none' })
  } catch (cause) {
    if (isCurrent()) saveError.value = appointmentError(cause, '暂未提交成功，已保留填写内容，请重试。')
  } finally {
    if (isCurrent()) saving.value = false
  }
}
</script>

<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page mobile-operation-form mobile-workspace--sticky-dock', screenClass]">
      <MobileTopBar title="车辆入场申请" :eyebrow="info.title" show-back capsule="always" :back-fallback="listUrl" guard-system-back :confirm-back="confirmBack" />
      <view class="driver-content driver-content--docked driver-operation-form appointment-content" role="main">
        <MobilePageSkeleton v-if="!eligible" label="正在核对可申请的运单…" :error="error" @retry="load" />
        <MobileEmptyState
          v-else-if="!eligible.length" icon="vehicle" title="当前没有可申请的运单"
          :description="requestedId ? '此运单状态可能已经更新或已有预约，请返回记录查看。' : info.scope"
        >
          <MobileAction variant="link" @click="backToRecords">返回预约记录</MobileAction>
        </MobileEmptyState>
        <template v-else>
          <view class="driver-card driver-stack">
            <MobileSectionHeading class="section-title driver-operation-heading" icon="waybill" :title="(kind === 'pickup' ? '提货' : '送货') + '运单和车辆'" />
            <MobileField v-if="choices.length > 1" field="appointment-waybill" label="预约运单" :error="waybillError" required
              :class="{ 'appointment-waybill--last': !selected }">
              <DriverServicePicker field="appointment-waybill" label="预约运单" :kind="kind"
                :value="selected?.waybillNo" :selected="selectedId" :disabled="saving" :invalid="!!waybillError" @select="choose" />
            </MobileField>
            <template v-if="selected">
              <view class="appointment-facts">
                <template v-if="choices.length === 1">
                  <view class="appointment-facts__row">
                    <text class="driver-copy appointment-facts__label">运单号</text>
                    <text class="appointment-facts__value" translate="no">{{ selected.waybillNo }}</text>
                  </view>
                </template>
                <view class="appointment-facts__row">
                  <text class="driver-copy appointment-facts__label">车牌号</text>
                  <text class="appointment-facts__value" translate="no">{{ selected.plateNo || '车牌待确认' }}</text>
                </view>
                <view class="appointment-facts__row appointment-facts__row--last">
                  <text class="driver-copy appointment-facts__label">入场区域</text>
                  <text class="appointment-facts__value">{{ selected.station || '以调度安排为准' }}</text>
                </view>
              </view>
            </template>
          </view>
          <view id="appointment-schedule" class="driver-card driver-stack">
            <MobileSectionHeading class="section-title driver-operation-heading" icon="schedule" title="预计入场安排" />
            <MobileField field="appointment-time" label="预计入场时间" :error="dateError" required>
              <MobilePickerTrigger
                id="appointment-time" label="选择预计入场时间" placeholder="选择日期和时间…"
                :value="formattedDate" :expanded="dateOpen" :invalid="!!dateError"
                :description="formattedDate ? `当前选中时间：${formattedDate}` : undefined"
                :described-by="dateError ? 'appointment-time-error' : undefined" :disabled="saving"
                @click="dateOpen = true"
              />
            </MobileField>
            <MobileField
              v-model="remark" field="appointment-remark" label="备注（选填）"
              placeholder="例如进场位置或装卸要求…" :maxlength="300" :disabled="saving" multiline
              :adjust-position="adjustPosition" @keyboard="fieldKeyboard($event, 'appointment-remark')"
            />
            <text id="appointment-guidance" class="driver-copy">请按调度确认的时间和地点入场。</text>
          </view>
        </template>
      </view>
      <view v-if="keyboardInset" :style="{ height: keyboardInset + 'px' }" aria-hidden="true" />
      <view v-if="eligible?.length" id="appointment-actions" class="mobile-dock mobile-dock--sticky" aria-label="预约申请操作"
        :style="keyboardInset ? { bottom: keyboardInset + 'px' } : undefined">
        <text v-if="saveError" class="mobile-dock__note mobile-dock__note--error" role="alert">{{ saveError }}</text>
        <MobileAction class="tms-primary-action mobile-dock__action" :aria-busy="saving" :disabled="saving" @click="submit">
          <text class="mobile-action__label">{{ saving ? '正在提交…' : '提交入场申请' }}</text>
        </MobileAction>
      </view>
      <MobileConfirmDialog
        v-model="leaveOpen" title="离开入场申请？" message="尚未提交的预约信息会丢失。"
        confirm-text="离开" @confirm="settleLeave(true)" @cancel="settleLeave(false)"
      />
      <MobileCalendarDate
        :model-value="scheduledAt ?? defaultDate.getTime()" v-model:visible="dateOpen" title="选择预计入场时间" trigger-id="appointment-time" show-time
        @update:model-value="scheduledAt = $event"
      />
    </MobileWorkspace>
  </wd-config-provider>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

.appointment-facts {
  @include native-layout.grid-flow;
  padding: 12px;
  border-radius: var(--mobile-control-radius);
  background: var(--tms-surface-muted);
  /* #ifndef APP && VUE3-VAPOR */
  grid-template-columns: auto minmax(0, 1fr);
  align-items: baseline;
  gap: 8px 12px;
  /* #endif */
}
/* #ifndef APP && VUE3-VAPOR */
.appointment-facts__row { display: contents; }
/* #endif */
.appointment-facts__value { min-width: 0; font-size: var(--mobile-type-name); line-height: 1.5; color: var(--mobile-workspace-ink); font-weight: 650; overflow-wrap: anywhere; }

/* #ifdef APP && VUE3-VAPOR */
.appointment-facts__row { display: flex; flex-direction: row; align-items: flex-start; margin-bottom: 8px; }
.appointment-facts__label { width: 56px; flex-shrink: 0; }
.appointment-facts__value { flex: 1; margin-left: 12px; }
/* #endif */
/* #ifdef APP-HARMONY && VUE3-VAPOR */
.appointment-content { --mobile-field-grouped-textarea-height: 110px; }
.appointment-waybill--last, .appointment-facts__row--last { margin-bottom: 0; }
/* #endif */
</style>
