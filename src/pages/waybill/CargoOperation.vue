<script setup lang="ts">
import { UserFacingError } from "@mobile-core/user-facing-error";
import { showMobileNotice } from "@mobile-core/mobile-notice";
import MobileSectionHeading from '@mobile-core/components/MobileSectionHeading.vue'
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import { computed, reactive, ref } from "vue";
// #ifdef APP-HARMONY && VUE3-VAPOR
import { inject } from "vue";
import { systemInsetsKey, useSystemInsets } from "@mobile-core/system-insets";
// #endif
import { onHide, onLoad, onShow, onUnload } from "@dcloudio/uni-app";
import { getUserFacingErrorMessage } from "@/api/supabase";
import { showRequestError } from "@mobile-core/request-feedback";
import MobileAction from "@mobile-core/components/MobileAction.vue";
import MobileMetricGrid from "@mobile-core/components/MobileMetricGrid.vue";
import MobileInlineLabel from "@mobile-core/components/MobileInlineLabel.vue";
import MobileLocationFeedback from "@mobile-core/components/MobileLocationFeedback.vue";
import MobileEvidence from "@mobile-core/components/MobileEvidence.vue";
import MobileField from "@mobile-core/components/MobileField.vue";
import MobileConfirmDialog from "@mobile-core/components/MobileConfirmDialog.vue";
import { revealControl } from "@mobile-core/form-focus";
import { useFormLeave } from "@mobile-core/form-leave";
import MobileStatusTag from "@mobile-core/components/MobileStatusTag.vue";
import MobileTopBar from "@mobile-core/components/MobileTopBar.vue";
import MobileIcon from "@mobile-core/components/MobileIcon.vue";
import MobilePageSkeleton from "@mobile-core/components/MobilePageSkeleton.vue";
import { usePageTheme } from "@/composables/usePageTheme";
import {
  analyzeCargoWeighbridgeTicket,
  checkInCargoOperation,
  completeCargoOperation,
  getCargoOperationContext,
  uploadWaybillProofFiles,
} from "@/api/operations/waybill";
import type {
  CargoOperationContext,
  CargoOperationLocation,
  CargoOperationRecognitionPayload,
  CargoOperationType,
  Waybill,
} from "@/api/types";
import { useAuthStore } from "@/stores/auth";
import { useProfileStore } from "@/stores/profile";
import { useWaybillStore } from "@/stores/waybill";
import { chooseImages } from "@mobile-core/files";
import { LocationError } from "@mobile-core/location-error";
import { LocationPermissionError } from "@mobile-core/location";
import { cargoMeasurements, formatDateTime } from "@/utils/format";
import { returnFromWaybillOperation } from "@/utils/navigation/navigation";
import {
  calculateDistanceMeters,
  getCurrentGcj02Location,
} from "@/utils/map/location";

interface OperationForm {
  grossWeightTon: string;
  tareWeightTon: string;
  weightTon: string;
  photoUrls: string[];
  weighbridgeTicketUrls: string[];
  recognitionInfo: string;
  recognitionPayload: CargoOperationRecognitionPayload | null;
  remark: string;
}

const { theme, themeName, screenClass } = usePageTheme();
// #ifdef APP-HARMONY && VUE3-VAPOR
const insets = inject(systemInsetsKey, useSystemInsets, true);
// #endif
const weightCells = computed(() => {
  // #ifdef APP-HARMONY && VUE3-VAPOR
  const tokens = insets.value;
  const width = Number.parseFloat(tokens["--mobile-window-width"]) || 0;
  const left = Math.max(16, Number.parseFloat(tokens["--mobile-safe-left"]) || 0);
  const right = Math.max(16, Number.parseFloat(tokens["--mobile-safe-right"]) || 0);
  const input = Number.parseFloat(tokens["--mobile-type-input"]) || 16;
  // The web grid reserves two 17px card edges and only one inter-column gap.
  const minimum = Math.max(136, input * 8);
  const paired = width - left - right - 34 >= minimum * 2 + 12;
  const cell = { flexBasis: paired ? minimum + "px" : "100%", marginRight: "0px", marginBottom: "12px" };
  return { first: paired ? { ...cell, marginRight: "12px" } : cell, second: cell };
  // #endif
  // #ifndef APP-HARMONY && VUE3-VAPOR
  return undefined;
  // #endif
});
const waybillStore = useWaybillStore();
const auth = useAuthStore();
const profile = useProfileStore();
const id = ref("");
const returnToWaybill = () => returnFromWaybillOperation(id.value);
const operationType = ref<CargoOperationType>("loading");
const checkinOnly = ref(false);
const context = ref<CargoOperationContext | null>(null);
const current = ref<Waybill | null>(null);
const state = reactive({
  loading: false,
  locating: false,
  submitting: false,
  analyzing: false,
  uploading: "",
  error: "",
  checkInError: "",
  submitError: "",
  locationPermissionDenied: false,
});
const form = reactive<OperationForm>({
  grossWeightTon: "",
  tareWeightTon: "",
  weightTon: "",
  photoUrls: [],
  weighbridgeTicketUrls: [],
  recognitionInfo: "",
  recognitionPayload: null,
  remark: "",
});

const title = computed(() =>
  operationType.value === "loading" ? "装货" : "卸货",
);
const pageTitle = computed(() =>
  checkinOnly.value ? "确认到达" : `${title.value}打卡`,
);
const address = computed(() => {
  if (!current.value) return "--";
  return operationType.value === "loading"
    ? current.value.senderAddress || current.value.shipperAddress || current.value.fromStationName || "装货地址待确认"
    : current.value.receiverAddress || current.value.toStationName || "卸货地址待确认";
});
const isCompleted = computed(
  () => context.value?.operation?.operationStatus === "completed",
);
let initialDraft = "";
const { leaveOpen, confirmBack, settleLeave } = useFormLeave(
  () => !isCompleted.value && !!initialDraft && JSON.stringify(form) !== initialDraft,
  () => state.submitting || !!state.uploading || state.analyzing,
);
function parseWeight(value: string) {
  const weight = Number(value);
  return Number.isFinite(weight) && weight > 0 ? weight : null;
}

const formValidation = computed(() => {
  const weightTon = parseWeight(form.weightTon);
  const grossWeightTon = parseWeight(form.grossWeightTon);
  const tareWeightTon = parseWeight(form.tareWeightTon);
  const pairInvalid = grossWeightTon !== null && tareWeightTon !== null && grossWeightTon < tareWeightTon;
  const errors = {
    net: form.weightTon.trim() && weightTon === null ? "请输入大于 0 的净重。" : "",
    gross: form.grossWeightTon.trim() && grossWeightTon === null ? "请输入大于 0 的毛重。"
      : pairInvalid ? "毛重不得小于皮重。" : "",
    tare: form.tareWeightTon.trim() && tareWeightTon === null ? "请输入大于 0 的皮重。" : "",
  };
  const missing: string[] = [];
  if (!form.weightTon.trim()) missing.push(`${title.value}净重`);
  if (!form.photoUrls.length) missing.push(`${title.value}照片`);
  if (!form.weighbridgeTicketUrls.length) missing.push("磅单");
  const invalid = [errors.net && "净重", errors.gross && "毛重", errors.tare && "皮重"].filter(Boolean);
  return {
    errors,
    weightTon,
    grossWeightTon,
    tareWeightTon,
    weights: weightTon !== null && !missing.length && !invalid.length
      ? { weightTon, grossWeightTon, tareWeightTon }
      : null,
    hint: [
      invalid.length && `请检查：${invalid.join("、")}`,
      missing.length && `还需补充：${missing.join("、")}`,
    ].filter(Boolean).join("；"),
  };
});
const canSubmit = computed(
  () =>
    Boolean(context.value?.operation) &&
    Boolean(formValidation.value.weights) &&
    !state.submitting &&
    !state.analyzing &&
    !state.uploading,
);
const calculatedNetWeight = computed(() => {
  const { grossWeightTon: gross, tareWeightTon: tare } = formValidation.value;
  if (gross === null || tare === null || gross < tare) return null;
  return Number((gross - tare).toFixed(3));
});
const weightDifferenceWarning = computed(() => {
  const calculated = calculatedNetWeight.value;
  const net = formValidation.value.weightTon;
  if (calculated === null || net === null) return "";
  const difference = Math.abs(calculated - net);
  return difference > 0.05
    ? `毛重减皮重为 ${calculated} 吨，与填写净重相差 ${difference.toFixed(3)} 吨，请核对扣水、扣杂等业务数据。`
    : "";
});
const recognitionConfidence = computed(() => {
  const value = Number(form.recognitionPayload?.confidence);
  return Number.isFinite(value) ? Math.round(value * 100) : null;
});
const recognitionWarnings = computed(() => form.recognitionPayload?.warnings || []);
const recognitionIsStale = computed(() => {
  const source = form.recognitionPayload?.ticketUrls || [];
  if (!source.length || !form.weighbridgeTicketUrls.length) return false;
  return source.join("|") !== form.weighbridgeTicketUrls.join("|");
});
const policyLabel = computed(() => {
  if (!context.value?.geofenceEnabled) return "围栏校验已停用";
  return context.value.allowOutsideCheckIn ? "可围栏外打卡" : "仅围栏内打卡";
});
const policyHint = computed(() => {
  if (!context.value?.geofenceEnabled) {
    return "电子围栏校验已关闭，定位仅用于运输留痕，不再按装卸货地点距离拦截打卡。";
  }

  return `围栏内${
    context.value.autoCheckIn
      ? "会自动生成打卡记录"
      : "需要点击下方按钮手动打卡"
  }；围栏外${context.value.allowOutsideCheckIn ? "可说明原因后手动打卡" : "不支持打卡"}。`;
});
const checkinModeLabel = computed(() => {
  const labels = { manual: "司机手动", automatic: "围栏自动", admin: "PC 端" };
  const mode = context.value?.operation?.checkinMode;
  return mode ? labels[mode] : "--";
});

onLoad((query) => {
  id.value = String(query?.id || "");
  operationType.value = query?.type === "unloading" ? "unloading" : "loading";
  checkinOnly.value = query?.mode === "arrival";
  void load();
});

async function load() {
  state.error = "";
  clearCheckInError();
  if (!id.value) {
    state.error = "缺少运单参数，请返回运单详情后重新进入";
    return;
  }
  state.loading = true;
  try {
    current.value = await waybillStore.loadWaybill(id.value);
    if (!current.value) throw new UserFacingError("找不到此运单，请返回任务列表重新打开");
    context.value = await auth.withFreshAccess((token) =>
      getCargoOperationContext(token, id.value, operationType.value),
    );
    const operation = context.value.operation;
    Object.assign(form, {
      grossWeightTon: String(operation?.grossWeightTon ?? ""),
      tareWeightTon: String(operation?.tareWeightTon ?? ""),
      weightTon: String(operation?.weightTon ?? ""),
      photoUrls: [...(operation?.photoUrls ?? [])],
      weighbridgeTicketUrls: [...(operation?.weighbridgeTicketUrls ?? [])],
      recognitionInfo: operation?.recognitionInfo || "",
      recognitionPayload: operation?.recognitionPayload || null,
      remark: operation?.remark || "",
    });
    initialDraft = JSON.stringify(form);
    if (!operation && context.value.autoCheckIn) await tryAutomaticCheckIn();
  } catch (error) {
    state.error = getUserFacingErrorMessage(error, `${title.value}信息加载失败`);
  } finally {
    state.loading = false;
  }
}

function distanceMeters(location: CargoOperationLocation) {
  const target = context.value;
  if (!target) return null;
  return calculateDistanceMeters(
    location,
    target.centerLongitude,
    target.centerLatitude,
  );
}

const outsideReasonOpen = ref(false);
const outsideDistance = ref(0);
const outsideReason = ref("");
const outsideReasonError = ref("");
let pendingOutsideReason: { resolve: (reason: string) => void; reject: (reason: Error) => void } | undefined;
let checkInActive = true;
let checkInRevision = 0;
let returnTimer: ReturnType<typeof setTimeout> | undefined;

function requestOutsideReason(distance: number): Promise<string> {
  if (!checkInActive || pendingOutsideReason) return Promise.reject(new CheckInCancelled());
  outsideReason.value = "";
  outsideReasonError.value = "";
  outsideDistance.value = Math.round(distance);
  outsideReasonOpen.value = true;
  return new Promise((resolve, reject) => {
    pendingOutsideReason = { resolve, reject };
  });
}

function settleOutsideReason(reason?: string) {
  const request = pendingOutsideReason;
  pendingOutsideReason = undefined;
  outsideReasonOpen.value = false;
  if (!request) return;
  if (reason) request.resolve(reason);
  else request.reject(new CheckInCancelled());
}

function submitOutsideReason() {
  const reason = outsideReason.value.trim();
  if (reason.length < 4) {
    outsideReasonError.value = "围栏外打卡原因至少填写 4 个字";
    void revealControl("cargo-outside-reason-input");
    return;
  }
  settleOutsideReason(reason);
}

function leaveCheckIn() {
  checkInActive = false;
  if (returnTimer !== undefined) clearTimeout(returnTimer);
  checkInRevision += 1;
  settleOutsideReason();
}

onShow(() => { checkInActive = true; });
onHide(leaveCheckIn);
onUnload(leaveCheckIn);

async function resolveOutsideReason(location: CargoOperationLocation) {
  const target = context.value;
  if (!target?.geofenceEnabled) return null;
  const distance = distanceMeters(location);
  if (distance === null || distance <= target.radiusM) return null;
  if (!target.allowOutsideCheckIn) {
    throw new UserFacingError(`当前不在${title.value}地围栏内，请到达现场后重新打卡`);
  }
  return await requestOutsideReason(distance);
}

async function tryAutomaticCheckIn() {
  if (!checkInActive) return;
  const revision = checkInRevision;
  try {
    const location = await getCurrentGcj02Location(address.value);
    if (!checkInActive || revision !== checkInRevision) return;
    const distance = distanceMeters(location);
    if (distance === null || !context.value || distance > context.value.radiusM)
      return;
    context.value = await checkInCargoOperation(
      auth.token,
      id.value,
      operationType.value,
      location,
      null,
      true,
    );
    if (checkinOnly.value && checkInActive && revision === checkInRevision) {
      showMobileNotice({ title: `已自动${title.value}打卡`, icon: "success" });
    }
  } catch (error) {
    if (error instanceof LocationPermissionError) setCheckInError(error);
  }
}

function clearCheckInError() {
  state.checkInError = "";
  state.locationPermissionDenied = false;
}

class CheckInCancelled extends Error {}
function setCheckInError(error: unknown) {
  if (error instanceof CheckInCancelled) return;
  const message = error instanceof LocationError && error.message !== error.code
    ? error.message
    : getUserFacingErrorMessage(error, "打卡未完成，请重试。");
  state.checkInError = message;
  state.locationPermissionDenied = error instanceof LocationPermissionError;
}

async function handleCheckIn() {
  if (state.locating || context.value?.operation) return;
  clearCheckInError();
  state.locating = true;
  const revision = checkInRevision;
  try {
    const location = await getCurrentGcj02Location(address.value);
    if (!checkInActive || revision !== checkInRevision) return;
    const reason = await resolveOutsideReason(location);
    if (!checkInActive || revision !== checkInRevision) return;
    context.value = await checkInCargoOperation(
      auth.token,
      id.value,
      operationType.value,
      location,
      reason,
    );
    if (checkinOnly.value && checkInActive && revision === checkInRevision) {
      uni.showToast({ title: `${title.value}打卡成功`, icon: "success" });
      returnTimer = setTimeout(returnToWaybill, 450);
    }
  } catch (error) {
    setCheckInError(error);
  } finally {
    state.locating = false;
  }
}

async function uploadEvidence(kind: "photo" | "ticket") {
  if (!current.value || !context.value?.operation || isCompleted.value || state.uploading || state.submitting || state.analyzing) return;
  state.uploading = kind;
  try {
    const currentCount =
      kind === "photo"
        ? form.photoUrls.length
        : form.weighbridgeTicketUrls.length;
    const paths = await chooseImages((kind === "photo" ? 5 : 3) - currentCount);
    if (!paths.length) return;
    const operatorName =
      profile.driver?.driverName ||
      profile.user?.nickName ||
      profile.user?.userName;
    const files = await uploadWaybillProofFiles(
      auth.token,
      current.value,
      `${operationType.value}_${kind}`,
      paths,
      operatorName,
    );
    const urls = files.map((file) => file.url);
    if (kind === "photo")
      form.photoUrls = [...form.photoUrls, ...urls].slice(0, 5);
    else
      form.weighbridgeTicketUrls = [
        ...form.weighbridgeTicketUrls,
        ...urls,
      ].slice(0, 3);
  } catch (error) {
    showRequestError(error, "上传失败");
  } finally {
    state.uploading = "";
  }
}


function removeEvidence(kind: "photo" | "ticket", index: number) {
  if (isCompleted.value || state.uploading || state.submitting || state.analyzing) return;
  const target = kind === "photo" ? form.photoUrls : form.weighbridgeTicketUrls;
  target.splice(index, 1);
}

async function analyzeWeighbridgeTicket() {
  if (isCompleted.value || state.analyzing || state.uploading || state.submitting || !form.weighbridgeTicketUrls.length) return;
  state.analyzing = true;
  try {
    const result = await analyzeCargoWeighbridgeTicket(
      auth.token,
      id.value,
      operationType.value,
      form.weighbridgeTicketUrls,
    );
    form.recognitionInfo = result.rawText;
    form.recognitionPayload = {
      ...result,
      source: "ai_ocr",
      ticketUrls: [...form.weighbridgeTicketUrls],
    };
    if (!form.grossWeightTon && result.weights.grossWeightTon) {
      form.grossWeightTon = String(result.weights.grossWeightTon);
    }
    if (!form.tareWeightTon && result.weights.tareWeightTon) {
      form.tareWeightTon = String(result.weights.tareWeightTon);
    }
    if (!form.weightTon && result.weights.netWeightTon) {
      form.weightTon = String(result.weights.netWeightTon);
    }
    showMobileNotice({ title: "识别完成，请核对重量", icon: "success" });
  } catch (error) {
    showRequestError(error, "磅单识别失败，请手工填写重量");
  } finally {
    state.analyzing = false;
  }
}

async function submit() {
  const weights = formValidation.value.weights;
  if (!canSubmit.value || !weights || isCompleted.value) return;
  state.submitError = "";
  state.submitting = true;
  const revision = checkInRevision;
  try {
    context.value = await completeCargoOperation(
      auth.token,
      id.value,
      operationType.value,
      {
        ...weights,
        photoUrls: [...form.photoUrls],
        weighbridgeTicketUrls: [...form.weighbridgeTicketUrls],
        recognitionInfo: form.recognitionInfo || null,
        recognitionPayload: form.recognitionPayload,
        remark: form.remark.trim() || null,
      },
    );
    if (!checkInActive || revision !== checkInRevision) return;
    uni.showToast({ title: `${title.value}信息已提交`, icon: "success" });
    returnTimer = setTimeout(returnToWaybill, 650);
  } catch (error) {
    state.submitError = getUserFacingErrorMessage(error, "提交失败，已保留填写内容，请重试。");
  } finally {
    state.submitting = false;
  }
}

</script>

<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page operation-page mobile-operation-form mobile-workspace--sticky-dock', themeName, screenClass]">
      <MobileTopBar :title="pageTitle" capsule="always" show-back :back-action="returnToWaybill"
        guard-system-back :confirm-back="confirmBack" />
      <MobilePageSkeleton
        v-if="state.loading || state.error"
        :label="'正在加载' + title + '规则与现场资料…'"
        :error="state.error"
        @retry="load"
      />

      <view
        v-else-if="context"
        class="driver-content driver-content--docked operation-page__content driver-operation-form"
        role="main"
      >
        <view class="driver-card driver-stack" aria-labelledby="cargo-checkin-title">
          <view class="cargo-checkin">
            <view class="cargo-checkin__icon mobile-icon-box" :class="{ 'cargo-checkin__icon--done': context.operation }">
              <MobileIcon :name="context.operation ? 'check' : 'location'" size="21px" tone="accent" />
            </view>
            <view class="cargo-checkin__heading">
              <text id="cargo-checkin-title" class="section-title cargo-checkin__title" role="heading" aria-level="2">
                {{ context.operation ? "已完成定位打卡" : "等待定位打卡" }}
              </text>
              <text class="driver-copy" translate="no">{{ current?.waybillNo }}</text>
            </view>
            <MobileStatusTag v-if="isCompleted" label="资料已提交" tone="green" hide-dot />
          </view>
          <text class="cargo-checkin__address">{{ address }}</text>
          <view v-if="context.operation" class="cargo-checkin__detail">
            <text class="driver-copy">{{ formatDateTime(context.operation.checkinTime) }} · {{ checkinModeLabel }}</text>
            <view class="cargo-checkin__facts">
              <view class="cargo-checkin__fact" v-if="context.geofenceEnabled">
                <text class="driver-copy">围栏判定</text>
                <text class="cargo-checkin__fact-value">{{ context.operation.insideGeofence ? "围栏内" : "围栏外" }}</text>
              </view>
              <view class="cargo-checkin__fact">
                <text class="driver-copy">{{ context.geofenceEnabled ? "距中心" : "定位用途" }}</text>
                <text class="cargo-checkin__fact-value">{{ context.geofenceEnabled ? Math.round(context.operation.distanceM) + " 米" : "仅留痕" }}</text>
              </view>
              <view class="cargo-checkin__fact">
                <text class="driver-copy">定位精度</text>
                <text class="cargo-checkin__fact-value">{{ context.operation.locationAccuracyM ? "约 " + Math.round(context.operation.locationAccuracyM) + " 米" : "—" }}</text>
              </view>
            </view>
            <text v-if="context.operation.outsideReason" class="driver-copy">
              围栏外打卡原因：{{ context.operation.outsideReason }}
            </text>
          </view>
          <template v-else>
            <view class="cargo-policy">
              <text class="cargo-policy__title">
                {{ policyLabel }}<text v-if="context.geofenceEnabled"> · {{ context.radiusM }} 米</text>
              </text>
              <text class="driver-copy">{{ policyHint }}</text>
            </view>
            <MobileLocationFeedback
              v-if="state.checkInError"
              id="cargo-checkin-error"
              :message="state.checkInError"
              :permission-denied="state.locationPermissionDenied"
              @permission-granted="handleCheckIn"
            />
            <MobileAction
              class="mobile-dock__action tms-primary-action"
              :disabled="state.locating"
              :aria-busy="state.locating"
              :aria-describedby="state.checkInError ? 'cargo-checkin-error' : undefined"
              @click="handleCheckIn"
            >
              <MobileInlineLabel control icon="location" label-tone="on-accent" :label="state.locating ? '正在获取定位…' : state.checkInError ? '重新定位并打卡' : '获取定位并打卡'" :icon-size="18" />
            </MobileAction>
          </template>
        </view>

        <view v-if="!checkinOnly && !context.operation" class="driver-card driver-copy cargo-locked mobile-inline-pair mobile-inline-pair--start">
          <view class="mobile-inline-pair__icon cargo-locked__icon" aria-hidden="true">
            <!-- #ifdef APP-HARMONY && VUE3-VAPOR -->
            <MobileIcon name="lock" size="18px" tone="muted" />
            <!-- #endif -->
            <!-- #ifndef APP-HARMONY && VUE3-VAPOR -->
            <MobileIcon name="lock" size="18px" />
            <!-- #endif -->
          </view>
          <text class="mobile-inline-pair__label cargo-locked__copy">完成定位打卡后，填写净重并上传{{ title }}照片和磅单。</text>
        </view>

        <template v-if="!checkinOnly && context.operation">
          <view class="driver-card driver-stack" aria-labelledby="cargo-weight-title">
            <MobileSectionHeading id="cargo-weight-title" class="section-title driver-operation-heading" icon="calculator" :title="title + '重量'" />
            <MobileMetricGrid v-if="isCompleted" :items="cargoMeasurements(context.operation)" />
            <template v-else>
              <MobileField
                v-model="form.weightTon"
                field="cargo-net-weight"
                :label="title + '净重（吨）'"
                inputmode="decimal"
                placeholder="例如 12.5…"
                :error="formValidation.errors.net"
                :disabled="state.submitting"
                required
              />
              <view class="cargo-weight-grid">
                <MobileField
                  class="mobile-form-pair__cell" :style="weightCells?.first"
                  v-model="form.grossWeightTon"
                  field="cargo-gross-weight"
                  label="毛重（吨）"
                  inputmode="decimal"
                  placeholder="选填"
                  :error="formValidation.errors.gross"
                  :disabled="state.submitting"
                />
                <MobileField
                  class="mobile-form-pair__cell" :style="weightCells?.second"
                  v-model="form.tareWeightTon"
                  field="cargo-tare-weight"
                  label="皮重（吨）"
                  inputmode="decimal"
                  placeholder="选填"
                  :error="formValidation.errors.tare"
                  :disabled="state.submitting"
                />
              </view>
              <text v-if="calculatedNetWeight !== null" class="driver-copy">毛重减皮重：{{ calculatedNetWeight }} 吨</text>
            </template>
            <text v-if="weightDifferenceWarning" class="cargo-weight-warning" role="status">{{ weightDifferenceWarning }}</text>
          </view>

          <view class="driver-card driver-stack" aria-labelledby="cargo-photo-title">
            <view class="driver-heading driver-evidence-heading">
              <MobileSectionHeading id="cargo-photo-title" class="section-title driver-evidence-title" icon="camera" :title="title + '照片'" />
              <text class="driver-copy">{{ form.photoUrls.length }}{{ isCompleted ? '' : '/5' }} 张</text>
            </view>
            <text v-if="!isCompleted" class="driver-copy driver-evidence-copy">拍摄车辆、货物与现场，确保车牌清晰。</text>
            <MobileEvidence
              :images="form.photoUrls"
              :label="title + '照片'"
              upload-label="上传照片"
              overlay-remove
              :readonly="isCompleted"
              :disabled="Boolean(state.uploading) || state.submitting || state.analyzing"
              :uploading="state.uploading === 'photo'"
              @upload="uploadEvidence('photo')"
              @remove="removeEvidence('photo', $event)"
            />
          </view>

          <view class="driver-card driver-stack" aria-labelledby="cargo-ticket-title">
            <view class="driver-heading driver-evidence-heading">
              <MobileSectionHeading id="cargo-ticket-title" class="section-title driver-evidence-title" icon="receipt" :title="title + '磅单'" />
              <text class="driver-copy">{{ form.weighbridgeTicketUrls.length }}{{ isCompleted ? '' : '/3' }} 张</text>
            </view>
            <text v-if="!isCompleted" class="driver-copy driver-evidence-copy">拍摄完整磅单，确保重量、日期和单号清晰。</text>
            <MobileEvidence
              :images="form.weighbridgeTicketUrls"
              :label="title + '磅单'"
              upload-label="上传磅单"
              overlay-remove
              :limit="3"
              :readonly="isCompleted"
              :disabled="Boolean(state.uploading) || state.submitting || state.analyzing"
              :uploading="state.uploading === 'ticket'"
              @upload="uploadEvidence('ticket')"
              @remove="removeEvidence('ticket', $event)"
            />
            <view v-if="form.recognitionInfo || (!isCompleted && form.weighbridgeTicketUrls.length)" class="cargo-ocr">
              <view class="driver-heading">
                <text class="cargo-ocr__title">磅单识别</text>
                <MobileAction
                  v-if="!isCompleted"
                  variant="link" class="driver-inline"
                  :disabled="!form.weighbridgeTicketUrls.length || state.analyzing || Boolean(state.uploading) || state.submitting"
                  @click="analyzeWeighbridgeTicket"
                >
                  {{ state.analyzing ? "识别中…" : form.recognitionInfo ? "重新识别" : "识别磅单" }}
                </MobileAction>
              </view>
              <text v-if="recognitionIsStale" class="cargo-weight-warning">磅单已变更，请重新识别。</text>
              <template v-if="form.recognitionInfo">
                <text class="driver-copy">AI 生成的磅单识别文字{{ recognitionConfidence === null ? "" : " · 可信度 " + recognitionConfidence + "%" }}</text>
                <text class="cargo-ocr__raw">{{ form.recognitionInfo }}</text>
                <text v-if="recognitionWarnings.length" class="cargo-weight-warning">{{ recognitionWarnings.slice(0, 3).join("；") }}</text>
                <text class="driver-copy">请核对识别结果，以最终填写的重量为准。</text>
              </template>
              <text v-else class="driver-copy">可识别磅单，也可以手动填写重量。</text>
            </view>
          </view>

          <view v-if="isCompleted && form.remark" class="driver-card driver-stack">
            <MobileSectionHeading class="section-title" icon="document" title="现场备注" />
            <text class="driver-copy">{{ form.remark }}</text>
          </view>
          <view v-else-if="!isCompleted" class="driver-card">
            <MobileField
              v-model="form.remark"
              field="cargo-remark"
              label="现场备注"
              :maxlength="300"
              :disabled="state.submitting"
              placeholder="选填，可注明货损或磅差…"
              multiline
            />
          </view>
        </template>
      </view>

      <view
        v-if="context?.operation && !isCompleted && !checkinOnly && !state.loading && !state.error"
        class="mobile-dock mobile-dock--sticky operation-footer"
        aria-label="装卸货提交操作"
      >
        <text v-if="state.submitError" class="mobile-dock__note mobile-dock__note--error" role="alert">{{ state.submitError }}</text>
        <text v-if="formValidation.hint" class="mobile-dock__note">{{ formValidation.hint }}</text>
        <MobileAction
          class="mobile-dock__action tms-primary-action"
          :disabled="!canSubmit"
          :aria-busy="state.submitting"
          @click="submit"
        >
          <text class="mobile-action__label">{{ state.submitting ? "正在提交…" : "提交" + title + "信息" }}</text>
        </MobileAction>
      </view>
      <MobileConfirmDialog
        v-model="leaveOpen" :title="'离开' + title + '登记？'"
        message="本次修改的重量、照片、磅单和备注不会保存。"
        cancel-text="继续编辑" confirm-text="放弃修改"
        @confirm="settleLeave(true)" @cancel="settleLeave(false)"
      />
      <MobileConfirmDialog
        v-model="outsideReasonOpen" title="围栏外打卡确认"
        :message="'当前距' + title + '地约 ' + outsideDistance + ' 米。继续打卡需填写原因。'"
        confirm-text="确认打卡" :destructive="false" keep-open-on-confirm
        @confirm="submitOutsideReason" @cancel="settleOutsideReason()"
      >
        <MobileField v-model="outsideReason" field="cargo-outside-reason" label="打卡原因"
          placeholder="例如：园区入口封闭，在指定临时作业区" :error="outsideReasonError"
          :maxlength="180" :multiline-min-height="76" multiline required no-bottom-space
          @update:model-value="outsideReasonError = ''"
        />
      </MobileConfirmDialog>
    </MobileWorkspace>
  </wd-config-provider>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

@use '@mobile-core/styles/form';
.cargo-checkin { display: flex; flex-wrap: wrap; min-width: 0; align-items: center; @include native-layout.gap(var(--mobile-space-2)); }
.cargo-checkin__icon {
  width: 40px;
  height: 40px;
  border-radius: var(--mobile-control-radius);
  color: var(--mobile-workspace-accent);
  background: var(--tms-primary-soft);
}
.cargo-checkin__icon--done { color: var(--tms-green-strong); background: var(--tms-green-soft); }
.cargo-checkin__heading { flex: 1 1 auto; min-width: 0; @include native-layout.grid-flow; @include native-layout.gap(2px); }
.cargo-checkin__address { color: var(--mobile-workspace-ink); font-size: var(--mobile-type-body); line-height: 1.45; overflow-wrap: anywhere; }
.cargo-checkin__detail,
.cargo-policy { @include native-layout.grid-flow; @include native-layout.gap(8px); }
.cargo-checkin__facts { display: flex; flex-wrap: wrap; @include native-layout.gap(10px 20px); font-size: var(--mobile-type-name); font-weight: 650; font-variant-numeric: tabular-nums; }
.cargo-checkin__fact { @include native-layout.grid-flow; @include native-layout.gap(2px); }
.cargo-checkin__fact-value { color: var(--mobile-workspace-ink, #172033); }
.cargo-checkin__facts .driver-copy { font-weight: 400; }
.cargo-policy, .cargo-ocr { padding-top: 10px; border-top: 1px solid var(--mobile-workspace-line); }
.cargo-policy__title, .cargo-ocr__title { font-size: var(--mobile-type-name); font-weight: 700; }
.cargo-locked { --mobile-inline-pair-gap: 8px; --mobile-inline-pair-leading: 1.55; display: flex; }
.cargo-weight-grid { @include form.field-grid; }
.cargo-weight-warning { color: var(--tms-orange-strong); font-size: var(--mobile-type-label); line-height: 1.5; overflow-wrap: anywhere; }
.cargo-ocr { @include native-layout.grid-flow; @include native-layout.gap(8px); }
.cargo-ocr__raw {
  display: block;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--tms-surface-soft);
  color: var(--mobile-workspace-ink);
  font-size: var(--mobile-type-label);
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* #ifdef APP && VUE3-VAPOR */
/* #ifndef APP-HARMONY */
.cargo-checkin__fact { margin-right: 16px; margin-bottom: 6px; }
/* #endif */
/* #ifdef APP-HARMONY */
.cargo-checkin__title { margin-bottom: 2px; }
.cargo-checkin__heading { min-height: 44px; }
.cargo-policy { margin: 12px 0; }
.cargo-policy__title { color: var(--mobile-workspace-ink, #172033); line-height: 1.4; }
.cargo-checkin__fact { margin-right: 20px; }
.cargo-checkin__fact-value { font-size: var(--mobile-type-name, 14px); font-weight: 650; }
.cargo-locked__icon { height: 20px; }
.cargo-locked__copy { flex: 1; margin-left: 8px; color: var(--mobile-workspace-muted, #566174); font-size: 13px; line-height: 1.55; }
/* #endif */
/* #endif */

/* #ifdef APP && VUE3-VAPOR */
.cargo-checkin__heading { flex: 1; margin-left: 8px; }
.cargo-checkin__address, .cargo-checkin__detail { margin-top: 12px; }
.cargo-checkin__facts { margin-top: 8px; }
.cargo-checkin__fact-value { margin-top: 2px; }
.cargo-ocr__title, .cargo-policy__title { margin-bottom: 8px; }
/* #endif */
</style>
