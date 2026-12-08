import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "../../shared/lib/http";
import { extractApiError } from "../../shared/lib/httpError";
import { notify } from "../../shared/lib/notification";
import { openPdfInNewTab } from "../../shared/lib/pdfTab";

export type SignableType = "SALES_ORDER" | "ORDER_LIST" | "CONSIGNMENT_STATEMENT" | "DEBT_RECONCILIATION" | "LOT_DELIVERY_LIST";
/** Nguồn của một bản ký: chứng từ nghiệp vụ, hoặc file người dùng tự tải lên. */
export type SigningSourceType = SignableType | "UPLOAD";
export type SigningTab = "pending" | "signed" | "cancelled";
export type SignerCertificate = { id: string; label: string; signerName: string; validTo: string; expired: boolean };

export type SigningRow = {
  id: string;
  sourceType: SigningSourceType;
  sourceKey: string;
  typeLabel: string;
  documentNo: string | null;
  documentDate: string | null;
  title: string;
  status: "PENDING" | "SIGNING" | "SIGNED" | "CANCELLED";
  environment: "TEST" | "PRODUCTION" | null;
  error: string | null;
  fileName: string | null;
  createdAt: string;
  completedAt: string | null;
  customer: { id: string; code: string; name: string } | null;
  signingCertificate: { label: string } | null;
  certificate: { subject: string } | null;
  verification: { warnings?: string[] } | null;
  buyerStatus: "VALID" | "NEEDS_REVIEW" | "ACCEPTED" | "REJECTED" | "INVALID" | null;
};

export type SigningList = {
  total: number;
  pendingCount: number;
  signingCount: number;
  /** Tab Đã ký: tiến độ khách ký theo bộ lọc (bỏ lọc tình trạng khách ký). */
  buyerSummary: { total: number; signed: number; review: number } | null;
  items: SigningRow[];
};
export type BuyerFilter = "none" | "signed" | "review";
export type SigningFilter = { sourceType?: string; customerPartyId?: string; keyword?: string; dateFrom?: string; dateTo?: string; buyer?: BuyerFilter };
export type IntakeResult = {
  fileName: string;
  result: "VALID" | "NEEDS_REVIEW" | "INVALID" | "UNMATCHED" | "DUPLICATE" | "SKIPPED" | "ERROR";
  message?: string;
  documentId?: string;
  title?: string;
  documentNo?: string | null;
};
export type IntakeResponse = {
  results: IntakeResult[];
  summary: { received: number; valid: number; needsReview: number; invalid: number; unmatched: number; duplicate: number; skipped: number; error: number };
};
export type SigningMeta = {
  types: { type: SignableType; label: string }[];
  environment: "TEST" | "PRODUCTION" | null;
  certificates: SignerCertificate[];
};
export type EnqueueResult = {
  created: { id: string; title: string }[];
  pending: { id: string; title: string }[];
  alreadySigned: { id: string; title: string }[];
  blocked: { title: string; reason: string }[];
  signing?: { started: number; background: boolean; results?: { id: string; ok: boolean; error?: string }[] };
};
export type SignNow = { certificateId: string; otpCode?: string };

const unwrap = <T,>(res: { data: { data: T } }) => res.data.data;
const KEY = ["sales-signing"];

export function useSigningMeta(enabled = true) {
  return useQuery({
    queryKey: [...KEY, "meta"],
    enabled,
    staleTime: 60_000,
    queryFn: async () => unwrap(await http.get<{ data: SigningMeta }>("/sales-signing/meta")),
  });
}

export function useSigningList(query: SigningFilter & { tab: SigningTab; page: number; pageSize: number }) {
  return useQuery({
    queryKey: [...KEY, "items", query],
    queryFn: async () => unwrap(await http.get<{ data: SigningList }>("/sales-signing/items", { params: query })),
    // Đang ký nền thì tự cập nhật tiến độ.
    refetchInterval: (q) => ((q.state.data as SigningList | undefined)?.signingCount ? 2500 : false),
  });
}

/** Báo kết quả "In (KS)" ngắn gọn: bao nhiêu chứng từ vào hàng chờ / đã có bản ký / không ký được. */
export function describeEnqueue(result: EnqueueResult) {
  const parts: string[] = [];
  if (result.created.length) parts.push(`${result.created.length} chứng từ vào hàng chờ ký`);
  if (result.pending.length) parts.push(`${result.pending.length} đã có sẵn trong hàng chờ`);
  if (result.alreadySigned.length) parts.push(`${result.alreadySigned.length} đã có bản ký cùng nội dung`);
  if (result.blocked.length) parts.push(`${result.blocked.length} chưa ký được (${result.blocked[0].reason})`);
  if (result.signing) {
    const failed = result.signing.results?.filter((r) => !r.ok) ?? [];
    parts.push(
      result.signing.background
        ? `đang ký ${result.signing.started} chứng từ ở màn Ký số`
        : failed.length
          ? `ký lỗi ${failed.length}: ${failed[0].error}`
          : `đã ký ${result.signing.started}`,
    );
  }
  return parts.join(" · ") || "Không có chứng từ nào";
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: KEY });
}

const onError = (fallback: string) => (error: unknown) => notify.error(extractApiError(error).message || fallback);

export function useEnqueueSigning() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (payload: { items: { type: SignableType; params: Record<string, unknown> }[]; signNow?: SignNow }) =>
      unwrap(await http.post<{ data: EnqueueResult }>("/sales-signing/queue", payload)),
    onSuccess: (result) => {
      invalidate();
      (result.created.length || result.signing ? notify.success : notify.warning)(describeEnqueue(result));
    },
    onError: onError("Không tạo được bản ký số"),
  });
}

export function useEnqueueOrders() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (payload: Record<string, unknown> & { signNow?: SignNow }) =>
      unwrap(await http.post<{ data: EnqueueResult }>("/sales-signing/queue/orders", payload)),
    onSuccess: (result) => {
      invalidate();
      (result.created.length || result.signing ? notify.success : notify.warning)(describeEnqueue(result));
    },
    onError: onError("Không tạo được bản ký số"),
  });
}

export function useSignItems() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (payload: { ids: string[]; certificateId: string; otpCode?: string }) =>
      unwrap(
        await http.post<{ data: { started: number; background: boolean; results?: { ok: boolean; error?: string }[] } }>("/sales-signing/sign", payload),
      ),
    onSuccess: (result) => {
      invalidate();
      if (result.background) {
        notify.success(`Đang ký ${result.started} chứng từ — danh sách tự cập nhật`);
        return;
      }
      const failed = result.results?.filter((r) => !r.ok) ?? [];
      if (failed.length) notify.warning(`Ký được ${result.started - failed.length}/${result.started} — lỗi: ${failed[0].error}`);
      else notify.success(`Đã ký ${result.started} chứng từ`);
    },
    onError: onError("Không ký được"),
  });
}

export function useCancelItems() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (ids: string[]) => unwrap(await http.post<{ data: { cancelled: number } }>("/sales-signing/cancel", { ids })),
    onSuccess: (result) => {
      invalidate();
      notify.success(`Đã bỏ ${result.cancelled} chứng từ khỏi hàng chờ`);
    },
    onError: onError("Không bỏ được"),
  });
}

export const openSigningPreview = (id: string) =>
  openPdfInNewTab(async () => (await http.get(`/sales-signing/items/${id}/preview`, { responseType: "blob" })).data as Blob, "bản xem trước").catch(
    onError("Không mở được bản xem trước"),
  );

export const openSignedPdf = (id: string) =>
  openPdfInNewTab(async () => (await http.get(`/sales-signing/items/${id}/pdf`, { responseType: "blob" })).data as Blob, "file đã ký").catch(
    onError("Không mở được file đã ký"),
  );

/** Tải file đã ký về máy (để gửi khách qua Zalo…). */
export async function downloadSignedPdf(id: string) {
  try {
    const res = await http.get(`/sales-signing/items/${id}/pdf`, { params: { download: 1 }, responseType: "blob" });
    const disposition = String(res.headers["content-disposition"] ?? "");
    const name = /filename\*=UTF-8''([^;]+)/.exec(disposition)?.[1];
    saveBlob(res.data as Blob, name ? decodeURIComponent(name) : `${id}.pdf`);
  } catch (error) {
    notify.error(extractApiError(error).message || "Không tải được file");
  }
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** "Nhận bản khách ký": PDF lẻ, nhiều PDF, ZIP hoặc RAR — hệ thống tự nhận chứng từ từng file. */
export function useIntake() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (files: File[]) => {
      const body = new FormData();
      for (const file of files) body.append("files", file);
      return unwrap(await http.post<{ data: IntakeResponse }>("/sales-signing/intake", body, { timeout: 10 * 60_000 }));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
    onError: onError("Không nhận được file"),
  });
}

/** ZIP các bản đã chọn, hoặc tất cả bản đã ký theo bộ lọc. */
export function useDownloadZip() {
  return useMutation({
    mutationFn: async (target: { ids: string[] } | { filter: SigningFilter }) => {
      const res = await http.post("/sales-signing/zip", target, { responseType: "blob" });
      saveBlob(res.data as Blob, /filename="([^"]+)"/.exec(String(res.headers["content-disposition"] ?? ""))?.[1] ?? "ky-so.zip");
    },
    onError: onError("Không tải được file ZIP"),
  });
}
