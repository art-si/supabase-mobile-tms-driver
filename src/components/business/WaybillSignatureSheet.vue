<script setup lang="ts">
import { computed, inject, nextTick, reactive, ref, watch } from 'vue'
import { getWaybillExecutionContext, signWaybill, uploadWaybillProofFiles } from '@/api/waybill'
import type { Waybill } from '@/api/types'
import { getUserFacingErrorMessage } from '@/api/supabase'
import { showRequestError } from '@mobile-core/request-feedback'
import TmsRecordTimeNotice from '@/components/business/TmsRecordTimeNotice.vue'
import MobileCalendarDate from '@mobile-core/components/MobileCalendarDate.vue'
import MobileAction from '@mobile-core/components/MobileAction.vue'
import MobileSlideConfirm from '@mobile-core/components/MobileSlideConfirm.vue'
import MobileBottomSheet from '@mobile-core/components/MobileBottomSheet.vue'
import MobileConfirmDialog from '@mobile-core/components/MobileConfirmDialog.vue'
import { useSheetFieldKeyboard } from '@mobile-core/form-focus'
import MobileEvidence from '@mobile-core/components/MobileEvidence.vue'
import MobileField from '@mobile-core/components/MobileField.vue'
import MobilePickerTrigger from '@mobile-core/components/MobilePickerTrigger.vue'
import TmsPageSkeleton from '@mobile-core/components/TmsPageSkeleton.vue'
import { useAuthStore } from '@/stores/auth'
import { useProfileStore } from '@/stores/profile'
import { chooseImages } from '@mobile-core/files'
import { formatDateTime } from '@/utils/format'

defineOptions({ options: { styleIsolation: 'shared' } })

const props = defineProps<{
  modelValue: boolean
  waybill: Waybill | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  success: []
}>()

const auth = useAuthStore()
const profile = useProfileStore()
const state = reactive({ loading: false, uploading: '', submitting: false, error: '', submitError: '' })
const form = reactive({
  signedAt: Date.now(),
  signerName: '',
  receiptUrls: [] as string[],
  signatureUrls: [] as string[],
  remark: ''
})
const datePickerVisible = ref(false)
const signedAtLabel = computed(() => formatDateTime(new Date(form.signedAt).toISOString()))

const visible = computed(() => props.modelValue)
const useSlide = inject('mobile-glass-controls', false)
const { adjustPosition, keyboardHeight, bodyScrollTarget, fieldKeyboard } = useSheetFieldKeyboard(() => props.modelValue)
const discardVisible = ref(false)
const draft = () => JSON.stringify([signedAtLabel.value, form.signerName, form.receiptUrls, form.signatureUrls, form.remark])
let initialDraft = ''
let loadRevision = 0

function closeSheet() {
  discardVisible.value = false
  emit('update:modelValue', false)
}

async function requestClose() {
  if (!visible.value || state.submitting || state.uploading || discardVisible.value) return
  if (!initialDraft || draft() === initialDraft) return closeSheet()
  // Finish dispatching Back to the sheet before presenting another layer.
  await nextTick()
  if (visible.value && !state.submitting && !state.uploading) discardVisible.value = true
}
const submitMissing = computed(() => {
  const missing: string[] = []
  if (!form.signerName.trim()) missing.push('签收人')
  if (!form.receiptUrls.length) missing.push('签收回单')
  if (!form.signatureUrls.length) missing.push('签字照片')
  return missing
})
const canSubmit = computed(
  () =>
    submitMissing.value.length === 0 &&
    !state.loading &&
    !state.error &&
    !state.submitting &&
    !state.uploading
)

watch(visible, open => {
  if (open) return void load()
  loadRevision++
  discardVisible.value = false
  datePickerVisible.value = false
  state.loading = false
}, { immediate: true })

async function load() {
  const revision = ++loadRevision
  initialDraft = ''
  state.error = ''
  state.submitError = ''
  const waybill = props.waybill
  if (!waybill) {
    state.error = '运单信息不可用，请关闭后重试'
    return
  }
  state.loading = true
  try {
    const context = await auth.withFreshAccess((token) =>
      getWaybillExecutionContext(token, waybill.id)
    )
    if (revision !== loadRevision) return
    const record = context.record
    form.signedAt = record?.signedAt ? new Date(record.signedAt).getTime() : Date.now()
    form.signerName = record?.signerName || waybill.receiverName || ''
    form.receiptUrls = [...(record?.receiptUrls || [])]
    form.signatureUrls = [...(record?.signatureUrls || [])]
    form.remark = record?.signatureRemark || ''
    initialDraft = draft()
  } catch (error) {
    if (revision !== loadRevision) return
    state.error = getUserFacingErrorMessage(error, '签收信息加载失败，请重试')
  } finally {
    if (revision === loadRevision) state.loading = false
  }
}

async function upload(kind: 'receipt' | 'signature') {
  if (!visible.value || !props.waybill || state.loading || state.uploading || state.submitting) return
  state.uploading = kind
  try {
    const currentCount = kind === 'receipt' ? form.receiptUrls.length : form.signatureUrls.length
    const paths = await chooseImages((kind === 'receipt' ? 5 : 3) - currentCount)
    if (!paths.length) return
    const operator = profile.driver?.driverName || profile.user?.nickName || profile.user?.userName
    const files = await uploadWaybillProofFiles(
      auth.token,
      props.waybill,
      kind === 'receipt' ? 'receipt' : 'signature_confirmation',
      paths,
      operator
    )
    const urls = files.map((item) => item.url)
    if (kind === 'receipt') form.receiptUrls = [...form.receiptUrls, ...urls].slice(0, 5)
    else form.signatureUrls = [...form.signatureUrls, ...urls].slice(0, 3)
  } catch (error) {
    showRequestError(error, '上传失败')
  } finally {
    state.uploading = ''
  }
}

function remove(kind: 'receipt' | 'signature', index: number) {
  if (!visible.value || state.uploading || state.submitting) return
  const target = kind === 'receipt' ? form.receiptUrls : form.signatureUrls
  target.splice(index, 1)
}


async function submit() {
  if (!visible.value || !props.waybill || !canSubmit.value) return

  state.submitError = ''
  state.submitting = true
  try {
    await signWaybill(
      auth.token,
      props.waybill.id,
      new Date(form.signedAt).toISOString(),
      form.signerName.trim(),
      [...form.receiptUrls],
      [...form.signatureUrls],
      form.remark.trim() || null
    )
    emit('success')
    closeSheet()
  } catch (error) {
    state.submitError = getUserFacingErrorMessage(error, '签收失败，已保留回单和签字照片，请重试。')
  } finally {
    state.submitting = false
  }
}

</script>


<template>
  <MobileBottomSheet
    :model-value="visible"
    @update:model-value="requestClose"
    :keyboard-height="keyboardHeight"
    :body-scroll-target="bodyScrollTarget"
    title="签收确认"
    close-label="关闭签收确认"
    :busy="state.submitting || Boolean(state.uploading)"
    tall
  >
    <view class="signature-sheet__content">
      <TmsPageSkeleton
        v-if="state.loading || state.error" compact label="正在同步签收信息…"
        :error="state.error" @retry="load"
      />
      <template v-else>
        <view class="signature-sheet__fields mobile-card-surface">
          <MobileField field="signature-time" label="签收时间" required>
            <MobilePickerTrigger
              id="signature-time" label="选择签收时间" :value="signedAtLabel"
              :description="`已选时间：${signedAtLabel}`"
              :expanded="datePickerVisible" :disabled="state.submitting" @click="datePickerVisible = true"
            />
          </MobileField>
          <TmsRecordTimeNotice subject="签收时间" />
          <MobileField
            v-model="form.signerName" field="signature-signer" label="签收人"
            :adjust-position="adjustPosition" @keyboard="fieldKeyboard($event, 'signature-signer')"
            :maxlength="50" required :disabled="state.submitting" placeholder="填写实际签收人…"
          />
        </view>

        <view v-for="kind in ['receipt', 'signature'] as const" :key="kind" class="signature-sheet__fields mobile-card-surface">
          <view class="signature-sheet__section">
            <text class="signature-sheet__label" role="heading" aria-level="3">
              {{ kind === 'receipt' ? '签收回单' : '签字确认照片' }}
              <text class="required-mark" aria-hidden="true">*</text>
            </text>
            <text class="signature-sheet__copy">
              {{ kind === 'receipt' ? form.receiptUrls.length + '/5' : form.signatureUrls.length + '/3' }} 张
            </text>
          </view>
          <text class="signature-sheet__copy signature-sheet__hint">
            {{ kind === 'receipt' ? '请拍清单号和签收信息。' : '请拍收货人签字后的确认凭证。' }}
          </text>
          <MobileEvidence
            :images="kind === 'receipt' ? form.receiptUrls : form.signatureUrls"
            :label="kind === 'receipt' ? '签收回单' : '签字照片'"
            :upload-label="kind === 'receipt' ? '上传回单' : '上传签字照片'"
            overlay-remove
            :limit="kind === 'receipt' ? 5 : 3"
            :disabled="state.submitting || Boolean(state.uploading)"
            :uploading="state.uploading === kind"
            @remove="remove(kind, $event)" @upload="upload(kind)"
          />
        </view>

        <view class="signature-sheet__fields mobile-card-surface">
          <MobileField
            v-model="form.remark" field="signature-remark" label="备注"
            :adjust-position="adjustPosition" @keyboard="fieldKeyboard($event, 'signature-remark')"
            multiline :maxlength="300" :disabled="state.submitting" placeholder="可填写货损、少货或现场说明…"
          />
        </view>
      </template>
    </view>

    <template #footer>
      <view class="signature-sheet__footer">
        <text v-if="state.submitError" class="mobile-dock__note mobile-dock__note--error" role="alert">{{ state.submitError }}</text>
        <text v-else-if="!state.loading && !state.error" class="signature-sheet__copy signature-sheet__footer-note" role="status">
          {{ submitMissing.length ? '还需 ' + submitMissing.join('、') : '签收后还需录入收车时间和里程。' }}
        </text>
        <view class="signature-sheet__controls">
          <MobileAction class="signature-sheet__action tms-secondary-action" :disabled="state.submitting || Boolean(state.uploading)" @click="requestClose">取消</MobileAction>
          <MobileSlideConfirm v-if="visible && useSlide" class="signature-sheet__slide" track-id="waybill-sign-slide" label="确认签收"
            :disabled="!canSubmit" :busy="state.submitting" @confirm="submit" />
          <MobileAction v-else
            class="signature-sheet__action signature-sheet__submit tms-primary-action" :disabled="!canSubmit" :aria-busy="state.submitting"
            @click="submit"
          >
            <view class="mobile-inline-pair">
              <wd-loading v-if="state.submitting" type="circular" color="#fff" size="28rpx" aria-hidden="true" />
              <text class="mobile-inline-pair__label">{{ state.submitting ? '正在签收…' : '确认签收' }}</text>
            </view>
          </MobileAction>
        </view>
      </view>
    </template>
    <template #overlay>
      <MobileConfirmDialog
        v-model="discardVisible" title="放弃签收修改？"
        message="本次填写的签收信息、回单和签字照片不会保存。"
        cancel-text="继续编辑" confirm-text="放弃修改" @confirm="closeSheet"
      />
      <MobileCalendarDate
        v-model="form.signedAt" v-model:visible="datePickerVisible" title="选择签收时间" trigger-id="signature-time" show-time
      />
    </template>
  </MobileBottomSheet>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

.signature-sheet__section { display: flex; align-items: center; justify-content: space-between; @include native-layout.gap(8px); }
.signature-sheet__content {
  @include native-layout.grid-flow;
  @include native-layout.gap(12px);
  @include native-layout.sheet-content-insets(12px, 16px);
}
.signature-sheet__fields {
  @include native-layout.grid-flow;
  min-width: 0;
  @include native-layout.gap(10px);
  padding: 14px;
  border: 1px solid var(--tms-line-subtle);
  border-radius: 16px;
  background: var(--tms-surface);
}
.signature-sheet__label { color: var(--tms-text-strong); font-size: var(--mobile-type-name); font-weight: 690; }
.signature-sheet__copy { color: var(--tms-text-secondary); font-size: var(--mobile-type-label); line-height: 1.4; overflow-wrap: anywhere; }
.signature-sheet__footer { @include native-layout.grid-flow; }
.signature-sheet__controls { @include native-layout.grid-flow(row); }
/* #ifndef APP && VUE3-VAPOR */
.signature-sheet__footer, .signature-sheet__controls { gap: 8px; }
.signature-sheet__controls { grid-template-columns: repeat(2,minmax(0,1fr)); }
/* #ifdef H5 */
.signature-sheet__controls { grid-template-columns: minmax(64px, 1fr) minmax(0, 3fr); }
/* #endif */
/* #endif */
/* #ifdef APP && VUE3-VAPOR */
.signature-sheet__footer-note { margin-bottom: 8px; }
.signature-sheet__submit { margin-left: 8px; }
.signature-sheet__slide { flex: 3; margin-left: 8px; }
/* #endif */
.signature-sheet__action { display: flex; align-items: center; justify-content: center; @include native-layout.gap(6px); white-space: nowrap; }

/* #ifdef APP && VUE3-VAPOR */
.signature-sheet__action { flex: 1; }
/* #endif */

/* #ifdef APP && VUE3-VAPOR */
.signature-sheet__fields { margin-bottom: 12px; }
.signature-sheet__section { flex-direction: row; margin-bottom: 10px; }
.signature-sheet__hint { margin-bottom: 10px; }
.signature-sheet__action { flex-direction: row; }
/* #endif */
</style>
