<script setup lang="ts">
import { showMobileNotice } from "@mobile-core/mobile-notice";
import MobileWorkspace from '@mobile-core/components/MobileWorkspace.vue'
import MobileEmptyState from '@mobile-core/components/MobileEmptyState.vue'
import { computed, ref } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";
import { usePullDownRefresh } from "@mobile-core/pull-down-refresh";
import { getDriverExpenseContext } from "@/api/expense";
import { getUserFacingErrorMessage } from "@/api/supabase";
import type {
  DriverExpenseContext,
  DriverExpenseRecord,
} from "@/api/types";
import MobileLoadingStatus from "@mobile-core/components/MobileLoadingStatus.vue";
import MobileIcon from "@mobile-core/components/MobileIcon.vue";
import TmsPageSkeleton from "@mobile-core/components/TmsPageSkeleton.vue";
import MobileLoadError from "@mobile-core/components/MobileLoadError.vue";
import MobileAction from "@mobile-core/components/MobileAction.vue";
import MobileInlineLabel from "@mobile-core/components/MobileInlineLabel.vue";
import MobileEvidence from "@mobile-core/components/MobileEvidence.vue";
import MobileRoute from "@mobile-core/components/MobileRoute.vue";
import MobileStatusTag from "@mobile-core/components/MobileStatusTag.vue";
import MobileTopBar from "@mobile-core/components/MobileTopBar.vue";
import WaybillExpenseSheet from "@/components/business/WaybillExpenseSheet.vue";
import { usePageTheme } from "@/composables/usePageTheme";
import { useAuthStore } from "@/stores/auth";
import { formatDateTime, formatMoney } from "@/utils/format";
import { getExpenseAuditStatus } from "@/utils/expense-status";

const { theme, themeName, screenClass } = usePageTheme();
const auth = useAuthStore();
const id = ref("");
const context = ref<DriverExpenseContext>();
const loading = ref(false);
const error = ref("");
const sheetVisible = ref(false);
const editingRecord = ref<DriverExpenseRecord | null>(null);
const shouldAutoCreate = ref(false);
const submitted = ref<{ costId: string; previous: DriverExpenseRecord | null }>();

const records = computed(() => context.value?.records || []);
const stats = computed(
  () =>
    context.value?.stats || {
      reportCount: 0,
      totalAmount: 0,
      pendingCount: 0,
      approvedAmount: 0,
    },
);


onLoad((query) => {
  id.value = String(query?.id || "");
  shouldAutoCreate.value = String(query?.create || "") === "1";
});

onShow(() => {
  if (!sheetVisible.value) void load();
});
usePullDownRefresh(load, () => !sheetVisible.value && !loading.value);

async function load() {
  if (!id.value) {
    error.value = "缺少运单参数，请从运单详情重新进入";
    return;
  }
  if (loading.value) return;
  loading.value = true;
  error.value = "";
  try {
    auth.hydrate();
    const result = await auth.withFreshAccess((token) =>
      getDriverExpenseContext(token, id.value),
    );
    if (!result?.waybill?.id || !Array.isArray(result.records) || !Array.isArray(result.expenseItems)) {
      error.value = "费用信息不完整，请重新加载。";
      return;
    }
    const receipt = submitted.value;
    if (receipt) {
      const { costId, previous } = receipt;
      const record = result.records.find((item) => item.id === costId);
      if (!record || (previous && record.auditStatus === "rejected" && record.submittedAt === previous.submittedAt)) return;
      submitted.value = undefined;
    }
    context.value = result;
    if (receipt) {
      showMobileNotice({ title: receipt.previous ? "已重新提交审批" : "费用已提交审批", icon: "success" });
    }
    if (shouldAutoCreate.value) {
      shouldAutoCreate.value = false;
      openCreate();
    }
  } catch (requestError) {
    error.value = getUserFacingErrorMessage(
      requestError,
      "费用信息加载失败，请稍后重试",
    );
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  if (!context.value?.canReport) {
    showMobileNotice({ title: "当前运单状态不允许上报费用", icon: "none" });
    return;
  }
  if (!context.value.expenseItems.length) {
    showMobileNotice({ title: "暂无可用费用项目，请联系管理员", icon: "none" });
    return;
  }
  editingRecord.value = null;
  sheetVisible.value = true;
}

function openEdit(record: DriverExpenseRecord) {
  if (record.auditStatus !== "rejected") return;
  editingRecord.value = record;
  sheetVisible.value = true;
}


async function handleSuccess(costId: string) {
  submitted.value = { costId, previous: editingRecord.value };
  await load();
}
</script>

<template>
  <wd-config-provider :theme="themeName">
    <MobileWorkspace :workbench-preset="theme.preset" :container-class="['mobile-compact', 'page driver-page expense-page mobile-workspace--sticky-dock', themeName, screenClass]">
      <MobileTopBar title="费用上报" capsule="always" show-back />
      <view v-if="submitted && !loading" class="driver-content" role="main">
        <MobileLoadError
          title="费用已提交审批"
          message="费用记录正在同步，请重新加载查看审批状态。"
          retry-text="重新加载"
          @retry="load"
        />
      </view>
      <TmsPageSkeleton
        v-else-if="submitted || !context"
        :label="submitted ? '费用已提交审批，正在同步记录…' : '正在同步费用项目与审批记录…'"
        :error="error"
        @retry="load"
      />

      <view
        v-else-if="context"
        class="driver-content driver-content--docked expense-page__content"
        role="main"
      >
        <MobileLoadError v-if="error" inline title="费用记录刷新失败" message="当前显示上次同步的记录。" @retry="load" />
        <MobileLoadingStatus v-else-if="loading" label="正在更新费用记录…" />
        <view class="driver-card driver-stack" aria-labelledby="expense-total-title">
          <view class="driver-heading expense-identity">
            <text class="expense-waybill-number" translate="no">{{ context.waybill.waybillNo }}</text>
            <MobileStatusTag :label="context.canReport ? '可上报' : '暂不可上报'" :tone="context.canReport ? 'green' : 'gray'" hide-dot />
          </view>
          <MobileRoute :origin="context.waybill.originCity || '—'" :destination="context.waybill.destinationCity || '—'" />
          <text v-if="!context.canReport" class="driver-copy">当前运单尚未接受或已经取消，暂不能上报费用。</text>
          <view class="driver-heading expense-total">
            <view class="expense-total__copy">
              <MobileInlineLabel id="expense-total-title" class="driver-copy" role="heading" aria-level="2" icon="expense" label="累计上报" />
              <text class="expense-total__amount">{{ formatMoney(stats.totalAmount) }}</text>
            </view>
            <text class="driver-copy">{{ stats.reportCount }} 笔记录</text>
          </view>
          <view class="expense-totals">
            <view class="expense-totals__cell">
              <text class="driver-copy">审批中</text>
              <text class="expense-totals__value">{{ stats.pendingCount }} 笔</text>
            </view>
            <view class="expense-totals__cell">
              <text class="driver-copy">已通过</text>
              <text class="expense-totals__value">{{ formatMoney(stats.approvedAmount) }}</text>
            </view>
          </view>
        </view>

        <view class="driver-stack">
          <text class="mobile-group-title" role="heading" aria-level="2">费用上报记录</text>
          <view v-if="records.length" class="expense-records driver-stack">
            <view v-for="record in records" :key="record.id" class="expense-record driver-card driver-stack">
              <view class="driver-heading expense-identity">
                <view class="expense-record__name">
                  <text v-if="record.expenseParentName" class="driver-copy">{{ record.expenseParentName }}</text>
                  <text class="section-title expense-record__title" role="heading" aria-level="3">{{ record.expenseItemName }}</text>
                </view>
                <MobileStatusTag :label="getExpenseAuditStatus(record.auditStatus).label" :tone="getExpenseAuditStatus(record.auditStatus).tone" hide-dot />
              </view>
              <view class="driver-heading expense-record__amount-row">
                <text class="expense-record__amount">{{ formatMoney(record.amount) }}</text>
                <text class="driver-copy">发生于 {{ record.occurredOn }}</text>
              </view>
              <text v-if="record.costNo" class="driver-copy expense-record__number" translate="no">单号 {{ record.costNo }}</text>
              <view v-if="record.reviewRemark" class="expense-record__review mobile-inline-pair mobile-inline-pair--start" :class="{ 'expense-record__review--rejected': record.auditStatus === 'rejected' }">
                <view class="mobile-inline-pair__icon" aria-hidden="true">
                  <MobileIcon :name="record.auditStatus === 'rejected' ? 'warning' : 'info'" size="16px" />
                </view>
                <text class="expense-record__review-copy" :class="{ 'expense-record__review-copy--rejected': record.auditStatus === 'rejected' }">{{ record.reviewRemark }}</text>
              </view>
              <MobileAction
                v-if="record.auditStatus === 'rejected'"
                class="driver-inline expense-record__retry" :disabled="loading || !!error"
                @click="openEdit(record)"
              >修改并重新提交</MobileAction>
              <view v-if="record.attachments.length" class="expense-record__proofs">
                <MobileEvidence
                  :images="record.attachments"
                  label="费用凭证"
                  readonly
                />
              </view>
              <text v-if="record.submittedAt || record.createTime" class="driver-copy">提交于 {{ formatDateTime(record.submittedAt || record.createTime) }}</text>
            </view>
          </view>
          <MobileEmptyState v-else class="driver-card" icon="document" title="暂无费用上报" description="垫付费用后，可上传票据并提交审批。" />
        </view>
      </view>

      <view v-if="context?.canReport && !submitted" class="mobile-dock mobile-dock--sticky expense-footer" aria-label="费用上报操作">
        <MobileAction class="mobile-dock__action tms-primary-action" :disabled="loading || !!error" @click="openCreate">
          <MobileInlineLabel icon="add" label-tone="on-accent" label="新增费用" :icon-size="18" />
        </MobileAction>
      </view>

      <WaybillExpenseSheet
        v-model="sheetVisible"
        :waybill="context?.waybill || null"
        :expense-items="context?.expenseItems || []"
        :record="editingRecord"
        @success="handleSuccess"
      />
    </MobileWorkspace>
  </wd-config-provider>
</template>

<style scoped lang="scss">
@use '@mobile-core/styles/native-layout.scss' as native-layout;

.expense-waybill-number { min-width: 0; overflow-wrap: anywhere; color: var(--mobile-workspace-muted); font-size: var(--mobile-type-name); font-weight: 650; }
.expense-identity { flex-wrap: wrap; @include native-layout.gap(6px); }
.expense-total { flex-wrap: wrap; padding-top: 12px; border-top: 1px solid var(--mobile-workspace-line); }
.expense-total__copy { min-width: 0; }
/* #ifdef H5 */
/* Avoid the platform font's implicit inline line box above the amount. */
.expense-total__copy { display: grid; }
.expense-totals__value { line-height: 1.5; }
/* #endif */
.expense-total__amount {
  display: block;
  margin-top: 4px;
  color: var(--mobile-workspace-accent);
  font-size: var(--mobile-type-display, var(--mobile-type-value));
  font-weight: 750;
  line-height: 1.15;

/* #ifndef APP && VUE3-VAPOR */
letter-spacing: -.025em;
/* #endif */

/* #ifdef APP && VUE3-VAPOR */
letter-spacing: -0.6px;
/* #endif */

  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.expense-totals {
  @include native-layout.grid-flow(row);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 7em), 1fr));
  @include native-layout.gap(12px);
  padding-top: 12px;
  border-top: 1px solid var(--mobile-workspace-line);
}
.expense-totals__cell, .expense-record__name { min-width: 0; @include native-layout.grid-flow; @include native-layout.gap(3px); }
.expense-totals__value { color: var(--mobile-workspace-ink, #172033); font-weight: 700; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.expense-record__amount-row { flex-wrap: wrap; }
.expense-record__amount { min-width: 0; color: var(--mobile-workspace-ink, #172033); font-size: var(--mobile-type-title); font-weight: 750; line-height: 1.15; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.expense-record__number { overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.expense-record__review {
  --mobile-inline-pair-gap: 8px;
  --mobile-inline-pair-leading: 1.45;
  padding: 9px 10px;
  border-radius: 9px;
  color: var(--tms-info);
  background: var(--tms-info-soft);
  font-size: var(--mobile-type-label);
  overflow-wrap: anywhere;
}
.expense-record__review--rejected { color: var(--tms-red-strong); background: var(--tms-red-soft); }
.expense-record__review-copy { color: var(--tms-info, #315ea8); }
.expense-record__review-copy--rejected { color: var(--tms-red-strong, #c52228); }
.expense-record__retry { justify-self: start; }

/* #ifdef APP && VUE3-VAPOR */
.expense-totals__cell { flex: 1; }
.expense-totals__value { margin-top: 3px; }
/* #endif */

/* #ifdef APP && VUE3-VAPOR */
.expense-waybill-number { margin-right: 6px; }
.expense-identity { margin-bottom: 12px; }
.expense-record__title { margin-bottom: 0; }
.expense-total, .expense-totals, .expense-record__number,
.expense-record__proofs, .expense-record__review { margin-top: 12px; }
.expense-total__amount { font-size: var(--mobile-type-display, 26px); }
.expense-records { margin-top: 16px; }
/* #endif */
</style>
