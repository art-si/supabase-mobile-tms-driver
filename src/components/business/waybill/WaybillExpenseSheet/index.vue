<script setup lang="ts">
import { UserFacingError } from "@mobile-core/user-facing-error";
import { showMobileNotice } from "@mobile-core/mobile-notice";
import { validCoordinates } from "@mobile-core/coordinates";
import { localIsoCalendarDate } from "@mobile-core/iso-calendar-date";
import { computed, reactive, ref, watch } from "vue";
// #ifdef APP && VUE3-VAPOR
import { nextTick } from "vue";
// #endif
// #ifdef APP-HARMONY && VUE3-VAPOR
import { inject } from "vue";
import { useControlGlass } from "@mobile-core/display-settings";
import { systemInsetsKey, useSystemInsets } from "@mobile-core/system-insets";
// #endif
import {
  analyzeDriverExpenseByAi,
  getDriverExpenseOcrEnabled,
  getDriverExpenseObjectPath,
  removeDriverExpenseFiles,
  reviewDriverExpenseOcrArtifact,
  submitDriverExpense,
  uploadDriverExpenseFiles,
} from "@/api/operations/expense";
import { ApiRequestError, getUserFacingErrorMessage } from "@/api/supabase";
import { showRequestError } from "@mobile-core/request-feedback";
import type {
  DriverExpenseItem,
  DriverExpenseOcrAnalyzeResponse,
  DriverExpenseRecord,
  DriverExpenseWaybill,
} from "@/api/types";
import MobileAction from "@mobile-core/components/MobileAction.vue";
import MobileBottomSheet from "@mobile-core/components/MobileBottomSheet.vue";
import MobileConfirmDialog from "@mobile-core/components/MobileConfirmDialog.vue";
import MobileInlineLabel from "@mobile-core/components/MobileInlineLabel.vue";
import MobileCalendarDate from "@mobile-core/components/MobileCalendarDate.vue";
import MobileEvidence from "@mobile-core/components/MobileEvidence.vue";
import MobileField from "@mobile-core/components/MobileField.vue";
import { useSheetFieldKeyboard } from "@mobile-core/form-focus";
import MobileLocationFeedback from "@mobile-core/components/MobileLocationFeedback.vue";
import MobilePickerTrigger from "@mobile-core/components/MobilePickerTrigger.vue";
import MobileSelect from "@mobile-core/components/MobileSelect.vue";
import MobileIcon from '@mobile-core/components/MobileIcon.vue'
import { wgs84ToGcj02 } from "@mobile-core/coordinates";
import { LocationPermissionError } from "@mobile-core/location";
import { useAuthStore } from "@/stores/auth";
import { useDictionaryStore } from "@/stores/dictionary";
import { chooseImages } from "@mobile-core/files";
import { getExpenseLocation } from "@/utils/expense/expense-location";
// #ifdef APP-HARMONY || APP-ANDROID
import TmsDestinationSheet from "../../route/TmsDestinationSheet/index.vue";
// #endif
import { openCoordinateOnMap } from "@/utils/navigation/navigation";

defineOptions({ options: { styleIsolation: "shared" }, name: "WaybillExpenseSheet" });

interface ExpenseAttachmentDraft {
  id: string;
  src: string;
  remoteUrl?: string;
  localPath?: string;
  objectPath?: string;
  disposable?: boolean;
}

const props = defineProps<{
  modelValue: boolean;
  nativeHosted?: boolean;
  waybill: DriverExpenseWaybill | null;
  expenseItems: DriverExpenseItem[];
  record?: DriverExpenseRecord | null;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  success: [costId: string];
}>();

const auth = useAuthStore();
const dictionary = useDictionaryStore();
const state = reactive({
  choosing: false,
  locating: false,
  uploading: false,
  analyzing: false,
  loadingAiConfig: false,
  submitting: false,
});
const form = reactive({
  expenseItemId: "",
  amount: "",
  occurredAt: Date.now(),
  providerName: "",
  paymentChannel: "",
  invoiceNo: "",
  expenseLocation: "",
  longitude: null as number | null,
  latitude: null as number | null,
  coordinateSystem: null as DriverExpenseRecord["expenseCoordinateSystem"],
  remark: "",
});
const attachments = ref<ExpenseAttachmentDraft[]>([]);
const attachmentImages = computed(() => attachments.value.map((item) => item.src));
const datePickerVisible = ref(false);
const initialRemoteUrls = ref<string[]>([]);
const idempotencyKey = ref("");
const submitError = ref("");
const ocrEnabled = ref(true);
const ocrResult = ref<DriverExpenseOcrAnalyzeResponse>();
const appliedOcrResult = ref<DriverExpenseOcrAnalyzeResponse>();
const locationError = ref("");
const locationPermissionDenied = ref(false);
const resolvedAddress = ref("");
const locationResolutionFailed = ref(false);
const locationAccuracy = ref<number>();

const discardVisible = ref(false);
const { adjustPosition, keyboardHeight, bodyScrollTarget, fieldKeyboard } =
  useSheetFieldKeyboard(() => props.modelValue);

// #ifdef APP-HARMONY && VUE3-VAPOR
const insets = inject(systemInsetsKey, useSystemInsets, true);
const glass = useControlGlass();
// #endif
const expenseLayout = computed(() => {
  // #ifdef APP-HARMONY && VUE3-VAPOR
  if (glass.value) {
    const tokens = insets.value;
    const width = Number.parseFloat(tokens["--mobile-window-width"]) || 0;
    const gutter = width > 0 && width < 340 ? 20 : 24;
    const left = Math.max(gutter, Number.parseFloat(tokens["--mobile-safe-left"]) || 0);
    const right = Math.max(gutter, Number.parseFloat(tokens["--mobile-safe-right"]) || 0);
    const input = Math.max(16, Number.parseFloat(tokens["--mobile-type-input"]) || 16);
    // Let the rendered card decide when to wrap. As in MobileControlRow,
    // symmetric half-gutters keep both edges flush even on a single-column row.
    const minimum = Math.max(136, input * 8);
    const inset = { paddingLeft: "6px", paddingRight: "6px" };
    const label = Math.max(14, Number.parseFloat(tokens["--mobile-type-label"]) || 14);
    const action = Math.max(15, Number.parseFloat(tokens["--mobile-type-action"]) || 15);
    return {
      sections: {
        paddingLeft: left + "px", paddingRight: right + "px", paddingTop: "16px",
        "--mobile-field-label-size": label + "px",
        "--mobile-field-label-line-height": Math.max(20, label * 1.4) + "px",
        "--mobile-field-label-weight": "500",
        "--mobile-auth-field-inner-gap": "8px",
        "--mobile-field-inset": "19px",
        "--mobile-picker-inner-height": "46px",
        "--mobile-picker-value-size": action + "px",
      },
      row: { marginLeft: "-6px", marginRight: "-6px" },
      cell: { ...inset, flexBasis: minimum + 12 + "px", marginBottom: "12px", marginRight: "0px" },
      invoice: inset,
      remarkHeight: Math.round((input * 5.6 + 20) * 100) / 100,
      footer: {
        "--mobile-dock-action-basis": "48px",
        "--mobile-workspace-action-height": "48px",
        "--tms-control-height": "48px",
      },
      submitLabel: { fontSize: action + "px" },
    };
  }
  // #endif
  return undefined;
});

let initialForm = { ...form };

function closeSheet() {
  discardVisible.value = false;
  emit("update:modelValue", false);
}

async function requestClose() {
  if (busy.value || !props.modelValue || discardVisible.value) return;
  const changed = (Object.keys(form) as (keyof typeof form)[]).some((key) =>
    key === "occurredAt"
      ? formatLocalDate(form.occurredAt) !== formatLocalDate(initialForm.occurredAt)
      : form[key] !== initialForm[key],
  );
  if (changed || attachments.value.length !== initialRemoteUrls.value.length ||
    attachments.value.some((file, index) => file.remoteUrl !== initialRemoteUrls.value[index])) {
    // #ifdef APP && VUE3-VAPOR
    // Wait for the nested dialog's handler to finish the same Back event.
    await nextTick();
    if (!props.modelValue || busy.value) return;
    // #endif
    discardVisible.value = true;
    return;
  }
  closeSheet();
}
const isEditing = computed(() => Boolean(props.record));
const locationPoint = computed(() => {
  const { longitude, latitude } = form;
  if (longitude == null || latitude == null || !validCoordinates(longitude, latitude)) return null;
  return { longitude, latitude };
});
const destinationVisible = ref(false);
const mapPoint = computed(() => {
  const point = locationPoint.value;
  if (!point) return null;
  if (form.coordinateSystem === "gcj02") return point;
  if (form.coordinateSystem === "wgs84") {
    const [longitude, latitude] = wgs84ToGcj02(point.longitude, point.latitude);
    return { longitude, latitude };
  }
  return null;
});
const locationCoordinates = computed(() => locationPoint.value
  ? `经度 ${locationPoint.value.longitude.toFixed(6)}，纬度 ${locationPoint.value.latitude.toFixed(6)}`
  : "");
const expenseItemOptions = computed(() => props.expenseItems.map((item) => ({
  id: item.id,
  name: item.parentName ? `${item.parentName} · ${item.itemName}` : item.itemName,
})));
const paymentMethods = computed(() =>
  Object.values(
    dictionary.entriesByTypeCode.tmsCashPaymentMethod || {},
  ).sort((left, right) => (left.sort || 0) - (right.sort || 0)),
);
const paymentMethodOptions = computed(() => {
  const options = paymentMethods.value.map((item) => ({ id: item.value, name: item.label }));
  if (form.paymentChannel && !options.some((option) => option.id === form.paymentChannel)) {
    options.push({ id: form.paymentChannel, name: form.paymentChannel });
  }
  return options;
});
const ocrConfidencePercent = computed(() =>
  Math.round((ocrResult.value?.confidence || 0) * 100),
);
const ocrActionLabel = computed(() => {
  if (state.loadingAiConfig) return "检测中";
  if (state.uploading) return "上传中";
  if (state.analyzing) return "识别中";
  return ocrResult.value ? "重新识别" : "开始识别";
});
const amountInvalid = computed(() => !Number.isFinite(Number(form.amount)) || Number(form.amount) <= 0);
const missingFields = computed(() => {
  const missing: string[] = [];
  if (!form.expenseItemId) missing.push("费用项目");
  if (amountInvalid.value) missing.push("金额");
  if (!attachments.value.length) missing.push("费用凭证");
  return missing;
});
const busy = computed(
  () =>
    state.choosing ||
    state.locating ||
    state.uploading ||
    state.analyzing ||
    state.submitting,
);
const canSubmit = computed(
  () => missingFields.value.length === 0 && !busy.value,
);

watch(
  () => props.modelValue,
  (value, previous) => {
    if (value) {
      resetForm();
      void prepareSheet();
    } else if (previous) {
      discardVisible.value = false;
      destinationVisible.value = false;
      datePickerVisible.value = false;
      void cleanupDraftUploads();
    }
  },
);

function createIdempotencyKey() {
  return `driver-expense-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function resetForm() {
  const record = props.record;
  form.expenseItemId = record?.expenseItemId || "";
  form.amount = record ? String(record.amount) : "";
  form.occurredAt = record?.occurredOn
    ? new Date(`${record.occurredOn}T00:00:00`).getTime()
    : Date.now();
  form.providerName = record?.providerName || record?.payeeName || "";
  form.paymentChannel = record?.paymentChannel || "";
  form.invoiceNo = record?.invoiceNo || "";
  form.expenseLocation = record?.expenseLocation || "";
  form.longitude = record?.expenseLongitude ?? null;
  form.latitude = record?.expenseLatitude ?? null;
  form.coordinateSystem = record?.expenseCoordinateSystem ?? null;
  form.remark = record?.remark || "";
  initialForm = { ...form };
  initialRemoteUrls.value = [...(record?.attachments || [])];
  attachments.value = initialRemoteUrls.value.map((url, index) => ({
    id: `remote-${index}-${url}`,
    src: url,
    remoteUrl: url,
  }));
  idempotencyKey.value = createIdempotencyKey();
  submitError.value = "";
  ocrResult.value = undefined;
  appliedOcrResult.value = undefined;
  locationError.value = "";
  locationPermissionDenied.value = false;
  resolvedAddress.value = "";
  locationResolutionFailed.value = false;
  locationAccuracy.value = undefined;
}

async function prepareSheet() {
  state.loadingAiConfig = true;
  try {
    await dictionary.load(auth.withFreshAccess);
    initialForm.paymentChannel = normalizePaymentMethod(initialForm.paymentChannel) || initialForm.paymentChannel;
    form.paymentChannel = normalizePaymentMethod(form.paymentChannel) || form.paymentChannel;
    ocrEnabled.value = await auth.withFreshAccess(getDriverExpenseOcrEnabled);
  } catch (error) {
    console.warn("failed to prepare expense dictionaries or AI config", error);
    ocrEnabled.value = true;
  } finally {
    state.loadingAiConfig = false;
  }
}

function normalizePaymentMethod(value?: string | null) {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return "";
  const exact = paymentMethods.value.find(
    (item) =>
      item.value.toLowerCase() === normalized ||
      item.label.trim().toLowerCase() === normalized,
  );
  if (exact) return exact.value;
  const fuzzy = paymentMethods.value.find((item) => {
    const label = item.label.trim().toLowerCase();
    return label.includes(normalized) || normalized.includes(label);
  });
  return fuzzy?.value || "";
}

async function addAttachments() {
  if (busy.value || attachments.value.length >= 5) return;
  state.choosing = true;
  try {
    const paths = await chooseImages(5 - attachments.value.length);
    const next = paths.map((path, index) => ({
      id: `local-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      src: path,
      localPath: path,
    }));
    attachments.value = [...attachments.value, ...next].slice(0, 5);
    ocrResult.value = undefined;
    appliedOcrResult.value = undefined;
  } catch (error) {
    showRequestError(error, "选择费用凭证失败");
  } finally {
    state.choosing = false;
  }
}

async function removeAttachment(index: number) {
  if (busy.value) return;
  const [removed] = attachments.value.splice(index, 1);
  ocrResult.value = undefined;
  appliedOcrResult.value = undefined;
  if (removed?.disposable && removed.objectPath) {
    try {
      await removeDriverExpenseFiles(auth.token, [removed.objectPath]);
    } catch (error) {
      console.warn("failed to remove draft expense attachment", error);
    }
  }
}


async function uploadPendingAttachments() {
  if (!props.waybill || !auth.user?.id) {
    throw new UserFacingError("登录信息不完整，请重新登录后重试");
  }
  const pending = attachments.value.filter(
    (item): item is ExpenseAttachmentDraft & { localPath: string } =>
      Boolean(item.localPath),
  );
  if (!pending.length) return;

  state.uploading = true;
  try {
    const uploaded = await uploadDriverExpenseFiles(
      auth.token,
      auth.user.id,
      props.waybill.id,
      pending.map((item) => item.localPath),
    );
    pending.forEach((item, index) => {
      const remote = uploaded[index];
      if (!remote) return;
      const draft = attachments.value.find((candidate) => candidate.id === item.id);
      if (!draft) return;
      draft.remoteUrl = remote.url;
      draft.objectPath = remote.objectPath;
      draft.disposable = true;
      draft.localPath = undefined;
    });
  } finally {
    state.uploading = false;
  }
}

async function analyzeAttachments() {
  if (busy.value || !ocrEnabled.value) return;
  if (!attachments.value.length) {
    showMobileNotice({ title: "请先拍照上传费用票据", icon: "none" });
    return;
  }

  state.analyzing = true;
  try {
    await uploadPendingAttachments();
    const imageUrls = attachments.value
      .map((item) => item.remoteUrl)
      .filter((url): url is string => Boolean(url));
    if (!imageUrls.length) throw new UserFacingError("票据尚未上传完成，请重试");
    ocrResult.value = await analyzeDriverExpenseByAi(auth.token, imageUrls);
    appliedOcrResult.value = undefined;
    showMobileNotice({ title: "票据识别完成，请核对结果", icon: "success" });
  } catch (error) {
    showRequestError(error, "票据识别失败，请稍后重试或手工填写");
  } finally {
    state.analyzing = false;
  }
}

function applyOcrResult() {
  const result = ocrResult.value;
  if (!result) return;
  const value = result.expense;
  if (value.amount !== null && value.amount > 0) form.amount = String(value.amount);
  if (value.occurredOn && /^\d{4}-\d{2}-\d{2}$/.test(value.occurredOn)) {
    const timestamp = new Date(`${value.occurredOn}T00:00:00`).getTime();
    if (Number.isFinite(timestamp)) form.occurredAt = timestamp;
  }
  form.providerName = value.providerName || value.payeeName || form.providerName;
  form.invoiceNo = value.invoiceNo || form.invoiceNo;
  if (value.expenseLocation && form.longitude === null && form.latitude === null) {
    form.expenseLocation = value.expenseLocation;
  }
  form.remark = value.remark || form.remark;

  const paymentMethod = normalizePaymentMethod(value.paymentChannel);
  if (paymentMethod) form.paymentChannel = paymentMethod;
  appliedOcrResult.value = result;
  showMobileNotice({
    title: paymentMethod || !value.paymentChannel
      ? "识别结果已填入，请核对"
      : "已填入票据信息，请手动选择支付方式",
    icon: "none",
    duration: 3000,
  });
}

async function locateExpense() {
  if (busy.value) return;
  locationError.value = "";
  locationPermissionDenied.value = false;
  state.locating = true;
  try {
    const location = await getExpenseLocation();
    form.longitude = location.longitude;
    form.latitude = location.latitude;
    form.coordinateSystem = "gcj02";
    resolvedAddress.value = location.locationText || "";
    locationResolutionFailed.value = !resolvedAddress.value;
    locationAccuracy.value = typeof location.accuracyM === "number" && Number.isFinite(location.accuracyM) && location.accuracyM >= 0
      ? Math.max(1, Math.ceil(location.accuracyM)) : undefined;
    if (resolvedAddress.value) {
      form.expenseLocation = resolvedAddress.value;
    }
  } catch (error) {
    locationPermissionDenied.value = error instanceof LocationPermissionError;
    const message = getUserFacingErrorMessage(error, "定位失败，请稍后重试").replace(/[。！!]+$/, "");
    locationError.value = `${message}。${locationPoint.value ? "原定位仍保留。" : "也可手动填写地点。"}`;
  } finally {
    state.locating = false;
  }
}

function updateExpenseLocation(value: string) {
  form.expenseLocation = value;
  locationError.value = "";
  locationPermissionDenied.value = false;
}

function clearExpenseLocation() {
  form.longitude = null;
  form.latitude = null;
  form.coordinateSystem = null;
  resolvedAddress.value = "";
  locationResolutionFailed.value = false;
  locationAccuracy.value = undefined;
  locationError.value = "";
  locationPermissionDenied.value = false;
}

function viewExpenseLocation() {
  if (!mapPoint.value) return;
  // #ifdef APP-HARMONY || APP-ANDROID
  destinationVisible.value = true;
  // #endif
  // #ifndef APP-HARMONY || APP-ANDROID
  openCoordinateOnMap(mapPoint.value, form.expenseLocation.trim());
  // #endif
}

function formatLocalDate(timestamp: number) {
  const date = new Date(timestamp);
  return localIsoCalendarDate(date.getTime());
}

function buildOcrFinalPayload() {
  return {
    expenseItemId: form.expenseItemId,
    amount: Number(form.amount),
    occurredOn: formatLocalDate(form.occurredAt),
    providerName: form.providerName.trim() || null,
    payeeName: form.providerName.trim() || null,
    paymentChannel: form.paymentChannel || null,
    invoiceNo: form.invoiceNo.trim() || null,
    expenseLocation: form.expenseLocation.trim() || null,
    expenseLongitude: form.longitude,
    expenseLatitude: form.latitude,
    expenseCoordinateSystem:
      form.longitude === null || form.latitude === null ? null : form.coordinateSystem,
    remark: form.remark.trim() || null,
  };
}

async function cleanupDraftUploads() {
  const disposable = attachments.value.filter(
    (item): item is ExpenseAttachmentDraft & { objectPath: string } =>
      Boolean(item.disposable && item.objectPath),
  );
  if (!disposable.length || !auth.token) return;
  disposable.forEach((item) => {
    item.disposable = false;
  });
  try {
    await removeDriverExpenseFiles(
      auth.token,
      disposable.map((item) => item.objectPath),
    );
  } catch (error) {
    console.warn("failed to clean up draft expense OCR uploads", error);
  }
}

async function submit() {
  if (!props.waybill || !auth.user?.id || !canSubmit.value) return;
  const amount = Number(form.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    showMobileNotice({ title: "请输入正确的费用金额", icon: "none" });
    return;
  }

  const token = auth.token;
  const waybillId = props.waybill.id;
  const submission = idempotencyKey.value;
  submitError.value = "";
  state.submitting = true;
  try {
    await uploadPendingAttachments();
    if (props.waybill?.id !== waybillId || idempotencyKey.value !== submission || !props.modelValue) return;
    if (auth.token !== token) throw new UserFacingError("登录信息已更新，请重试");

    const retainedRemoteUrls = attachments.value
      .map((item) => item.remoteUrl)
      .filter((url): url is string => Boolean(url));
    const payload = {
      waybillId,
      expenseItemId: form.expenseItemId,
      amount,
      occurredOn: formatLocalDate(form.occurredAt),
      attachments: retainedRemoteUrls,
      idempotencyKey: submission,
      costId: props.record?.id || null,
      providerName: form.providerName.trim() || null,
      payeeName: form.providerName.trim() || null,
      paymentChannel: form.paymentChannel.trim() || null,
      invoiceNo: form.invoiceNo.trim() || null,
      expenseLocation: form.expenseLocation.trim() || null,
      expenseLongitude: form.longitude,
      expenseLatitude: form.latitude,
      expenseCoordinateSystem:
        form.longitude === null || form.latitude === null ? null : form.coordinateSystem,
      remark: form.remark.trim() || null,
    } as const;
    const costId = await submitDriverExpense(token, payload, attachments.value);
    if (props.waybill?.id !== waybillId || idempotencyKey.value !== submission || !props.modelValue) return;

    if (appliedOcrResult.value) {
      try {
        await reviewDriverExpenseOcrArtifact(token, {
          artifactId: appliedOcrResult.value.artifactId,
          costId,
          finalPayload: buildOcrFinalPayload(),
        });
      } catch (reviewError) {
        console.warn("failed to associate expense OCR review", reviewError);
      }
    }

    if (idempotencyKey.value !== submission) return;
    const retained = new Set(retainedRemoteUrls);
    const removedPaths = initialRemoteUrls.value
      .filter((url) => !retained.has(url))
      .map(getDriverExpenseObjectPath)
      .filter((path): path is string => Boolean(path));
    if (removedPaths.length) {
      try {
        await removeDriverExpenseFiles(token, removedPaths);
      } catch (cleanupError) {
        console.warn("failed to clean up replaced expense files", cleanupError);
      }
    }

    if (idempotencyKey.value !== submission) return;
    closeSheet();
    emit("success", costId);
  } catch (error) {
    if (idempotencyKey.value !== submission) return;
    const missingFlow = error instanceof ApiRequestError && error.status === 400 &&
      error.code === "P0001" && error.technicalMessage === "当前业务类型没有已启用的审批流程";
    submitError.value = missingFlow
      ? "费用尚未提交。请联系车队管理员启用运单费用审批流程后重试。"
      : getUserFacingErrorMessage(error, "费用暂未确认提交，请重试。");
  } finally {
    state.uploading = false;
    state.submitting = false;
  }
}

</script>

<template>
  <MobileBottomSheet
    :model-value="modelValue"
    :native-hosted="nativeHosted"
    @update:model-value="requestClose"
    :title="isEditing ? '修改费用上报' : '新增费用上报'"
    close-label="关闭费用上报"
    :keyboard-height="keyboardHeight"
    :body-scroll-target="bodyScrollTarget"
    :busy="busy"
    content-insets
    tall
  >
    <view class="expense-sheet__sections" :style="expenseLayout?.sections">
      <view v-if="record?.reviewRemark" class="expense-sheet__reject-note mobile-inline-pair mobile-inline-pair--start">
        <view class="mobile-inline-pair__icon expense-sheet__reject-icon" aria-hidden="true">
          <!-- #ifdef APP-ANDROID || APP-HARMONY -->
          <MobileIcon name="warning" size="16px" color="var(--tms-red-strong, #c52228)" />
          <!-- #endif -->
          <!-- #ifndef APP-ANDROID || APP-HARMONY -->
          <MobileIcon name="warning" size="16px" />
          <!-- #endif -->
        </view>
        <view class="expense-sheet__reject-copy">
          <text class="expense-sheet__reject-label">审批驳回说明</text>
          <text class="expense-sheet__reject-label expense-sheet__reject-remark">{{ record.reviewRemark }}</text>
        </view>
      </view>

      <view class="expense-field mobile-card-surface" :class="{ 'expense-field--glass': !!expenseLayout }">
        <text class="expense-field__title" role="heading" aria-level="3">费用明细</text>
        <MobileField field="expense-item" label="费用项目" required>
          <MobileSelect anchored
            v-model="form.expenseItemId"
            field="expense-item"
            class="expense-field__picker"
            :options="expenseItemOptions"
            label="选择费用项目"
            placeholder="请选择费用项目"
            :disabled="busy"
          />
        </MobileField>
        <view class="expense-field--split" :class="{ 'expense-field__flow': !!expenseLayout }" :style="expenseLayout?.row">
          <MobileField
            class="mobile-form-pair__cell"
            :style="expenseLayout?.cell"
            v-model="form.amount"
            field="expense-amount"
            :adjust-position="adjustPosition"
            @keyboard="fieldKeyboard($event, 'expense-amount')"
            :error="form.amount.trim() && amountInvalid ? '请填写大于 0 的金额。' : ''"
            label="金额（元）"
            inputmode="decimal"
            placeholder="0.00"
            :maxlength="12"
            :disabled="busy"
            required
          />
          <MobileField class="mobile-form-pair__cell" :style="expenseLayout?.cell" field="expense-date" label="发生日期" required>
            <MobilePickerTrigger
              id="expense-date"
              label="选择费用发生日期"
              :value="formatLocalDate(form.occurredAt)"
              :expanded="datePickerVisible"
              :disabled="busy"
              @click="datePickerVisible = true"
            />
          </MobileField>
        </view>
        <text class="expense-field__help" :class="{ 'expense-field__help--flush': !!expenseLayout }">支持补录，请填写实际发生日期。</text>
      </view>

      <view class="expense-field mobile-card-surface" :class="{ 'expense-field--glass': !!expenseLayout }">
        <view class="expense-field__heading" :class="{ 'expense-field__evidence-heading': !!expenseLayout }">
          <!-- #ifdef APP-HARMONY && VUE3-VAPOR -->
          <view class="expense-field__evidence-title" role="heading" aria-level="3" aria-label="费用凭证，必填">
            <text class="expense-field__evidence-label">费用凭证</text>
            <text class="expense-field__required" aria-hidden="true">*</text>
          </view>
          <!-- #endif -->
          <!-- #ifndef APP-HARMONY && VUE3-VAPOR -->
          <text class="expense-field__title" role="heading" aria-level="3">费用凭证 <text class="required-mark">*</text></text>
          <!-- #endif -->
          <text class="expense-field__help" :class="{ 'expense-field__help--flush': !!expenseLayout }">{{ attachments.length }}/5 张</text>
        </view>
        <text class="expense-field__help" :class="{ 'expense-field__help--evidence': !!expenseLayout }">请上传清晰、完整的票据、付款截图或现场凭证。</text>
        <MobileEvidence
          :images="attachmentImages"
          label="费用凭证"
          upload-label="添加费用凭证"
          overlay-remove
          :uploading="state.choosing"
          :disabled="busy"
          @upload="addAttachments"
          @remove="removeAttachment"
        />
        <view v-if="attachments.length && ocrEnabled" class="expense-ocr">
          <view class="expense-field__heading">
            <text class="expense-field__title" role="heading" aria-level="4">识别票据</text>
            <MobileAction
              class="expense-ocr__analyze"
              variant="link"
              :disabled="busy || state.loadingAiConfig"
              @click="analyzeAttachments"
            >{{ ocrActionLabel }}</MobileAction>
          </view>
          <text v-if="!ocrResult" class="expense-field__help">提取金额、日期、商户和支付方式。</text>
          <view v-else class="expense-ocr__result">
            <text class="expense-field__help">AI 生成的票据识别结果 · 可信度 {{ ocrConfidencePercent }}%{{ appliedOcrResult ? " · 已应用" : "" }}</text>
            <text>{{ ocrResult.summary }}</text>
            <text v-if="ocrResult.warnings.length" class="expense-ocr__warning">{{ ocrResult.warnings.slice(0, 2).join("；") }}</text>
            <MobileAction class="expense-ocr__apply" variant="link" :disabled="busy" @click="applyOcrResult">
              {{ appliedOcrResult ? "重新应用识别结果" : "应用到费用表单" }}
            </MobileAction>
          </view>
        </view>
      </view>

      <view class="expense-field mobile-card-surface expense-field--last" :class="{ 'expense-field--glass': !!expenseLayout }">
        <text class="expense-field__title" role="heading" aria-level="3">补充信息</text>
        <view class="expense-field__input-grid" :class="{ 'expense-field__flow': !!expenseLayout }" :style="expenseLayout?.row">
          <MobileField
            class="mobile-form-pair__cell"
            :style="expenseLayout?.cell"
            v-model="form.providerName"
            field="expense-provider"
            :adjust-position="adjustPosition"
            @keyboard="fieldKeyboard($event, 'expense-provider')"
            label="商户 / 收款方"
            placeholder="选填"
            :maxlength="100"
            :disabled="busy"
          />
          <MobileField class="mobile-form-pair__cell" :style="expenseLayout?.cell" field="expense-payment" label="支付方式">
            <MobileSelect anchored
              v-model="form.paymentChannel"
              field="expense-payment"
              class="expense-field__compact-picker"
              :options="paymentMethodOptions"
              label="选择支付方式"
              :placeholder="paymentMethods.length ? '选填' : '暂无可用方式'"
              :disabled="busy || !paymentMethods.length"
            />
          </MobileField>
          <MobileField
            v-model="form.invoiceNo"
            field="expense-invoice"
            :adjust-position="adjustPosition"
            @keyboard="fieldKeyboard($event, 'expense-invoice')"
            class="expense-field__invoice mobile-form-pair__full"
            :style="expenseLayout?.invoice"
            label="发票号码"
            placeholder="选填"
            :maxlength="100"
            :disabled="busy"
          />
        </view>
        <view class="expense-location" :class="{ 'expense-field__flow': !!expenseLayout }">
          <MobileField
            :model-value="form.expenseLocation"
            field="expense-location"
            clearable
            :adjust-position="adjustPosition"
            @keyboard="fieldKeyboard($event, 'expense-location')"
            label="费用发生地点"
            placeholder="可手动填写地点名称"
            :maxlength="300"
            :disabled="busy"
            @update:model-value="updateExpenseLocation"
          >
            <template #suffix>
              <MobileAction
                class="expense-location__locate"
                variant="link"
                :disabled="busy"
                :aria-busy="state.locating || undefined"
                :aria-label="state.locating ? '定位中' : locationPoint ? '重新定位' : '获取当前位置'"
                @click="locateExpense"
              >
                <MobileIcon name="location" size="20px" tone="accent" aria-hidden="true" />
              </MobileAction>
            </template>
          </MobileField>
          <MobileLocationFeedback v-if="locationError" :message="locationError" :permission-denied="locationPermissionDenied" @permission-granted="locateExpense" />
          <view v-if="locationPoint" class="expense-location__result">
            <view class="expense-location__result-header">
              <MobileInlineLabel icon="location" label-tone="accent" label="位置已记录" icon-size="16px" />
              <view class="expense-location__result-actions">
                <MobileAction v-if="mapPoint" variant="link" :disabled="busy" @click="viewExpenseLocation">查看地图</MobileAction>
                <MobileAction variant="link" :disabled="busy" @click="clearExpenseLocation">清除定位</MobileAction>
              </view>
            </view>
            <text v-if="resolvedAddress" class="expense-location__address">{{ resolvedAddress }}</text>
            <text class="expense-location__coordinates">{{ locationCoordinates }}</text>
            <text v-if="locationAccuracy !== undefined" class="expense-location__note">定位精度约 {{ locationAccuracy }} 米</text>
            <text v-if="!mapPoint" class="expense-location__note">当前坐标暂不能在地图中查看，请重新定位。</text>
            <text v-else-if="locationResolutionFailed || (!resolvedAddress && !form.expenseLocation.trim())" class="expense-location__note">未获取到详细地址，请确认或填写上方地点名称。</text>
          </view>
        </view>
        <MobileField
          v-model="form.remark"
          field="expense-remark"
          :no-bottom-space="!!expenseLayout"
          :multiline-min-height="expenseLayout?.remarkHeight"
          :adjust-position="adjustPosition"
          @keyboard="fieldKeyboard($event, 'expense-remark')"
          label="费用说明"
          placeholder="选填，可说明费用原因或异常情况…"
          :maxlength="500"
          :disabled="busy"
          multiline
        />
      </view>
    </view>

    <template #footer>
      <view class="expense-sheet__footer" :style="expenseLayout?.footer">
        <text v-if="submitError" class="expense-sheet__footer-note mobile-dock__note mobile-dock__note--error" role="alert">{{ submitError }}</text>
        <text v-if="missingFields.length" class="expense-sheet__footer-note expense-sheet__completion">还需补充：{{ missingFields.join("、") }}</text>
        <MobileAction
          class="mobile-dock__action tms-primary-action"
          :aria-busy="state.submitting"
          :disabled="!canSubmit"
          @click="submit"
        >
          <!-- #ifdef APP-HARMONY && VUE3-VAPOR -->
          <text class="expense-sheet__submit-label" :style="expenseLayout?.submitLabel">
          <!-- #endif -->
          {{ state.uploading ? "正在上传凭证…" : state.submitting ? "正在提交…" : isEditing ? "重新提交" : "提交审批" }}
          <!-- #ifdef APP-HARMONY && VUE3-VAPOR -->
          </text>
          <!-- #endif -->
        </MobileAction>
      </view>
    </template>
    <template #overlay>
      <MobileConfirmDialog
        v-model="discardVisible"
        title="放弃本次修改？"
        message="本次填写的费用信息和凭证不会保存。"
        cancel-text="继续编辑"
        confirm-text="放弃修改"
        @confirm="closeSheet"
      />
      <!-- #ifdef APP-HARMONY || APP-ANDROID -->
      <TmsDestinationSheet v-if="!!mapPoint" v-model="destinationVisible" title="费用发生位置"
        name="费用发生位置" :address="form.expenseLocation.trim()" :point="mapPoint" />
      <!-- #endif -->
      <MobileCalendarDate
        v-model="form.occurredAt"
        v-model:visible="datePickerVisible"
        title="选择费用发生日期"
      />
    </template>
  </MobileBottomSheet>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

@use '@mobile-core/styles/form';
.expense-sheet__sections {
  @include native-layout.grid-flow;
  min-width: 0;
  @include native-layout.gap(12px);
  @include native-layout.sheet-content-insets(12px, 16px);
  color: var(--tms-text-strong);
}
.expense-field {
  @include native-layout.grid-flow;
  min-width: 0;
  @include native-layout.gap(12px);
  padding: 14px;
  border: 1px solid var(--tms-line-subtle);
  border-radius: 16px;
  background: var(--tms-surface);
}
.expense-field__title { color: var(--tms-text-strong); font-size: var(--mobile-type-body); font-weight: 720; line-height: 1.3; }
.expense-field__heading { display: flex; align-items: center; justify-content: space-between; min-width: 0; @include native-layout.gap(8px); }
.expense-field__help, .expense-sheet__completion {
  color: var(--tms-muted);
  font-size: var(--mobile-type-label);
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.expense-field--split, .expense-field__input-grid {
  @include form.field-grid;
}
.expense-field__invoice { grid-column: 1 / -1; }
.expense-location { @include native-layout.grid-flow; min-width: 0; @include native-layout.gap(8px); }
.expense-location__locate.mobile-action { flex-shrink: 0; width: 44px; height: 44px; padding: 0; }
.expense-location__result {
  @include native-layout.grid-flow;
  min-width: 0;
  @include native-layout.gap(4px);
  padding: 8px 12px;
  border: 1px solid var(--tms-line);
  border-radius: var(--mobile-control-radius);
  background: var(--tms-surface-soft);
}
.expense-location__result-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; @include native-layout.gap(0 8px); color: var(--tms-primary-strong); font-size: var(--mobile-type-name); font-weight: 650; }
.expense-location__result-actions { display: flex; align-items: center; @include native-layout.gap(4px); }
/* #ifdef H5 */
.expense-location__result-actions, .expense-field__heading { flex-wrap: wrap; }
/* #endif */
.expense-location__address, .expense-location__coordinates, .expense-location__note { color: var(--tms-muted); font-size: var(--mobile-type-label); line-height: 1.5; overflow-wrap: anywhere; }
.expense-location__coordinates { font-variant-numeric: tabular-nums; }
.expense-ocr { @include native-layout.grid-flow; min-width: 0; @include native-layout.gap(8px); padding-top: 8px; border-top: 1px solid var(--tms-line-subtle); }
.expense-ocr__analyze.mobile-action { flex-shrink: 0; min-height: 44px; }
.expense-ocr__result {
  @include native-layout.grid-flow;
  @include native-layout.gap(6px);
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--tms-surface-soft);
  font-size: var(--mobile-type-name);
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.expense-ocr__apply { justify-self: start; }
.expense-ocr__warning { color: var(--tms-orange-strong); }
.expense-sheet__reject-note {
  --mobile-inline-pair-gap: 8px;
  padding: 12px;
  border-radius: var(--mobile-control-radius);
  color: var(--tms-red-strong);
  background: var(--tms-red-soft);
  font-size: var(--mobile-type-label);
}
.expense-sheet__reject-copy { @include native-layout.grid-flow; min-width: 0; @include native-layout.gap(4px); overflow-wrap: anywhere; }
/* #ifdef APP && VUE3-VAPOR */
.expense-sheet__reject-icon { height: 20px; }
.expense-sheet__reject-copy { flex: 1; margin-left: 8px; }
.expense-sheet__reject-label { color: var(--tms-red-strong, #c52228); font-size: var(--mobile-type-label, 13px); line-height: 1.5; }
.expense-sheet__reject-remark { margin-top: 4px; }
/* #endif */
.expense-sheet__footer {
  @include native-layout.grid-flow;
  /* #ifndef APP && VUE3-VAPOR */
  gap: 6px;
  /* #endif */
}
/* #ifdef APP && VUE3-VAPOR */
.expense-sheet__footer-note { margin-bottom: 6px; }
/* #endif */

/* #ifdef APP && VUE3-VAPOR */
// The native transport surface reads its margin from this token. The sheet
// sits outside the operation form, so it must supply the same 12px gap.
.expense-field { --mobile-transport-card-gap: 12px; }
.expense-field--last { --mobile-transport-card-gap: 0px; }
.expense-sheet__reject-note { margin-bottom: 12px; }
.expense-field__title { margin-bottom: 12px; }
.expense-field__heading, .expense-location__result-header { flex-direction: row; }
.expense-field--split, .expense-ocr, .expense-location, .expense-field__input-grid { margin-top: 12px; }
.expense-field__help { margin-bottom: 8px; }
.expense-location__result, .expense-ocr__result { margin-top: 8px; }
.expense-location__address, .expense-location__coordinates, .expense-location__note { margin-top: 4px; }
/* #endif */
/* #ifdef APP-HARMONY && VUE3-VAPOR */
.expense-field--glass { border-width: 1px; border-color: transparent; }
.mobile-form-pair__cell, .expense-field__invoice { box-sizing: border-box; }
.expense-field__help--flush { margin-bottom: 0; }
// MobileField already reserves the 12px gap following each control.
.expense-field__flow { margin-top: 0; }
.expense-field__evidence-heading, .expense-field__help--evidence { margin-bottom: 12px; }
.expense-field__evidence-title { display: flex; flex-direction: row; align-items: center; }
.expense-field__evidence-label { font-size: var(--mobile-type-body, 14px); font-weight: 700; line-height: 1.3; color: var(--tms-text-strong, #142033); }
.expense-field__required { margin-left: 6px; font-size: var(--mobile-type-body, 14px); font-weight: 700; line-height: 1.3; color: var(--tms-red-strong, #b42338); }
.expense-sheet__submit-label { font-weight: 700; line-height: 1.3; color: #fff; }
/* #endif */
</style>
