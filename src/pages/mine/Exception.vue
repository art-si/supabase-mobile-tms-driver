<script setup lang="ts">
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import { computed, reactive, ref, watch } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { usePullDownRefresh } from '@mobile-core/pull-down-refresh'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import { useFormLeave } from '@mobile-core/form-leave'
import MobileEmptyState from '@mobile-core/components/MobileEmptyState.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobilePickerTrigger from '@mobile-core/components/MobilePickerTrigger.vue'
import MobileLoadingStatus from '@mobile-core/components/MobileLoadingStatus.vue'
import MobileLoadError from '@mobile-core/components/MobileLoadError.vue'
import MobileSelect from '@mobile-core/components/MobileSelect.vue'
import DriverServicePicker from '@/components/business/layout/DriverServicePicker/index.vue'
import MobileListFooter from '@mobile-core/components/MobileListFooter.vue'
import { exceptionRecords, serviceChoices } from '@/api/operations/driver-service-list'
import { useDriverServiceList } from '@/composables/useDriverServiceList'
import type { EligibleAppointmentWaybill } from '@/api/operations/appointment'
// #ifndef H5
import { onReachBottom } from '@dcloudio/uni-app'
// #endif
import MobileStatusTag from '@mobile-core/components/MobileStatusTag.vue'
import MobileTopBar from '@mobile-core/components/MobileTopBar.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobilePageSkeleton from '@mobile-core/components/MobilePageSkeleton.vue'
import { revealControl } from '@mobile-core/form-focus'
import { reportOptions, driverExceptionError, submitDriverException } from '@/api/operations/driver-exception'
import MobileCalendarDate from '@mobile-core/components/MobileCalendarDate.vue'
import { usePageTheme } from '@/composables/usePageTheme'
import { useAuthStore } from '@/stores/auth'
import { ApiRequestError } from '@/api/supabase'
import { formatDateTime, formatMoney } from '@/utils/format'

const { theme, themeName, screenClass } = usePageTheme()
const auth = useAuthStore()
const options = ref<Awaited<ReturnType<typeof reportOptions>>>({ types: [], stages: [] })
const types = computed(() => options.value.types)
const stages = computed(() => options.value.stages)
const statuses = {
  pending: { label: '待处理', tone: 'orange' },
  in_progress: { label: '处理中', tone: 'blue' },
  resolved: { label: '已处理', tone: 'green' },
  closed: { label: '已关闭', tone: 'gray' }
} as const

const form = reactive({ waybill: '', type: '', stage: '', time: Date.now(), description: '', freight: '' })
type FormField = keyof typeof form
const errors = ref<Partial<Record<FormField, string>>>({})
const choices = ref<{ id: string; name: string }[]>([])
const selectedWaybill = computed(() => choices.value.find(row => row.id === form.waybill)?.name)
function chooseWaybill(row: EligibleAppointmentWaybill) {
  if (!choices.value.some(item => item.id === row.id)) choices.value.push({ id: row.id, name: row.waybillNo })
  form.waybill = row.id
  clearError('waybill')
}
const loading = ref(false)
const hasResult = ref(false)
const loadError = ref('')
const submitError = ref('')
const disabledOption = '异常类型或发生环节已停用，请重新选择。'
const formOpen = ref(false)
const dateOpen = ref(false)
const submitting = ref(false)
let initialWaybill = ''
let initialTime = form.time
function hasDraft() {
  return !!(form.type || form.stage || form.description.trim() || form.freight.trim()
    || form.waybill !== initialWaybill || form.time !== initialTime)
}
const { leaveOpen, confirmBack, settleLeave } = useFormLeave(hasDraft, () => submitting.value)
const receipt = ref('')
const linkedWaybill = ref('')
const { items: reports, next, loadingMore, error: reportError, moreError, load: loadReports, requestMore, clear: clearReports } =
  useDriverServiceList(exceptionRecords, () => true, true)
function clearAccess() {
  clearReports()
  choices.value = []
  hasResult.value = false
  formOpen.value = false
  form.waybill = receipt.value = ''
}
watch(() => auth.sessionRevision, clearAccess, { flush: 'sync' })
// #ifndef H5
onReachBottom(() => { if (!formOpen.value && !receipt.value && !loading.value) void requestMore(true) })
// #endif
const linkUnavailable = ref(false)
let lastPayload = ''
let requestKey = ''

const occurredAt = computed(() => Number.isFinite(form.time) ? formatDateTime(new Date(form.time).toISOString()) : '')

onLoad((options) => {
  if (typeof options?.id === 'string') linkedWaybill.value = options.id
  void load()
})
usePullDownRefresh(load, () => !formOpen.value && !receipt.value && !loading.value && !submitting.value)

async function load() {
  if (loading.value) return
  const owner = auth.sessionRevision
  loading.value = true
  loadError.value = ''
  try {
    if (!(await auth.ensureValidSession())) return
    const [result, current, linked] = await Promise.all([
      auth.withFreshAccess(token => serviceChoices(token, 'exception', '', null, undefined, 2)),
      auth.withFreshAccess(reportOptions),
      linkedWaybill.value ? auth.withFreshAccess(token => serviceChoices(token, 'exception', '', null, linkedWaybill.value, 1)) : undefined,
    ])
    if (owner !== auth.sessionRevision) return
    await loadReports(false, true)
    if (owner !== auth.sessionRevision) return
    options.value = current
    choices.value = result.records.map(row => ({ id: row.id, name: row.waybillNo }))
    hasResult.value = true
    if (linkedWaybill.value) {
      const row = linked?.records[0]
      linkUnavailable.value = !row
      if (row) {
        chooseWaybill(row)
        initialWaybill = form.waybill
        formOpen.value = true
      }
      linkedWaybill.value = ''
    }
  } catch (error) {
    if (owner !== auth.sessionRevision) return
    if (error instanceof ApiRequestError && (error.status === 401 || error.status === 403)) clearAccess()
    loadError.value = driverExceptionError(error, '无法读取异常报备，请重试。')
  } finally { loading.value = false }
}

function start() {
  linkUnavailable.value = false
  receipt.value = ''
  formOpen.value = true
  if (!hasDraft()) {
    initialTime = Date.now()
    form.time = initialTime
  }
}

function clearError(field: FormField) {
  if (errors.value[field]) delete errors.value[field]
  if (submitError.value === disabledOption && types.value.some(item => item.id === form.type)
    && stages.value.some(item => item.id === form.stage)) submitError.value = ''
}

async function submit() {
  if (submitting.value) return
  const next: Partial<Record<FormField, string>> = {}
  const exceptionType = types.value.find(item => item.id === form.type)?.id
  const stage = stages.value.find(item => item.id === form.stage)?.id
  const description = form.description.trim()
  const amount = form.freight.trim()
  const extraFreight = amount ? Number(amount) : null
  if (!choices.value.some(item => item.id === form.waybill)) next.waybill = '请选择关联运单。'
  if (!exceptionType) next.type = '请选择异常类型。'
  if (!stage) next.stage = '请选择发生环节。'
  if (!Number.isFinite(form.time) || form.time > Date.now()) next.time = '发生时间不能晚于现在。'
  if (description.length < 2) next.description = '请简要说明发生了什么。'
  if (extraFreight !== null && (!/^\d{1,8}(\.\d{1,2})?$/.test(amount) || extraFreight <= 0)) next.freight = '请输入大于 0、最多两位小数的金额。'
  errors.value = next
  const first = Object.keys(next)[0]
  if (first) {
    let target = `driver-exception-${first}`
    // #ifdef APP && VUE3-VAPOR
    // Native scrolling aligns the element at the top. Include its label.
    target += '-group'
    // #endif
    await revealControl(target)
    return
  }
  if (!exceptionType || !stage) return

  submitting.value = true
  submitError.value = ''
  const payload = { waybillId: form.waybill, exceptionType, stage, description, occurredAt: new Date(form.time).toISOString(), extraFreight }
  const signature = JSON.stringify(payload)
  if (signature !== lastPayload) {
    lastPayload = signature
    requestKey = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  }
  try {
    options.value = await auth.withFreshAccess(reportOptions)
    if (!types.value.some(item => item.id === exceptionType) || !stages.value.some(item => item.id === stage)) {
      submitError.value = disabledOption
      void revealControl('driver-exception-submit-error', { focus: false })
      return
    }
    await auth.withFreshAccess(token => submitDriverException(token, { ...payload, requestKey }), false)
    receipt.value = choices.value.find(item => item.id === payload.waybillId)?.name || '关联运单'
    formOpen.value = false
    Object.assign(form, { type: '', stage: '', description: '', freight: '' })
    initialWaybill = form.waybill
    initialTime = form.time
    lastPayload = ''
    void revealControl('driver-exception-receipt')
  } catch (error) {
    submitError.value = driverExceptionError(error, '异常报备提交失败。填写的内容仍在，可以重试。')
    void revealControl('driver-exception-submit-error', { focus: false })
  } finally { submitting.value = false }
}

async function showRecords() {
  formOpen.value = false
  receipt.value = ''
  await load()
}
</script>

<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page', screenClass, formOpen ? 'mobile-operation-form mobile-workspace--sticky-dock' : '']">
      <MobileTopBar capsule="always" title="异常报备" :subtitle="formOpen ? '填写后提交给调度处理' : undefined" guard-system-back :confirm-back="confirmBack" show-back back-fallback="/pages/mine/index" />
      <view class="driver-content" :class="{ 'driver-content--docked': formOpen, 'driver-operation-form': formOpen }" role="main">
        <MobileLoadError v-if="hasResult && loadError" inline title="报备记录刷新失败" message="当前显示上次查询结果。" @retry="load" />
        <MobilePageSkeleton v-if="!hasResult" compact label="正在加载异常报备…" :error="loadError" @retry="load" />
        <view v-else-if="receipt" id="driver-exception-receipt" class="driver-card">
          <MobileEmptyState icon="check" title="已提交异常报备" :description="`${receipt} · 待调度处理`">
            <MobileAction variant="link" @click="showRecords">查看报备记录</MobileAction>
          </MobileEmptyState>
        </view>
        <template v-else-if="formOpen">
          <view class="driver-card driver-stack">
            <MobileSectionHeading class="section-title driver-operation-heading" icon="waybill" title="运单与发生环节" />
            <template v-for="item in [{ field: 'waybill', label: '关联运单', options: choices }, { field: 'type', label: '异常类型', options: types }, { field: 'stage', label: '发生环节', options: stages }] as const" :key="item.field">
              <MobileField :id="`driver-exception-${item.field}-group`" :field="`driver-exception-${item.field}`" :label="item.label" :error="errors[item.field]" required>
                <DriverServicePicker v-if="item.field === 'waybill'" kind="exception" field="driver-exception-waybill"
                  label="关联运单" :value="selectedWaybill" :selected="form.waybill"
                  :disabled="submitting" :invalid="!!errors.waybill" @select="chooseWaybill" />
                <MobileSelect v-else
                  class="exception-select" :clearable="false"
                  anchored
                  v-model="form[item.field]" :field="`driver-exception-${item.field}`" :label="item.label"
                  :placeholder="`请选择${item.label}…`" :options="item.options" :disabled="submitting"
                  empty-label="暂无可用选项，请联系管理员核对字典。"
                  @select="clearError(item.field)"
                />
              </MobileField>
            </template>
            <MobileField id="driver-exception-time-group" class="exception-time-field" field="driver-exception-time" label="发生时间" :error="errors.time" required>
              <MobilePickerTrigger
                id="driver-exception-time" label="发生时间" placeholder="选择日期和时间…"
                :value="occurredAt" :expanded="dateOpen" :disabled="submitting"
                :description="occurredAt ? `当前时间：${occurredAt}` : undefined"
                @click="dateOpen = true"
              />
            </MobileField>
          </view>
          <view class="driver-card driver-stack">
            <MobileSectionHeading class="section-title driver-operation-heading" icon="warning" title="现场情况" />
            <MobileField id="driver-exception-description-group" v-model="form.description" field="driver-exception-description" label="异常说明" placeholder="说明发生了什么、当前影响…" :maxlength="1800" :error="errors.description" :disabled="submitting" required multiline @update:model-value="clearError('description')" />
            <MobileField id="driver-exception-freight-group" v-model="form.freight" field="driver-exception-freight" label="预计额外运费（元，选填）" inputmode="decimal" placeholder="如无额外运费可留空" :error="errors.freight" :disabled="submitting" @update:model-value="clearError('freight')" />
            <text class="driver-copy">预计金额仅供调度和财务复核，不直接计费。</text>
          </view>
        </template>
        <template v-else>
          <text v-if="linkUnavailable" class="driver-copy" role="status">当前运单无法关联报备，请联系调度确认。</text>
          <view class="driver-heading exception-list-head">
            <MobileSectionHeading class="section-title exception-list-title" icon="notice" title="最近报备" />
            <MobileLoadingStatus
              v-if="loading"
              class="exception-refresh"
              :class="{ 'exception-refresh--with-action': choices.length > 0 }"
              indicator-only
              label="正在刷新…"
            />
            <MobileAction v-if="choices.length" class="tms-primary-action" :disabled="loading" @click="start">
              <text class="mobile-action__label">新增报备</text>
            </MobileAction>
          </view>
          <MobileLoadError v-if="reportError && !loadError" inline title="无法读取报备记录" :message="reportError" @retry="loadReports(false, true)" />
          <view v-if="reports.length" class="mobile-group">
            <view v-for="report in reports" :key="report.id" class="mobile-row mobile-row--static exception-row">
              <view class="mobile-row__body">
                <text class="mobile-row__label">{{ types.find(item => item.id === report.exceptionType)?.name || report.exceptionType }} · {{ report.waybillNo }}</text>
                <text class="mobile-row__detail">{{ stages.find(item => item.id === report.stage)?.name || report.stage }} · {{ formatDateTime(report.occurredAt) }}</text>
                <text v-if="report.extraFreight !== null" class="mobile-row__detail">预计运费 {{ formatMoney(report.extraFreight) }}</text>
              </view>
              <MobileStatusTag :label="statuses[report.status]?.label || '状态待确认'" :tone="statuses[report.status]?.tone || 'gray'" />
            </view>
            <MobileListFooter v-if="!reportError && (next || moreError)" auto-load :auto-load-key="next?.id || ''"
              :count="reports.length" :loading="loadingMore" :error="moreError" :can-load-more="!!next" @more="requestMore" />
          </view>
          <MobileEmptyState v-else-if="!reportError" class="driver-card exception-empty" icon="notice" :title="choices.length ? '暂无异常报备' : '暂无可关联运单'" :description="choices.length ? '运输异常时，请关联运单报备。' : '仅支持已关联运输订单、未取消的本人运单。如有异常，请联系调度。'" />
        </template>
      </view>
      <view v-if="formOpen" class="mobile-dock mobile-dock--sticky" aria-label="异常报备操作">
        <text v-if="submitError" id="driver-exception-submit-error" class="mobile-dock__note mobile-dock__note--error" role="alert">{{ submitError }}</text>
        <view class="exception-actions">
          <MobileAction class="exception-actions__button" variant="link" :disabled="submitting" @click="showRecords">返回列表</MobileAction>
          <MobileAction class="tms-primary-action exception-actions__button exception-actions__submit" :disabled="submitting" :aria-busy="submitting" @click="submit">
            <text class="mobile-action__label">{{ submitting ? '正在提交…' : '提交报备' }}</text>
          </MobileAction>
        </view>
      </view>
      <MobileConfirmDialog
        v-model="leaveOpen" title="离开异常报备？" message="尚未提交的报备内容会丢失。"
        confirm-text="离开" @confirm="settleLeave(true)" @cancel="settleLeave(false)"
      />
      <MobileCalendarDate
        v-if="formOpen" :model-value="Number.isFinite(form.time) ? form.time : Date.now()"
        v-model:visible="dateOpen" title="选择发生时间" trigger-id="driver-exception-time" show-time
        @update:model-value="form.time = $event; clearError('time')"
      />
    </MobileWorkspace>
  </wd-config-provider>
</template>

<style scoped lang="scss">
.exception-actions { display: flex; flex-wrap: wrap; }
/* #ifdef APP && VUE3-VAPOR */
/* #ifndef APP-HARMONY */
.exception-list-head { margin-bottom: 16px; }
.exception-empty { padding-top: 32px; padding-bottom: 32px; }
/* #endif */
/* #ifdef APP-HARMONY */
/* Match the 46px picker plus its two 1px edges, including the clear target. */
.exception-select { --mobile-touch-min: 48px; min-height: 48px; }
.exception-time-field { margin-bottom: 0; }
.exception-list-head { margin-bottom: 12px; }
.exception-list-title { margin-bottom: 0; }
.exception-empty { padding: 16px; }
/* #endif */
.exception-actions { flex-direction: row; }
.exception-actions__submit { margin-left: 8px; }
/* Vapor needs the heading's horizontal gap on the visible child. */
.exception-refresh--with-action { margin-right: var(--mobile-space-3, 12px); }
/* #endif */
/* #ifndef APP && VUE3-VAPOR */
.exception-actions { gap: 8px; }
/* #endif */
.exception-actions__button { flex: 1 1 112px; min-width: 0; }
.exception-list-head { flex-wrap: wrap; }
/* Keep the action anchored while returning from the form. The default
   heading reserves a second column even for this short, single-line title. */
.exception-list-title { flex: 1 1 112px; min-width: 0; flex-wrap: nowrap; }
.exception-refresh { --mobile-loading-size: 20px; flex-shrink: 0; }
.exception-row { align-items: flex-start; }
</style>
