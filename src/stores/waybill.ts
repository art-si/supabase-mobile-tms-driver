import { UserFacingError } from "@mobile-core/user-facing-error";
import { defineStore } from "pinia";
import { ref, watch } from "vue";
import { createLatestRequest } from "@mobile-core/latest-request";
import {
  acceptAssignedWaybill,
  cancelAssignedWaybill,
  getWaybill,
  listWaybillEvents,
  listWaybillProofs,
  listWaybills,
  readWaybillPage,
  type WaybillCursor,
  type WaybillQuery,
  type WaybillStatusGroup,
} from "@/api/operations/waybill";
import type {
  Waybill,
  WaybillEvent,
  WaybillProof,
} from "@/api/types";
import { useAuthStore } from "./auth";
import { useDictionaryStore } from "./dictionary";

export const useWaybillStore = defineStore("waybill", () => {
  const auth = useAuthStore();
  const current = ref<Waybill | null>(null);
  const events = ref<WaybillEvent[]>([]);
  const proofs = ref<WaybillProof[]>([]);
  const actionLoading = ref(false);
  const detailRequests = createLatestRequest();
  const actionRequests = createLatestRequest();

  function resetDetail() {
    current.value = null;
    events.value = [];
    proofs.value = [];
  }

  // Invalidate even a fresh sign-in by the same employee, before any next request.
  watch(() => auth.sessionRevision, () => {
    detailRequests.invalidate();
    actionRequests.invalidate();
    actionLoading.value = false;
    resetDetail();
  }, { flush: "sync" });

  async function ensureSession() {
    const owner = auth.sessionRevision;
    if (!(await auth.ensureValidSession())) throw new UserFacingError("请先登录");
    if (auth.sessionRevision !== owner) throw new UserFacingError("登录状态已变更，请重试");
  }

  async function loadList(group: WaybillStatusGroup) {
    await ensureSession();
    return auth.withFreshAccess((token) => listWaybills(token, { group }));
  }

  async function loadPage(query: WaybillQuery, cursor: WaybillCursor | null, limit: number) {
    await ensureSession();
    return auth.withFreshAccess(token => readWaybillPage(token, query, cursor, limit));
  }

  async function loadHomeTask() {
    await ensureSession();
    for (const group of ["active", "pending", "all"] as const) {
      const [task] = await auth.withFreshAccess((token) => listWaybills(token, { group, limit: 1 }));
      if (task) return task;
    }
    return null;
  }

  async function loadWaybill(id: string) {
    await ensureSession();
    return auth.withFreshAccess((token) => getWaybill(token, id));
  }

  async function loadDetail(id: string, isCurrentPage: () => boolean) {
    const isLatest = detailRequests.start();
    const isCurrent = () => isLatest() && isCurrentPage();
    await ensureSession();
    if (!isCurrent()) return null;
    resetDetail();
    await useDictionaryStore().load(auth.withFreshAccess);
    if (!isCurrent()) return null;
    const detail = await auth.withFreshAccess((token) => getWaybill(token, id));
    if (!isCurrent() || !detail) return null;
    const [tracking, files] = await Promise.all([
      auth.withFreshAccess((token) => listWaybillEvents(token, id)),
      auth.withFreshAccess((token) => listWaybillProofs(token, id)),
    ]);
    if (!isCurrent()) return null;
    current.value = detail;
    events.value = tracking;
    proofs.value = files;
    return detail;
  }

  async function updateCurrent(write: (token: string, id: string) => Promise<unknown>) {
    if (actionLoading.value) throw new UserFacingError("运单正在处理，请稍候");
    const id = current.value?.id;
    if (!id) throw new UserFacingError("运单不存在");
    const active = actionRequests.start();
    actionLoading.value = true;
    try {
      await ensureSession();
      // Recheck after any token renewal. Mutations are never automatically replayed.
      await auth.withFreshAccess((token) => {
        if (!active() || current.value?.id !== id) throw new UserFacingError("运单已切换，请刷新后重试");
        return write(token, id);
      }, false);
    } finally {
      if (active()) actionLoading.value = false;
    }
  }

  return {
    current, events, proofs, actionLoading, loadList, loadPage, loadHomeTask, loadWaybill, loadDetail,
    acceptCurrent: () => updateCurrent(acceptAssignedWaybill),
    cancelCurrent: (reason: string) => updateCurrent((token, id) => cancelAssignedWaybill(token, id, reason)),
  };
});
