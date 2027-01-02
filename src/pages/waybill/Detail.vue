<script setup lang="ts">
import { showMobileNotice } from "@mobile-core/mobile-notice";
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import { computed, nextTick, ref, watch } from "vue";
import { onHide, onLoad, onPageScroll, onShow, onUnload } from "@dcloudio/uni-app";
import { createLatestRequest } from "@mobile-core/latest-request";
import { ApiRequestError, getUserFacingErrorMessage } from "@/api/supabase";
import { getDriverExpenseContext } from "@/api/operations/expense";
import {
  checkInCargoOperation,
  getCargoOperationContext,
  getWaybillExecutionContext,
} from "@/api/operations/waybill";
import type {
  CargoOperationType,
  DriverExpenseRecord,
  Waybill,
  WaybillExecutionContext,
} from "@/api/types";
import MobileIcon from "@mobile-core/components/MobileIcon.vue";
import TmsProgress from "@/components/business/layout/TmsProgress/index.vue";
import TmsRouteCard from "@/components/business/route/TmsRouteCard/index.vue";
import MobileAction from "@mobile-core/components/MobileAction.vue";
import MobileInlineLabel from "@mobile-core/components/MobileInlineLabel.vue";
import MobileConfirmDialog from "@mobile-core/components/MobileConfirmDialog.vue";
import MobileEvidence from "@mobile-core/components/MobileEvidence.vue";
import MobileField from "@mobile-core/components/MobileField.vue";
import MobileLoadError from "@mobile-core/components/MobileLoadError.vue";
import MobileSectionHeading from "@mobile-core/components/MobileSectionHeading.vue";
import MobileSegmented from "@mobile-core/components/MobileSegmented.vue";
import MobileTopBar from "@mobile-core/components/MobileTopBar.vue";
import MobilePageSkeleton from "@mobile-core/components/MobilePageSkeleton.vue";
import type { MobileIconName } from "@mobile-core/icons";
// #ifdef H5
import { revealControl } from "@mobile-core/form-focus";
// #endif
import WaybillTrackingTimeline from "@/components/business/waybill/WaybillTrackingTimeline/index.vue";
import WaybillTrajectoryPanel from "@/components/business/waybill/WaybillTrajectoryPanel/index.vue";
import WaybillSignatureSheet from "@/components/business/waybill/WaybillSignatureSheet/index.vue";
import { usePageTheme } from "@/composables/usePageTheme";
import { useDictionaryStore } from "@/stores/dictionary";
import { useAuthStore } from "@/stores/auth";
import { useWaybillStore } from "@/stores/waybill";
import { canReportWaybillExpense } from "@/utils/expense/expense-status";
// #ifdef APP && VUE3-VAPOR
import { getEstimatedDurationMin } from "@/utils/map/route";
// #endif
import {
  formatDateTime,
  formatMoney,
  formatTon,
  maskPhone,
} from "@/utils/format";
import {
  calculateDistanceMeters,
  getCurrentGcj02Location,
} from "@/utils/map/location";

const { theme, themeName, screenClass } = usePageTheme();
const waybill = useWaybillStore();
const auth = useAuthStore();
const dictionary = useDictionaryStore();
const id = ref("");
type DetailAction = "accept" | "cancel";
type DetailTab = "tracking" | "trajectory";
const activeAction = ref<DetailAction | "">("");
const activeDetailTab = ref<DetailTab>("tracking");
const detailTabOptions: Array<{ value: DetailTab; label: string }> = [
  { value: "tracking", label: "运单跟踪" },
  { value: "trajectory", label: "轨迹定位" },
];
const detailLoading = ref(true);
// 同一运单再次进入时，先等本页请求返回，避免用上次缓存的节点挂载操作区。
const detailReady = ref(false);
const detailError = ref("");
const executionContext = ref<WaybillExecutionContext>();
const signatureVisible = ref(false);
const completionPromptVisible = ref(false);
const cancellationVisible = ref(false);
const cancellationReason = ref("");
const cancellationChecked = ref(false);
const cancellationError = ref("");
const submittedAction = ref<{ id: string; action: DetailAction }>();
const readbackCopy = {
  accept: { title: "已接受任务", message: "详情暂未同步，请重新加载。" },
  cancel: { title: "取消状态待同步", message: "取消已提交，运单状态暂未同步，请重新加载。" },
};
const expenseRecords = ref<DriverExpenseRecord[]>([]);
const trackingWarning = ref("");
const requests = createLatestRequest();
let visible = false;
let scrollTop = 0;
let detailReturn: { id: string; status: Waybill["status"]; session: number; top: number; readOnly: boolean; atEnd?: boolean } | undefined;

const currentSubmission = computed(() => submittedAction.value?.id === id.value ? submittedAction.value.action : undefined);
const readbackNotice = computed(() => currentSubmission.value ? readbackCopy[currentSubmission.value] : undefined);

function hasReadBack(item?: Waybill | null) {
  if (!item) return false;
  if (currentSubmission.value === "accept") return item.status !== "pending";
  if (currentSubmission.value === "cancel") return item.status === "cancelled";
  return true;
}

const current = computed(() => {
  if (!detailReady.value) return null;
  const item = waybill.current;
  return item?.id === id.value && hasReadBack(item) ? item : null;
});
const cancellationReasonError = computed(() =>
  cancellationChecked.value && cancellationReason.value.trim().length < 4 ? "取消原因至少填写 4 个字。" : "");
const isPending = computed(() => current.value?.status === "pending");
const isCompleted = computed(() => current.value?.status === "completed");
const hasTripSummary = computed(() => {
  // #ifdef APP && VUE3-VAPOR
  const item = current.value;
  if (item && !isCompleted.value && item.status !== "cancelled") {
    // A distance-only route also gets a duration in TmsRouteSummary.
    return getEstimatedDurationMin(item) !== undefined;
  }
  // #endif
  return false;
});
const isAccepted = computed(() => current.value?.status === "accepted");
const isLoading = computed(() => current.value?.status === "loading");
const isTransporting = computed(() => current.value?.status === "transporting");
const isUnloading = computed(() => current.value?.status === "unloading");
const isSigned = computed(() => current.value?.status === "signed");
const canReportExpense = computed(() => Boolean(current.value && canReportWaybillExpense(current.value.status)));
const needsReturnCompletion = computed(() =>
  Boolean(
    executionContext.value?.needsReturnCompletion &&
    executionContext.value?.canComplete,
  ),
);
const actionBusy = computed(
  () => Boolean(activeAction.value) || waybill.actionLoading,
);
const nextAction = computed<{ label: string; icon: MobileIconName; run: () => void } | null>(() => {
  if (!current.value || isPending.value || current.value.status === "cancelled") return null;
  if (isAccepted.value) return { label: "装货打卡", icon: "location", run: () => openCargoOperation("loading") };
  if (isLoading.value) return { label: "录入发车信息", icon: "vehicle", run: () => openExecutionOperation("departure") };
  if (isTransporting.value) return { label: "到达打卡", icon: "location", run: () => openCargoOperation("unloading", "arrival") };
  if (isUnloading.value) {
    if (!executionContext.value) return null;
    return executionContext.value.unloadingStatus === "completed"
      ? { label: "办理签收", icon: "success", run: () => { signatureVisible.value = true; } }
      : { label: "填写卸货信息", icon: "box", run: () => openCargoOperation("unloading") };
  }
  if (isSigned.value || needsReturnCompletion.value) {
    return {
      label: isCompleted.value ? "补录收车信息" : "录入收车信息",
      icon: "check",
      run: () => openExecutionOperation("completion"),
    };
  }
  return null;
});

function runNextAction() {
  if (actionBusy.value) return;
  nextAction.value?.run();
}

const statusHint = computed(() => {
  const item = current.value;
  if (!item) return "";
  if (item.status === "accepted") {
    return "到达装货地后请完成定位打卡和装货资料";
  }
  if (item.status === "loading") return "提货凭证已上传，请确认发车";
  if (item.status === "transporting") return "到达目的地后请确认到达";
  if (item.status === "unloading" && !executionContext.value)
    return detailLoading.value ? "正在核对卸货进度…" : "";
  if (item.status === "unloading")
    return executionContext.value?.unloadingStatus === "completed"
      ? "卸货资料已完成，请办理签收"
      : "已到达目的地，请填写卸货信息";
  if (item.status === "signed") return "签收已完成，请录入收车时间和收车里程";
  if (item.status === "completed") {
    if (needsReturnCompletion.value) return "请补录收车时间、里程和照片";
    const deliveredAt = item.completedAt || item.unloadedAt;
    return deliveredAt ? `送达时间 ${formatDateTime(deliveredAt)}` : "";
  }
  return "";
});

const proofUrls = computed(() =>
  waybill.proofs.map((item) => item.fileUrl).filter(Boolean),
);
const receiptUrls = computed(() => {
  if (!isSigned.value && !isCompleted.value) return [];
  const record = executionContext.value?.record;
  const images = [...(record?.receiptUrls || []), ...(record?.signatureUrls || [])].filter(Boolean);
  return [...new Set(images.length ? images : waybill.proofs.filter(item => item.proofType === 'receipt').map(item => item.fileUrl).filter(Boolean))];
});
const otherProofs = computed(() => proofUrls.value.filter(url => !receiptUrls.value.includes(url)));
const receiptEvidence = ref<InstanceType<typeof MobileEvidence>>();
const cargoRows = computed(() => {
  const item = current.value;
  if (!item) return [];
  const type = dictionary.labelAny(
    ["tmsCustomerPriceCargoType", "tmsCargoUnit"], item.cargoType, "",
  );
  return [
    { label: "货物名称", value: item.cargoName },
    { label: "货号", value: item.cargoNo || item.goodsNo || item.orderNo },
    { label: "货物类型", value: type !== item.cargoName ? type : undefined },
    { label: "货物重量", value: item.cargoWeightTon != null ? formatTon(item.cargoWeightTon) : undefined },
    { label: "货物体积", value: item.cargoVolumeM3 != null ? `${item.cargoVolumeM3} m³` : undefined },
    { label: "数量", value: item.cargoQuantity },
  ].filter(row => row.value != null && row.value !== "");
});
const stationRows = computed(() => {
  const item = current.value;
  if (!item) return [];
  return [
    {
      label: "发货站",
      schedule: item.plannedLoadTime,
      station: item.fromStationName || item.originCity,
      name: item.senderName || item.shipperName,
      phone: item.senderPhone || item.shipperPhone || "",
      address: item.senderAddress || item.shipperAddress,
    },
    {
      label: "到货站",
      schedule: item.plannedUnloadTime,
      station: item.toStationName || item.destinationCity,
      name: item.receiverName,
      phone: item.receiverPhone || "",
      address: item.receiverAddress,
    },
  ];
});

onLoad((query) => {
  id.value = String(query?.id || "");
  activeDetailTab.value = "tracking";
  executionContext.value = undefined;
  expenseRecords.value = [];
});

onPageScroll((event) => { scrollTop = event.scrollTop; });
// #ifdef H5
let pendingRestore: AbortController | undefined;
// #endif
let touchRevision = 0;
function interruptRestore() { touchRevision++; }

onShow(async () => {
  // #ifdef H5
  pendingRestore?.abort();
  // #endif
  visible = true;
  const saved = detailReturn;
  detailReturn = undefined;
  const sameTask = () => saved && saved.session === auth.sessionRevision &&
    saved.id === current.value?.id && saved.status === current.value?.status;
  // A completed waybill can still receive expenses. Only a read-only visit can reuse its data.
  const retained = saved?.readOnly && sameTask() && isCompleted.value && !detailLoading.value && !detailError.value;
  // #ifndef H5
  if (retained) return;
  // #endif

  const refresh = retained ? undefined : load();
  if (!saved || saved.top <= 0) return refresh;
  const isCurrent = requests.snapshot();
  const beforeTouch = touchRevision;
  // #ifdef H5
  const pending = new AbortController();
  pendingRestore = pending;
  const cancel = () => pending.abort();
  for (const event of ["touchstart", "pointerdown", "wheel", "keydown"]) {
    document.addEventListener(event, cancel, { capture: true, passive: true, signal: pending.signal });
  }
  // #endif
  const restore = () => {
    if (beforeTouch !== touchRevision || !isCurrent() || !sameTask() || detailError.value || trackingWarning.value) return;
    // #ifdef H5
    if (!visible || pending.signal.aborted) return;
    const body = document.body;
    // Retained H5 pages can be clamped to a shorter document during navigation.
    if (retained && !saved.atEnd && body.scrollTop !== 0) return;
    body.scrollTop = saved.atEnd ? body.scrollHeight - body.clientHeight : saved.top;
    // #endif
    // #ifndef H5
    uni.pageScrollTo({ scrollTop: saved.top, duration: 0 });
    // #endif
  };
  // The expense summary and tracking requests finish after the detail is already visible.
  const unwatch = retained ? undefined : watch(current, restore, { flush: "post" });
  // #ifdef H5
  if (unwatch) pending.signal.addEventListener("abort", unwatch, { once: true });
  // #endif
  await refresh;
  await nextTick();
  // #ifdef H5
  if (!retained) restore();
  const settle = (remaining: number) => {
    if (pending.signal.aborted) return;
    restore();
    if (remaining && document.body.scrollHeight - document.body.clientHeight < saved.top) {
      requestAnimationFrame(() => settle(remaining - 1));
      return;
    }
    cancel();
  };
  requestAnimationFrame(() => requestAnimationFrame(() => settle(4)));
  // #endif
  // #ifndef H5
  unwatch?.();
  restore();
  // #endif
});
function invalidateDetail() {
  // #ifdef H5
  pendingRestore?.abort();
  // #endif
  visible = false;
  requests.invalidate();
}
onHide(invalidateDetail);
onUnload(invalidateDetail);

async function load() {
  if (!visible) return;
  const requestedId = id.value;
  if (!requestedId) {
    detailError.value = "缺少运单编号，请返回任务列表重新打开。";
    detailLoading.value = false;
    return;
  }
  const isCurrent = requests.start();
  detailReady.value = false;
  detailLoading.value = true;
  executionContext.value = undefined;
  detailError.value = "";
  try {
    trackingWarning.value = "";
    const loaded = await waybill.loadDetail(requestedId, isCurrent);
    if (!isCurrent()) return;
    detailReady.value = true;
    if (readbackNotice.value && !hasReadBack(loaded)) {
      detailError.value = readbackNotice.value.message;
      return;
    }
    const [executionResult, expenseResult] = await Promise.allSettled([
      auth.withFreshAccess((token) => getWaybillExecutionContext(token, requestedId)),
      auth.withFreshAccess((token) => getDriverExpenseContext(token, requestedId)),
    ]);
    if (!isCurrent()) return;
    if (executionResult.status === "fulfilled") {
      executionContext.value = executionResult.value;
    } else {
      detailError.value = getUserFacingErrorMessage(executionResult.reason, "任务节点同步失败，请重试。");
    }
    if (expenseResult.status === "fulfilled") {
      expenseRecords.value = expenseResult.value.records;
    } else {
      expenseRecords.value = [];
      trackingWarning.value = "费用上报记录暂未同步，其他运输节点仍可正常查看，请稍后刷新。";
      console.warn(
        "failed to load expense records for waybill tracking",
        expenseResult.reason,
      );
    }
    await tryAutomaticCargoCheckIn(loaded, isCurrent);
  } catch (error) {
    if (isCurrent()) {
      detailError.value = readbackNotice.value && !current.value
        ? readbackNotice.value.message
        : getUserFacingErrorMessage(error, "任务详情加载失败，请重试。");
    }
  } finally {
    if (isCurrent()) detailLoading.value = false;
  }
}

async function tryAutomaticCargoCheckIn(item: typeof current.value, isCurrent: () => boolean) {
  if (!item) return;
  const operationType: CargoOperationType | null =
    item.status === "accepted"
      ? "loading"
      : item.status === "transporting"
        ? "unloading"
        : null;
  if (!operationType) return;

  try {
    const context = await auth.withFreshAccess((token) =>
      getCargoOperationContext(token, item.id, operationType),
    );
    if (!isCurrent() || !context.geofenceEnabled || !context.autoCheckIn || context.operation)
      return;
    const operationAddress =
      operationType === "loading" ? item.shipperAddress : item.receiverAddress;
    const location = await getCurrentGcj02Location(operationAddress);
    const distance = calculateDistanceMeters(
      location,
      context.centerLongitude,
      context.centerLatitude,
    );
    if (!isCurrent() || distance === null || distance > context.radiusM) return;
    await checkInCargoOperation(
      auth.token,
      item.id,
      operationType,
      location,
      null,
      true,
    );
    if (!isCurrent()) return;
    await waybill.loadDetail(item.id, isCurrent);
    if (!isCurrent()) return;
    const execution = await auth.withFreshAccess((token) =>
      getWaybillExecutionContext(token, item.id),
    );
    if (!isCurrent()) return;
    executionContext.value = execution;
    showMobileNotice({
      title: `已自动${operationType === "loading" ? "装货" : "卸货"}打卡`,
      icon: "success",
    });
  } catch {
    // 自动定位不阻断详情页，司机仍可进入作业页手动重试。
  }
}

function callPhone(phone?: string) {
  if (!phone) {
    showMobileNotice({ title: "暂无联系电话", icon: "none" });
    return;
  }
  uni.makePhoneCall({ phoneNumber: phone });
}

async function accept() {
  const item = current.value;
  if (actionBusy.value || item?.status !== "pending") return;
  activeAction.value = "accept";
  try {
    await waybill.acceptCurrent();
    submittedAction.value = { id: item.id, action: "accept" };
    await load();
  } catch (error) {
    showMobileNotice({ title: actionErrorMessage(error, "接受任务失败，请稍后重试"), icon: "none", duration: 2600 });
  } finally {
    activeAction.value = "";
  }
}

function openCargoOperation(type: "loading" | "unloading", mode?: "arrival") {
  if (!current.value) return;
  uni.navigateTo({
    url: `/pages/waybill/CargoOperation?id=${encodeURIComponent(current.value.id)}&type=${type}${mode ? `&mode=${mode}` : ""}`,
  });
}

function openExecutionOperation(action: "departure" | "completion") {
  if (!current.value) return;
  uni.navigateTo({
    url: `/pages/waybill/ExecutionOperation?id=${encodeURIComponent(current.value.id)}&action=${action}`,
  });
}

function openExpense() {
  if (!current.value || !canReportExpense.value) return;
  visitDetailPage("expense");
}

function openWeighbridge() {
  visitDetailPage("weighbridge");
}

function visitDetailPage(page: "expense" | "weighbridge") {
  if (!current.value) return;
  // #ifdef H5
  scrollTop = document.body.scrollTop;
  // #endif
  const waybillId = encodeURIComponent(current.value.id);
  detailReturn = { id: current.value.id, status: current.value.status, session: auth.sessionRevision,
    top: scrollTop, readOnly: page === "weighbridge" };
  // #ifdef H5
  const body = document.body;
  detailReturn.atEnd = scrollTop > 0 && body.scrollHeight - body.clientHeight - scrollTop <= 1;
  // #endif
  uni.navigateTo({
    url: page === "expense" ? `/pages/waybill/Expense?id=${waybillId}&create=1` : `/pages/waybill/Weighbridge?id=${waybillId}`,
    fail: () => { detailReturn = undefined; },
  });
}

function actionErrorMessage(error: unknown, fallback: string) {
  return error instanceof ApiRequestError && error.code === "WAYBILL_STATE_CONFLICT"
    ? "运单状态已变化，请刷新后重试"
    : getUserFacingErrorMessage(error, fallback);
}

function openException() {
  uni.navigateTo({ url: `/pages/mine/Exception?id=${encodeURIComponent(id.value)}` });
}

function openCancellation() {
  if (actionBusy.value || !isAccepted.value) return;
  cancellationReason.value = "";
  cancellationChecked.value = false;
  cancellationError.value = "";
  cancellationVisible.value = true;
}

async function cancel() {
  if (actionBusy.value || !cancellationVisible.value || !isAccepted.value || !current.value) return;
  cancellationChecked.value = true;
  cancellationError.value = "";
  if (cancellationReasonError.value) {
    // #ifdef H5
    void revealControl("waybill-cancel-reason");
    // #endif
    return;
  }
  const requestedId = current.value.id;
  activeAction.value = "cancel";
  try {
    await waybill.cancelCurrent(cancellationReason.value.trim());
    submittedAction.value = { id: requestedId, action: "cancel" };
    await load();
    cancellationVisible.value = false;
    if (current.value?.status === "cancelled") showMobileNotice({ title: "已取消", icon: "success" });
  } catch (error) {
    cancellationError.value = actionErrorMessage(error, "取消失败，请稍后重试。");
  } finally {
    activeAction.value = "";
  }
}

async function handleSignatureSuccess() {
  signatureVisible.value = false;
  await load();
  if (executionContext.value?.canComplete) {
    completionPromptVisible.value = true;
  } else {
    showMobileNotice({ title: "签收成功", icon: "success" });
  }
}

const proofEvidence = ref<InstanceType<typeof MobileEvidence>>();
</script>


<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page', screenClass, current && isPending ? 'mobile-workspace--sticky-dock' : '']">
      <MobileTopBar title="运单详情" show-back capsule="always" back-fallback="/pages/waybill/index" />

      <view class="driver-content" :class="{ 'driver-content--docked': current && isPending }" role="main" @touchstart="interruptRestore">
        <template v-if="current">
          <TmsRouteCard
            :key="current.id + ':' + current.status"
            class="detail-route-card"
            :waybill="current"
            :clickable="false"
            :show-actions="canReportExpense"
            variant="detail"
          >
            <template #default>
              <MobileAction variant="link" @click="openExpense">
                <MobileInlineLabel icon="expense" label-tone="accent" label="费用上报" />
              </MobileAction>
              <MobileAction v-if="!isCompleted" variant="link" @click="openException">
                <MobileInlineLabel icon="warning" label-tone="accent" label="异常报备" />
              </MobileAction>
            </template>

            <template #operations>
              <view v-if="!!detailError || !!nextAction || isUnloading || isCompleted" class="detail-actions" :class="{ 'detail-actions--before-trip': hasTripSummary }">
                <view v-if="detailError" class="detail-sync-warning" role="alert">
                  <text class="driver-copy">{{ detailError }}</text>
                  <MobileAction variant="link" class="driver-inline" @click="load">重试</MobileAction>
                </view>
                <text v-if="statusHint" class="detail-actions__hint" role="status">{{ statusHint }}</text>
                <MobileAction
                  v-if="!!nextAction"
                  class="detail-operation tms-primary-action"
                  block tone="primary"
                  :disabled="actionBusy"
                  @click="runNextAction"
                >
                  <MobileInlineLabel control :icon="nextAction.icon" label-tone="on-accent" :label="nextAction.label" icon-size="16px" />
                </MobileAction>
                <MobileAction
                  v-else-if="isCompleted && (otherProofs.length || receiptUrls.length)"
                  class="detail-operation" variant="link" block
                  leading-icon="document" icon-size="16px" :label="receiptUrls.length ? '查看电子回单' : '查看运输单据'"
                  @click="receiptUrls.length ? receiptEvidence?.preview() : proofEvidence?.preview()"
                />
                <text v-else-if="isCompleted && !detailLoading && !detailError" class="driver-copy">暂无运输单据</text>
                <TmsProgress v-if="!isPending && current.status !== 'cancelled'" class="detail-actions__progress" :status="current.status" />
              </view>
            </template>
          </TmsRouteCard>

          <view class="mobile-group-section detail-section">
            <MobileSectionHeading title="站点与联系人" icon="person-card" />
            <view class="mobile-group">
              <view v-for="(row, index) in stationRows" :class="{ 'mobile-row--divided': index > 0 }" :key="row.label" class="mobile-row mobile-row--static detail-station">
                <view class="mobile-row__body">
                  <view class="detail-station__heading">
                    <!-- #ifdef APP && VUE3-VAPOR -->
                    <MobileInlineLabel :icon="index === 0 ? 'location' : 'flag'" :label="row.label" label-tone="ink" icon-size="16px" />
                    <!-- #endif -->
                    <!-- #ifndef APP && VUE3-VAPOR -->
                    <MobileInlineLabel :icon="index === 0 ? 'location' : 'flag'" :label="row.label" label-tone="accent" icon-size="16px" />
                    <!-- #endif -->
                    <text v-if="row.schedule" class="mobile-row__detail detail-station__time">计划 {{ formatDateTime(row.schedule) }}</text>
                  </view>
                  <text v-if="row.station" class="mobile-row__label detail-station__name">{{ row.station }}</text>
                  <text class="mobile-row__detail">{{ row.address || '地址待补充' }}</text>
                  <view v-if="row.name || row.phone" class="detail-station__contact">
                    <text class="mobile-row__detail detail-station__person">{{ [row.name, row.phone ? maskPhone(row.phone) : ''].filter(Boolean).join(' · ') }}</text>
                    <MobileAction
                      v-if="row.phone"
                      class="detail-phone" variant="link"
                      :aria-label="'拨打' + row.label + '电话'"
                      @click="callPhone(row.phone)"
                    ><MobileIcon name="phone" size="18px" tone="accent" aria-hidden="true" /></MobileAction>
                  </view>
                </view>
              </view>
            </view>
          </view>

          <view v-if="cargoRows.length" class="mobile-group-section detail-section">
            <MobileSectionHeading title="货物信息" icon="box" />
            <view class="mobile-group">
              <view v-for="(row, index) in cargoRows" :class="{ 'mobile-row--divided': index > 0 }" :key="row.label" class="mobile-row mobile-row--static detail-info-row">
                <text class="driver-copy detail-info-row__key">{{ row.label }}</text>
                <text class="detail-info-row__value">{{ row.value }}</text>
              </view>
            </view>
          </view>

          <view v-if="receiptUrls.length" class="mobile-group-section detail-section">
            <MobileSectionHeading title="电子回单" icon="receipt" />
            <view class="driver-card">
              <MobileEvidence ref="receiptEvidence" readonly :images="receiptUrls" label="电子回单与签收凭证" />
            </view>
          </view>
          <view v-if="otherProofs.length" class="mobile-group-section detail-section">
            <view class="driver-heading mobile-section-heading-row mobile-section-heading-row--compact">
              <MobileSectionHeading inline class="detail-proof-heading" title="运输单据" icon="files" />
              <text class="driver-copy">{{ otherProofs.length }} 份</text>
            </view>
            <view class="driver-card">
              <MobileEvidence ref="proofEvidence" readonly :images="otherProofs" label="运输单据" />
            </view>
          </view>
          <view v-if="!isPending && current.status !== 'cancelled'" class="mobile-group">
            <MobileAction class="mobile-row" @click="openWeighbridge">
              <view class="mobile-row__icon"><MobileIcon name="clipboard" size="20px" tone="accent" /></view>
              <view class="mobile-row__body"><text class="mobile-row__label">过磅记录</text></view>
              <MobileIcon class="mobile-row__chevron" name="chevron" size="14px" tone="muted" />
            </MobileAction>
          </view>

          <MobileSegmented surface="hybrid" single-row v-model="activeDetailTab" class="detail-view-tabs" :options="detailTabOptions" label="运单详情视图" />
          <WaybillTrackingTimeline
            v-if="activeDetailTab === 'tracking'"
            :waybill="current"
            :events="waybill.events"
            :expenses="expenseRecords"
            :sync-warning="trackingWarning"
          />
          <WaybillTrajectoryPanel v-else :waybill="current" :events="waybill.events" />

          <MobileAction v-if="isAccepted" class="detail-danger" variant="link" tone="danger"
            :disabled="actionBusy" :aria-busy="activeAction === 'cancel'" @click="openCancellation">
            <text>{{ activeAction === 'cancel' ? '正在取消…' : '取消运单' }}</text>
          </MobileAction>
        </template>

        <MobileLoadError
          v-else-if="readbackNotice && !detailLoading && detailError"
          :title="readbackNotice.title"
          :message="detailError"
          retry-text="重新加载"
          @retry="load"
        />
        <MobilePageSkeleton
          v-else
          label="正在加载任务详情…"
          :error="detailLoading ? '' : detailError || '找不到此任务，请返回任务列表重新打开。'"
          @retry="load"
        />
      </view>

      <view v-if="current && isPending" class="mobile-dock mobile-dock--sticky pending-footer" aria-label="接受运输任务">
        <view class="pending-footer__charge">
          <text class="driver-copy">本单运费</text>
          <text class="pending-footer__money">{{ formatMoney(current.freightAmount) }}</text>
        </view>
        <MobileAction
          class="mobile-dock__action tms-primary-action"
          :disabled="actionBusy" :loading="activeAction === 'accept'"
          @click="accept"
        >
          <text class="mobile-action__label">{{ activeAction === 'accept' ? '正在接受任务…' : '确认接受任务' }}</text>
        </MobileAction>
      </view>

      <WaybillSignatureSheet v-model="signatureVisible" :waybill="current" @success="handleSignatureSuccess" />
      <MobileConfirmDialog
        v-model="cancellationVisible"
        title="取消运单"
        message="请填写取消原因，再确认取消本次运输任务。"
        cancel-text="保留运单"
        confirm-text="确认取消运单" busy-text="正在取消…"
        keep-open-on-confirm
        :busy="activeAction === 'cancel'"
        @confirm="cancel"
      >
        <MobileField
          v-model="cancellationReason"
          field="waybill-cancel-reason"
          label="取消原因"
          placeholder="至少填写 4 个字"
          :maxlength="-1"
          :error="cancellationReasonError"
          :disabled="activeAction === 'cancel'"
          multiline
          required
        />
        <text v-if="cancellationError" class="detail-cancel-error" role="alert">{{ cancellationError }}</text>
      </MobileConfirmDialog>
      <MobileConfirmDialog
        v-model="completionPromptVisible"
        title="签收已完成"
        message="现在录入收车时间、里程和车辆照片，完成本次运输。"
        confirm-text="去录入"
        cancel-text="稍后处理"
        :destructive="false"
        @confirm="openExecutionOperation('completion')"
      />
    </MobileWorkspace>
  </wd-config-provider>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

.detail-actions {
  @include native-layout.grid-flow;
  min-width: 0;
  @include native-layout.gap(8px);
  padding-top: 2px;
}
.detail-actions__hint {
  font-size: var(--mobile-type-name);
  color: var(--mobile-workspace-ink);
  line-height: 1.4;
}
.detail-actions__progress { margin-top: 2px; }
/* #ifdef APP && VUE3-VAPOR */
.detail-route-card { margin-bottom: 14px; }
.detail-actions--before-trip { padding-bottom: 8px; }
.detail-actions__progress { margin-top: 10px; }
/* #endif */
.detail-sync-warning { display: flex; align-items: center; justify-content: space-between; @include native-layout.gap(8px); }
.detail-sync-warning .driver-copy { min-width: 0; }
.detail-proof-heading { flex: 1; min-width: 0; }
.detail-cancel-error { color: var(--tms-red-strong); font-size: .875rem; line-height: 1.5; }

.detail-operation { width: 100%; }
/* #ifdef APP && VUE3-VAPOR */
.detail-actions__hint { margin-bottom: 8px; }
/* #endif */

.detail-danger {
  justify-self: center;
  --mobile-action-link-color: var(--tms-red-strong);
}

.detail-info-row {
  @include native-layout.grid-flow(row);
  grid-template-columns: minmax(0, auto) minmax(0, 1fr);
  @include native-layout.gap(20px);
}
.detail-info-row__key, .detail-info-row__value { min-width: 0; }
.detail-info-row__value {
  color: var(--mobile-workspace-ink);
  font-size: var(--mobile-type-name);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  text-align: end;
}
.detail-phone.mobile-action {
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  padding: 0;
}
.detail-station__heading, .detail-station__contact {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
  @include native-layout.gap(4px 12px);
}
.detail-station__heading { flex-wrap: wrap; font-size: var(--mobile-type-name); font-weight: 600; }
.detail-station__time { font-variant-numeric: tabular-nums; font-weight: 400; }
.detail-station__person { min-width: 0; flex: 1; color: var(--mobile-workspace-ink); font-variant-numeric: tabular-nums; }
/* #ifndef APP */
.detail-section { margin-top: 8px; }
.detail-station.mobile-row { padding: 16px; }
.detail-station .mobile-row__body { gap: 6px; }
/* #endif */

.pending-footer {
  @include native-layout.grid-flow(row);
  grid-template-columns: minmax(0, auto) minmax(0, 1fr);
  align-items: center;
  @include native-layout.gap(12px);
  /* #ifndef APP */
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8em), 1fr));
  /* #endif */
}
.pending-footer__charge { @include native-layout.grid-flow; min-width: 0; @include native-layout.gap(2px); }
.pending-footer__money { font-size: var(--mobile-type-subtitle); font-weight: 700; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }

/* #ifdef APP && VUE3-VAPOR */
.detail-info-row__value { flex: 1; margin-left: 20px; }
.detail-station__heading { margin-bottom: 6px; }
.detail-section { margin-top: 8px; }
.detail-station { padding: 16px; }
.detail-station__heading { --mobile-inline-label-color: var(--mobile-workspace-ink, #172033); }
.detail-station__time { font-size: var(--mobile-type-label, 13px); line-height: 1.45; }
.detail-station__name { margin-bottom: 6px; }
.detail-station__contact { margin-top: 6px; }
.detail-phone.mobile-action { margin-left: 12px; }
.detail-view-tabs { margin-top: 8px; margin-bottom: 8px; }
.pending-footer__charge { flex: 1 1 44px; margin-right: 12px; }
.pending-footer__money { margin-top: 2px; }
.detail-sync-warning { margin-bottom: 8px; }
/* #endif */
</style>
