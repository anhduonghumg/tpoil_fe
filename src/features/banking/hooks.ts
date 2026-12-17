import { loadReceiptPages, lookupReceiptBatches } from "./lib/receiptBatch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BankingApi } from "./api";
import type { IncomingOtherLink, IncomingOtherTarget } from "./types";
import type {
  BankTransactionItem,
  BankTransactionListQuery,
  CommitBankImportPayload,
  ConfirmBankTransactionPayload,
  CreateManualBankTransactionPayload,
  GeneralPaymentRequest,
  GeneralPaymentReconciliationQueueItem,
  GeneralPaymentReconciliation,
  Paged,
  PreviewBankImportPayload,
  PaymentMatch,
  CashLedger,
  CashPositionOverview,
  PaymentPlanRequest,
  SavePaymentPlanPayload,
} from "./types";
import { apiCall } from "../../shared/lib/api";
import { extractApiError } from "../../shared/lib/httpError";
import { notify } from "../../shared/lib/notification";
import { APP_BOOTSTRAP_QUERY_KEY } from "../app/hooks";

export const bankingKeys = {
  all: ["banking"] as const,
  transactions: (query: BankTransactionListQuery) =>
    ["banking", "transactions", query] as const,
  transactionDetail: (id?: string) =>
    ["banking", "transaction-detail", id] as const,
  suggestions: (id?: string) =>
    ["banking", "transaction-suggestions", id] as const,
  templates: (bankCode?: string) =>
    ["banking", "templates", bankCode || "all"] as const,
  importDetail: (id?: string) => ["banking", "import-detail", id] as const,
  termPaymentPendingRequests: () => ["banking", "term-payment-pending-requests"] as const,
  termPaymentBatches: (query?: Record<string, unknown>) =>
    ["banking", "term-payment-batches", query || {}] as const,
  termPaymentBatchDetail: (id?: string) =>
    ["banking", "term-payment-batch-detail", id] as const,
  generalPaymentRequests: () => ["banking", "general-payment-requests"] as const,
  paymentPlanRequests: () => ["banking", "payment-plan-requests"] as const,
  generalPaymentReconciliationQueue: () => ["banking", "general-payment-reconciliation-queue"] as const,
  recentGeneralPaymentReconciliations: () => ["banking", "recent-general-payment-reconciliations"] as const,
  paymentQueue: () => ["banking", "payment-queue"] as const,
  outgoingQueue: (query: Record<string, unknown>) => ["banking", "outgoing-queue", query] as const,
  outgoingDone: (query: Record<string, unknown>) => ["banking", "outgoing-done", query] as const,
};

export function useGeneralPaymentRequests() {
  return useQuery<GeneralPaymentRequest[]>({
    queryKey: bankingKeys.generalPaymentRequests(),
    queryFn: () => BankingApi.listGeneralPaymentRequests(),
  });
}

export function useCreateGeneralPaymentRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) => BankingApi.createGeneralPaymentRequest(data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: bankingKeys.generalPaymentRequests() });
      qc.invalidateQueries({ queryKey: bankingKeys.paymentQueue() });
    },
  });
}

export function useGeneralPaymentRequestAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, data = {} }: { id: string; action: "approve" | "reject" | "bankVerify" | "bankReturn" | "resubmit"; data?: Record<string, unknown> }) =>
      BankingApi.generalPaymentRequestAction(id, action, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: bankingKeys.generalPaymentRequests() });
      qc.invalidateQueries({ queryKey: bankingKeys.paymentQueue() });
    },
  });
}

export function useRecordGeneralPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => BankingApi.recordGeneralPayment(id, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: bankingKeys.generalPaymentRequests() });
      qc.invalidateQueries({ queryKey: bankingKeys.paymentQueue() });
    },
  });
}

export function useGeneralPaymentReconciliationQueue() {
  return useQuery<GeneralPaymentReconciliationQueueItem[]>({
    queryKey: bankingKeys.generalPaymentReconciliationQueue(),
    queryFn: () => BankingApi.getGeneralPaymentReconciliationQueue(),
  });
}

export function useReconcileGeneralPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ bankTransactionId, paymentId }: { bankTransactionId: string; paymentId: string }) =>
      BankingApi.reconcileGeneralPayment(bankTransactionId, paymentId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: bankingKeys.generalPaymentReconciliationQueue() });
      qc.invalidateQueries({ queryKey: ["banking", "transactions"] });
      qc.invalidateQueries({ queryKey: bankingKeys.generalPaymentRequests() });
    },
  });
}

export function useRecentGeneralPaymentReconciliations() {
  return useQuery<GeneralPaymentReconciliation[]>({
    queryKey: bankingKeys.recentGeneralPaymentReconciliations(),
    queryFn: () => BankingApi.getRecentGeneralPaymentReconciliations(),
  });
}

export function useReverseGeneralPaymentReconciliation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ reconciliationId, reason }: { reconciliationId: string; reason: string }) =>
      BankingApi.reverseGeneralPaymentReconciliation(reconciliationId, reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: bankingKeys.generalPaymentReconciliationQueue() });
      qc.invalidateQueries({ queryKey: bankingKeys.recentGeneralPaymentReconciliations() });
      qc.invalidateQueries({ queryKey: ["banking", "transactions"] });
    },
  });
}

export function useBankTransactions(query: BankTransactionListQuery) {
  return useQuery<Paged<BankTransactionItem>>({
    queryKey: bankingKeys.transactions(query),
    queryFn: () => BankingApi.listTransactions(query),
  });
}

/** Incoming receipts need the whole filtered queue for grouping and bulk selection. */
export function useIncomingBankTransactions(query: Omit<BankTransactionListQuery, "page" | "pageSize">) {
  return useQuery<Paged<BankTransactionItem>>({
    queryKey: ["banking", "incoming-receipts", query],
    queryFn: () => loadReceiptPages((page) => BankingApi.listTransactions({ ...query, page, pageSize: 300 })),
  });
}

/** Đề xuất đối tượng cho các dòng sao kê đang hiện; khóa theo đúng danh sách id. */
export function useRecognizeBankTransactions(ids: string[]) {
  const sorted = [...ids].sort();
  return useQuery({
    queryKey: ["banking", "recognition", sorted],
    queryFn: async () => (await lookupReceiptBatches(sorted, BankingApi.recognizeTransactions)).flat(),
    enabled: sorted.length > 0,
    staleTime: 30_000,
  });
}

/** Tiền vào khác: gợi ý NCC hoàn tiền / giải ngân cho dòng chưa xử lý, nhãn khoản đã khớp cho dòng đã xử lý. */
export function useIncomingOther(ids: string[]) {
  const sorted = [...ids].sort();
  return useQuery({
    queryKey: ["banking", "incoming-other", sorted],
    queryFn: async () => {
      const batches = await lookupReceiptBatches(sorted, BankingApi.incomingOther);
      return {
        targets: [...new Map(batches.flatMap((batch) => batch.targets).map((target) => [target.key, target])).values()],
        suggestions: Object.assign({}, ...batches.map((batch) => batch.suggestions)),
        links: Object.assign({}, ...batches.map((batch) => batch.links)),
      } as Awaited<ReturnType<typeof BankingApi.incomingOther>>;
    },
    enabled: sorted.length > 0,
    staleTime: 30_000,
  });
}

/** Khớp dòng tiền vào với phiếu NCC hoàn (quyết toán TERM) hoặc đợt giải ngân; dùng API sẵn có của từng loại. */
export function useIncomingOtherMatch() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ target, transactionId }: { target: IncomingOtherTarget; transactionId: string }) =>
      target.kind === "REFUND"
        ? apiCall("purchaseTerm.recordSettlementRefund", { params: { orderId: target.purchaseOrderId, id: target.id }, data: { bankTransactionId: transactionId } })
        : BankingApi.linkPlanDisbursement(target.id, transactionId),
    onSuccess: (_result, { target }) => {
      client.invalidateQueries({ queryKey: bankingKeys.all });
      client.invalidateQueries({ queryKey: ["purchase-term"] });
      notify.success(target.kind === "REFUND" ? "Đã ghi nhận NCC hoàn tiền" : "Đã gắn tiền giải ngân vào đợt chi");
    },
    onError: (error) => notify.error(extractApiError(error).message || "Không khớp được"),
  });
}

/** Gỡ khớp tiền vào khác (ghép nhầm): phiếu hoàn / đợt giải ngân trở lại chờ tiền về. */
export function useIncomingOtherUndo() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (link: IncomingOtherLink) =>
      link.kind === "REFUND"
        ? apiCall("purchaseTerm.undoSettlementRefund", { params: { orderId: link.purchaseOrderId, id: link.targetId }, data: {} })
        : BankingApi.unlinkPlanDisbursement(link.targetId),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: bankingKeys.all });
      notify.success("Đã gỡ khớp, giao dịch về lại hàng đợi");
    },
    onError: (error) => notify.error(extractApiError(error).message || "Không gỡ được"),
  });
}

/** Bỏ qua nhiều dòng không phải công nợ: chuyển nội bộ, phí / lãi ngân hàng. */
export function useIgnoreBankTransactions() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: { ids: string[]; counterpartyType: "INTERNAL" | "OTHER"; reason?: string }) =>
      lookupReceiptBatches(payload.ids, (ids) => BankingApi.ignoreTransactions({ ...payload, ids })).then((batches) => ({
        ignoredIds: batches.flatMap((batch) => batch.ignoredIds),
        skippedIds: batches.flatMap((batch) => batch.skippedIds),
      })),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: bankingKeys.all });
      if (result.ignoredIds.length) notify.success(`Đã đánh dấu ${result.ignoredIds.length} giao dịch`);
      if (result.skippedIds.length) notify.warning(`${result.skippedIds.length} giao dịch đã phân bổ nên giữ nguyên`);
    },
  });
}

/** Dòng bị bỏ qua nhầm (tưởng nội bộ / phí): đưa lại về hàng đợi. */
export function useRestoreBankTransaction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => BankingApi.restoreTransaction(id),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: bankingKeys.all });
      notify.success("Đã khôi phục giao dịch về hàng đợi");
    },
  });
}

/**
 * Ghép một dòng tiền ra với hồ sơ chi đã tìm thấy theo mã đơn: lần chi Mua TM đã ghi nhận,
 * đề nghị Mua TM chưa ghi nhận (ghi nhận luôn từ sao kê), hoặc dòng bảng kê TERM.
 */
export function useApplyPaymentMatch() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ bankTransactionId, match }: { bankTransactionId: string; match: PaymentMatch }) => {
      if (match.type === "COMMERCIAL_PAYMENT") return BankingApi.reconcileCommercial(bankTransactionId, { paymentId: match.paymentId });
      if (match.type === "COMMERCIAL_REQUEST") return BankingApi.recordCommercialFromStatement(bankTransactionId, { paymentRequestId: match.paymentRequestId });
      return BankingApi.matchTermPaymentBatchItem(match.batchId, match.itemId, { bankTransactionId });
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: bankingKeys.all });
      // Ghi nhận chi Mua TM đổi trạng thái đề nghị bên màn Chi tiền / Mua hàng.
      client.invalidateQueries({ queryKey: ["commercial-lots"] });
    },
  });
}

export function useBankTransactionDetail(id?: string, enabled = true) {
  return useQuery({
    queryKey: bankingKeys.transactionDetail(id),
    queryFn: () => BankingApi.getTransactionDetail(id!),
    enabled: !!id && enabled,
  });
}

export function useBankTransactionSuggestions(id?: string, enabled = true) {
  return useQuery({
    queryKey: bankingKeys.suggestions(id),
    queryFn: () => BankingApi.getSuggestions(id!),
    enabled: !!id && enabled,
  });
}

export function useBankTemplates(bankCode?: string) {
  return useQuery({
    queryKey: bankingKeys.templates(bankCode),
    queryFn: () => BankingApi.listTemplates(bankCode),
  });
}

export function useImportDetail(id?: string, enabled = true) {
  return useQuery({
    queryKey: bankingKeys.importDetail(id),
    queryFn: () => BankingApi.getImportDetail(id!),
    enabled: !!id && enabled,
  });
}

export function usePreviewBankImport() {
  return useMutation({
    mutationFn: (payload: PreviewBankImportPayload) =>
      BankingApi.previewImport(payload),
  });
}

export function useCommitBankImport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CommitBankImportPayload) =>
      BankingApi.commitImport(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["banking", "transactions"] });
    },
  });
}

export function useConfirmBankTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: ConfirmBankTransactionPayload;
    }) => BankingApi.confirmTransaction(id, body),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["banking", "transactions"] });
      qc.invalidateQueries({
        queryKey: bankingKeys.transactionDetail(vars.id),
      });
      qc.invalidateQueries({
        queryKey: bankingKeys.suggestions(vars.id),
      });
    },
  });
}

/** Tiền tại ngân hàng: số dư từng tài khoản, tính ở server. */
export function useCashPosition(query: { fromDate: string; toDate: string; upcomingDays: number }) {
  return useQuery<CashPositionOverview>({
    queryKey: ["banking", "cash-position", query],
    queryFn: () => apiCall<any>("bankCashPosition.overview", { query }).then((r) => r.data?.data ?? r.data),
  });
}

/** Sổ chi tiết một tài khoản với số dư sau từng giao dịch; chỉ tải khi đã chọn tài khoản. */
export function useCashLedger(bankAccountId: string | undefined, query: { fromDate: string; toDate: string }) {
  return useQuery<CashLedger>({
    queryKey: ["banking", "cash-ledger", bankAccountId, query],
    queryFn: () => apiCall<any>("bankCashPosition.ledger", { params: { bankAccountId: bankAccountId! }, query }).then((r) => r.data?.data ?? r.data),
    enabled: Boolean(bankAccountId),
  });
}

/** Đề nghị thanh toán đơn TE/TM kèm kế hoạch thanh toán. */
export function usePaymentPlanRequests() {
  return useQuery<PaymentPlanRequest[]>({
    queryKey: bankingKeys.paymentPlanRequests(),
    queryFn: () => BankingApi.listPaymentPlanRequests(),
  });
}

function useRefreshPaymentPlans() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: bankingKeys.paymentPlanRequests() });
    qc.invalidateQueries({ queryKey: bankingKeys.termPaymentPendingRequests() });
    qc.invalidateQueries({ queryKey: bankingKeys.paymentQueue() });
    qc.invalidateQueries({ queryKey: ["commercial-lots"] });
    qc.invalidateQueries({ queryKey: ["purchaseOrders"] });
    qc.invalidateQueries({ queryKey: APP_BOOTSTRAP_QUERY_KEY });
  };
}

export function useSavePaymentPlan() {
  const refresh = useRefreshPaymentPlans();
  return useMutation({
    mutationFn: ({ requestId, data }: { requestId: string; data: SavePaymentPlanPayload }) =>
      BankingApi.savePaymentPlan(requestId, data),
    onSuccess: refresh,
    onError: (error) => notify.error(extractApiError(error).message || "Không lưu được kế hoạch thanh toán"),
  });
}

export function usePaymentPlanAction() {
  const refresh = useRefreshPaymentPlans();
  return useMutation({
    mutationFn: ({
      requestId,
      action,
      data,
    }: {
      requestId: string;
      action: "submit" | "approve" | "reject" | "revise" | "return";
      data?: { note?: string; reason?: string };
    }) => BankingApi.paymentPlanAction(requestId, action, data),
    onSuccess: refresh,
    onError: (error) => notify.error(extractApiError(error).message || "Không cập nhật được kế hoạch thanh toán"),
  });
}

/* Các thao tác lùi lại của phân hệ ngân hàng: hủy đề nghị / hồ sơ chi, xóa lần chi ghi sai, gỡ ghép và
   hủy bảng kê. Cùng một kiểu gọi (route + tham số + lý do) nên dùng chung một hook. */
export type BankingUndoRoute =
  | "paymentPlans.cancel"
  | "commercialPayments.removePayment"
  | "generalPaymentRequests.cancel"
  | "generalPaymentRequests.removePayment"
  | "banking.unmatchTermPaymentBatchItem"
  | "banking.cancelTermPaymentBatch";

export function useBankingUndo() {
  const refresh = useRefreshPaymentPlans();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ route, params, reason }: { route: BankingUndoRoute; params: Record<string, string>; reason?: string }) =>
      apiCall(route, { params, data: reason ? { reason } : {} }),
    onSuccess: () => {
      refresh();
      qc.invalidateQueries({ queryKey: bankingKeys.all });
    },
    onError: (error) => notify.error(extractApiError(error).message || "Không thực hiện được thao tác"),
  });
}

/** Gắn (hoặc gỡ khi không truyền bankTransactionId) dòng tiền vào của khoản giải ngân với một đợt. */
export function usePlanDisbursementLink() {
  const refresh = useRefreshPaymentPlans();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ lineId, bankTransactionId }: { lineId: string; bankTransactionId?: string }) =>
      bankTransactionId ? BankingApi.linkPlanDisbursement(lineId, bankTransactionId) : BankingApi.unlinkPlanDisbursement(lineId),
    onSuccess: () => {
      refresh();
      qc.invalidateQueries({ queryKey: ["banking", "transactions"] });
    },
    onError: (error) => notify.error(extractApiError(error).message || "Không cập nhật được dòng giải ngân"),
  });
}

export function useBankAccountsOptions() {
  return useQuery({
    queryKey: ["bankAccounts", "options"],
    queryFn: () =>
      apiCall<any>("bankAccounts.list").then((r) => r.data?.data ?? []),
  });
}

export function useBankTemplatesOptions(bankCode?: string) {
  return useQuery({
    queryKey: ["bankTemplates", bankCode],
    queryFn: () =>
      apiCall<any>("banking.templates", {
        query: { bankCode },
      }).then((r) => r.data?.data ?? []),
    enabled: !!bankCode,
  });
}

export function useBulkQuickMatchBankTransactions() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (ids: string[]) => {
      const results: {
        successIds: string[];
        skipped: Array<{ id: string; reason: string }>;
        failed: Array<{ id: string; reason: string }>;
      } = {
        successIds: [],
        skipped: [],
        failed: [],
      };

      for (const id of ids) {
        try {
          const res = await BankingApi.getSuggestions(id);

          const payload = res?.data ?? res;
          const txn = payload?.transaction;
          const suggestions = payload?.suggestions ?? [];

          // console.log("bulk quick match payload", { id, payload });

          if (!txn) {
            results.skipped.push({ id, reason: "Không có dữ liệu giao dịch" });
            continue;
          }

          if (txn.direction !== "OUT") {
            results.skipped.push({ id, reason: "Chỉ hỗ trợ giao dịch chi" });
            continue;
          }

          const txnRemain = Number(txn.remainingAmount ?? txn.amount ?? 0);

          if (txnRemain <= 0) {
            results.skipped.push({
              id,
              reason: "Giao dịch không còn số tiền để phân bổ",
            });
            continue;
          }

          if (!suggestions.length) {
            results.skipped.push({ id, reason: "Không có gợi ý phù hợp" });
            continue;
          }

          const best = [...suggestions].sort((a, b) => {
            if (a.matchedBy !== b.matchedBy) {
              return a.matchedBy === "DOCUMENT_CODE" ? -1 : 1;
            }
            return b.score - a.score;
          })[0];

          // console.log("bulk quick match best", { id, txn, best });

          if (!best) {
            results.skipped.push({
              id,
              reason: "Không tìm được gợi ý tốt nhất",
            });
            continue;
          }

          // hiện tại chỉ auto confirm khi có settlement thật
          if (!best.settlementId) {
            results.skipped.push({
              id,
              reason: "Gợi ý chưa có settlement để xác nhận tự động",
            });
            continue;
          }

          const settlementRemain = Number(best.remainingAmount || 0);
          const suggested = Number(best.suggestedAllocatedAmount || 0);

          const allocatedAmount =
            suggested > 0
              ? Math.min(suggested, txnRemain, settlementRemain)
              : Math.min(txnRemain, settlementRemain);

          const isSafe =
            best.score >= 80 &&
            allocatedAmount > 0 &&
            best.matchedBy === "DOCUMENT_CODE";

          if (!isSafe) {
            results.skipped.push({
              id,
              reason: `Bỏ qua do chưa đủ độ tin cậy (matchedBy=${best.matchedBy}, score=${best.score})`,
            });
            continue;
          }

          // console.log("CONFIRM", {
          //   id,
          //   settlementId: best.settlementId,
          //   allocatedAmount,
          //   score: best.score,
          // });

          await BankingApi.confirmTransaction(id, {
            allocations: [
              {
                settlementId: best.settlementId,
                allocatedAmount,
                score: best.score,
                isAuto: true,
                sortOrder: 0,
              },
            ],
          });

          results.successIds.push(id);
        } catch (e: any) {
          // console.error("bulk quick match failed", { id, error: e });
          results.failed.push({
            id,
            reason: e?.message || "Bulk match thất bại",
          });
        }
      }

      return results;
    },

    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: bankingKeys.all });

      const ok = res.successIds.length;
      const skipped = res.skipped.length;
      const failed = res.failed.length;

      if (ok > 0) {
        notify.success(`Đã khớp nhanh ${ok} giao dịch`);
      }
      if (skipped > 0) {
        notify.warning(`Bỏ qua ${skipped} giao dịch chưa đủ điều kiện`);
      }
      if (failed > 0) {
        notify.error(`Có ${failed} giao dịch khớp thất bại`);
      }

      console.log("bulk quick match result", res);
    },
  });
}

export function useDeleteBankTransaction() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => BankingApi.deleteTransaction(id),
    onSuccess: () => {
      notify.success("Xóa giao dịch thành công");
      qc.invalidateQueries({ queryKey: ["banking"] });
    },
  });
}

export function useDeleteMultipleBankTransactions() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (ids: string[]) => BankingApi.deleteMultipleTransactions(ids),
    onSuccess: (res) => {
      notify.success(`Đã xóa ${res.count} giao dịch`);
      qc.invalidateQueries({ queryKey: ["banking"] });
    },
  });
}

export function useCreateManualBankTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateManualBankTransactionPayload) =>
      BankingApi.createManualTransaction(data),
    onSuccess: () => {
      notify.success("Đã thêm giao dịch thủ công");
      qc.invalidateQueries({ queryKey: bankingKeys.all });
    },
    onError: (e: any) =>
      notify.error(e?.response?.data?.message || e?.message || "Thêm giao dịch thất bại"),
  });
}

export function useTermPaymentPendingRequests() {
  return useQuery({
    queryKey: bankingKeys.termPaymentPendingRequests(),
    queryFn: () => BankingApi.listTermPaymentPendingRequests(),
  });
}

export function useTermPaymentBatches(query?: Record<string, unknown>) {
  return useQuery({
    queryKey: bankingKeys.termPaymentBatches(query),
    queryFn: () => BankingApi.listTermPaymentBatches(query),
  });
}

export function useTermPaymentBatchDetail(id?: string) {
  return useQuery({
    queryKey: bankingKeys.termPaymentBatchDetail(id),
    queryFn: () => BankingApi.getTermPaymentBatchDetail(id!),
    enabled: !!id,
  });
}

export function useCreateTermPaymentBatch() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: BankingApi.createTermPaymentBatch,
    onSuccess: () => {
      notify.success("Đã tạo bảng kê thanh toán TERM");
      qc.invalidateQueries({ queryKey: bankingKeys.all });
      qc.invalidateQueries({ queryKey: APP_BOOTSTRAP_QUERY_KEY });
    },
  });
}

export function useSendTermPaymentBatch() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => BankingApi.sendTermPaymentBatch(id),
    onSuccess: (_, id) => {
      notify.success("Đã đánh dấu gửi bảng kê sang ngân hàng");
      qc.invalidateQueries({ queryKey: bankingKeys.all });
      qc.invalidateQueries({ queryKey: bankingKeys.termPaymentBatchDetail(id) });
      qc.invalidateQueries({ queryKey: APP_BOOTSTRAP_QUERY_KEY });
    },
  });
}

export function useMatchTermPaymentBatchItem(batchId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (payload: {
      itemId: string;
      bankTransactionId: string;
      paidAmountVnd?: number;
      status?: string;
      note?: string;
    }) =>
      BankingApi.matchTermPaymentBatchItem(batchId!, payload.itemId, {
        bankTransactionId: payload.bankTransactionId,
        paidAmountVnd: payload.paidAmountVnd,
        status: payload.status,
        note: payload.note,
      }),
    onSuccess: () => {
      notify.success("Đã khớp sao kê, chờ xác nhận thanh toán");
      qc.invalidateQueries({ queryKey: bankingKeys.all });
      qc.invalidateQueries({ queryKey: bankingKeys.termPaymentBatchDetail(batchId) });
    },
  });
}

export function useConfirmTermPaymentBatchItemPaid(batchId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (itemId: string) =>
      BankingApi.confirmTermPaymentBatchItemPaid(batchId!, itemId),
    onSuccess: () => {
      notify.success("Đã xác nhận thanh toán và thông báo sang mua hàng");
      qc.invalidateQueries({ queryKey: bankingKeys.all });
      qc.invalidateQueries({ queryKey: bankingKeys.termPaymentBatchDetail(batchId) });
      qc.invalidateQueries({ queryKey: APP_BOOTSTRAP_QUERY_KEY });
    },
  });
}

/* ---------------- Chi tiền + khớp tiền ra (màn mới) ---------------- */

/** Hàng đợi chi tiền gộp mọi nguồn, mỗi dòng một đợt chi. */
export function usePaymentQueue() {
  return useQuery({
    queryKey: bankingKeys.paymentQueue(),
    queryFn: () => BankingApi.paymentQueue(),
  });
}

export function useOutgoingQueue(query: { bankAccountId?: string; keyword?: string; importId?: string; fromDate?: string; toDate?: string }) {
  return useQuery({
    queryKey: bankingKeys.outgoingQueue(query),
    queryFn: () => BankingApi.outgoingQueue(query),
  });
}

export function useOutgoingDone(query: { bankAccountId?: string; keyword?: string; importId?: string; fromDate?: string; toDate?: string; page: number; pageSize: number }, enabled = true) {
  return useQuery({
    queryKey: bankingKeys.outgoingDone(query),
    queryFn: () => BankingApi.outgoingDone(query),
    enabled,
  });
}

export function useOutgoingTargets(transactionId: string | undefined, keyword: string) {
  return useQuery({
    queryKey: ["banking", "outgoing-targets", transactionId, keyword],
    queryFn: () => BankingApi.outgoingTargets(transactionId!, keyword || undefined),
    enabled: Boolean(transactionId),
  });
}

export function useOutgoingForTarget(keys: string[] | undefined) {
  return useQuery({
    queryKey: ["banking", "outgoing-for-target", keys],
    queryFn: () => BankingApi.outgoingForTarget(keys!),
    enabled: Boolean(keys?.length),
  });
}

/** Sau khi khớp / đảo khớp: làm mới toàn bộ dữ liệu ngân hàng và các màn mua hàng đọc trạng thái chi. */
function useRefreshAfterMatch() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: bankingKeys.all });
    qc.invalidateQueries({ queryKey: ["commercial-lots"] });
    qc.invalidateQueries({ queryKey: ["purchaseOrders"] });
    qc.invalidateQueries({ queryKey: APP_BOOTSTRAP_QUERY_KEY });
  };
}

export function useOutgoingMatch() {
  const refresh = useRefreshAfterMatch();
  return useMutation({
    mutationFn: ({ transactionId, targets, feeVnd, note }: { transactionId: string; targets: { key: string; amountVnd?: number }[]; feeVnd?: number; note?: string }) =>
      BankingApi.outgoingMatch(transactionId, { targets, feeVnd, note }),
    onSuccess: refresh,
    onError: (error) => {
      refresh();
      notify.error(extractApiError(error).message || "Không khớp được giao dịch");
    },
  });
}

export function useOutgoingAutoMatch() {
  const refresh = useRefreshAfterMatch();
  return useMutation({
    mutationFn: (transactionIds: string[]) => BankingApi.outgoingAutoMatch(transactionIds),
    onSuccess: refresh,
    onError: (error) => notify.error(extractApiError(error).message || "Không khớp được giao dịch"),
  });
}

export function useOutgoingUnmatch() {
  const refresh = useRefreshAfterMatch();
  return useMutation({
    mutationFn: ({ transactionId, reason }: { transactionId: string; reason: string }) => BankingApi.outgoingUnmatch(transactionId, reason),
    onSuccess: refresh,
    onError: (error) => notify.error(extractApiError(error).message || "Không đảo khớp được"),
  });
}
