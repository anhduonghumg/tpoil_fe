import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "../../shared/lib/http";
import { extractApiError } from "../../shared/lib/httpError";
import { notify } from "../../shared/lib/notification";

export type DocumentCheckTab = "incomplete" | "complete" | "all";
export type DocumentCheckStatusFilter = "unprinted" | "unmailed" | "overdue" | "stale" | "reprinted" | "unconfirmed" | "mismatch";
export type DocumentCheckKind = "LOT_ORDER" | "RETAIL_ORDER" | "DELIVERY_STATEMENT";
export type SetStatus = "NONE" | "INCOMPLETE" | "COMPLETE";

export type KindBreakdown = { paper: number; digital: number; waiting: number; printed: number; unprinted: number; stale: number };

/** Một bộ chứng từ khách × tháng (một dòng màn Theo dõi chứng từ / file Excel cũ). */
export type DocumentSetRow = {
  id: string;
  month: string;
  customer: { id: string; code: string; name: string };
  lotTotal: number;
  lotDone: number;
  retailTotal: number;
  retailDone: number;
  statementTotal: number;
  statementDone: number;
  staleCount: number;
  autoStatus: SetStatus;
  accountantStatus: "COMPLETE" | "INCOMPLETE" | null;
  accountantNote: string | null;
  accountantBy: string | null;
  accountantAt: string | null;
  mailedAt: string | null;
  receivedAt: string | null;
  note: string | null;
  salesOwner: string | null;
  accountingOwner: string | null;
  documentOwner: string | null;
  printers: string[];
  reprints: number;
  refreshedAt: string | null;
  breakdown: Record<DocumentCheckKind, KindBreakdown>;
  legacy: Record<string, string> | null;
};

export type DocumentSetList = { total: number; counts: Record<DocumentCheckTab, number>; items: DocumentSetRow[] };

export type DocumentCheckFilter = {
  monthFrom?: string;
  monthTo?: string;
  keyword?: string;
  customerPartyId?: string;
  salesOwnerEmpId?: string;
  accountingOwnerEmpId?: string;
  status?: DocumentCheckStatusFilter;
};

export type DocumentItem = {
  id: string;
  kind: DocumentCheckKind;
  sourceType: "SALES_ORDER" | "CONSIGNMENT_STATEMENT";
  sourceKey: string;
  documentNo: string;
  documentDate: string;
  active: boolean;
  version: number;
  printCount: number;
  printedVersion: number | null;
  lastPrintedAt: string | null;
  lastPrintedBy: string | null;
  mailedAt: string | null;
  paperReceivedAt: string | null;
  paperReceivedVersion: number | null;
  paperReceivedBy: string | null;
  digitalState: "PENDING" | "SIGNED" | "SENT" | "REVIEW" | "BUYER_SIGNED" | null;
  digitalCurrent: boolean;
  complete: boolean;
  completeChannel: "PAPER" | "DIGITAL" | null;
  stale: boolean;
};

export type DocumentEvent = {
  id: string;
  seq: number;
  itemId: string | null;
  type: string;
  version: number | null;
  printNo: number | null;
  reason: string | null;
  note: string | null;
  internal: boolean;
  date: string | null;
  at: string;
  user: string | null;
  meta: Record<string, unknown> | null;
};

export type DocumentSetDetail = Omit<DocumentSetRow, "month" | "breakdown" | "salesOwner" | "accountingOwner" | "documentOwner" | "printers" | "reprints"> & {
  month: string;
  items: DocumentItem[];
  events: DocumentEvent[];
};

export type LegacyImportRow = {
  rowNo: number;
  companyName: string;
  partnerCode: string;
  month: string;
  lot: string;
  retail: string;
  delivery: string;
  consignment: string;
  statusText: string;
  printStatus: string;
  manager: string;
  accountant: string;
  printer: string;
  mailedAt: string | null;
  receivedAt: string | null;
  note: string;
  customerPartyId: string | null;
  customerCode: string | null;
  error?: string;
};

export const REPRINT_REASON_LABEL: Record<string, string> = {
  LOST_MAIL: "Thất lạc thư",
  CUSTOMER_REQUEST: "Khách yêu cầu in lại",
  CONTENT_CHANGED: "Nội dung đã đổi",
  INTERNAL_COPY: "Bản lưu nội bộ",
  OTHER: "Lý do khác",
};

const BASE = "/sales-document-check";
const KEY = ["document-check"] as const;
const clean = (params: Record<string, unknown>) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""));
/** Máy chủ bọc mọi kết quả JSON: { success, data }. */
const unwrap = <T,>(response: { data: T }): T => {
  const body = response.data as unknown;
  return (body && typeof body === "object" && "data" in body && "success" in body ? (body as { data: T }).data : body) as T;
};
const onError = (fallback: string) => (error: unknown) => notify.error(extractApiError(error).message || fallback);

export function useDocumentSets(query: DocumentCheckFilter & { tab: DocumentCheckTab; page: number; pageSize: number }) {
  return useQuery({
    queryKey: [...KEY, "sets", query],
    queryFn: () => http.get<DocumentSetList>(`${BASE}/sets`, { params: clean(query) }).then(unwrap),
    placeholderData: keepPreviousData,
  });
}

export function useDocumentSetDetail(id: string | null) {
  return useQuery({
    queryKey: [...KEY, "detail", id],
    queryFn: () => http.get<DocumentSetDetail>(`${BASE}/sets/${id}`).then(unwrap),
    enabled: !!id,
  });
}

/** Mọi thao tác ghi xong thì tải lại danh sách + ngăn chi tiết. */
function useDocumentMutation<T>(fn: (payload: T) => Promise<unknown>, success: string | ((data: any) => string), fallback: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      notify.success(typeof success === "function" ? success(data) : success);
      void client.invalidateQueries({ queryKey: KEY });
    },
    onError: onError(fallback),
  });
}

export const useRefreshDocumentSets = () =>
  useDocumentMutation(
    (payload: { month: string; customerPartyId?: string }) => http.post(`${BASE}/refresh`, payload).then(unwrap),
    (data: { customers?: number }) => (data?.customers !== undefined ? `Đã làm mới ${data.customers} khách` : "Đã làm mới"),
    "Không làm mới được",
  );

export type MarkPayload = { setIds?: string[]; itemIds?: string[]; date: string; note?: string };
export const useMarkMailed = () =>
  useDocumentMutation(
    (payload: MarkPayload) => http.post(`${BASE}/mailed`, payload).then(unwrap),
    (data: { items: number }) => `Đã đánh dấu gửi thư (${data.items} tờ)`,
    "Không đánh dấu được",
  );
export const useMarkReceived = () =>
  useDocumentMutation(
    (payload: MarkPayload) => http.post(`${BASE}/received`, payload).then(unwrap),
    (data: { items: number }) => `Đã đánh dấu nhận bản giấy (${data.items} tờ)`,
    "Không đánh dấu được",
  );
export const useUndoReceived = () =>
  useDocumentMutation((payload: { itemId: string; note: string }) => http.post(`${BASE}/undo-received`, payload), "Đã bỏ đánh dấu nhận", "Không bỏ được");
export const useConfirmSets = () =>
  useDocumentMutation(
    (payload: { setIds: string[]; status: "COMPLETE" | "INCOMPLETE" | null; note: string }) => http.post(`${BASE}/confirm`, payload),
    "Đã lưu xác nhận của kế toán",
    "Không lưu được xác nhận",
  );
export const useUpdateSetNote = () =>
  useDocumentMutation((payload: { id: string; note: string }) => http.patch(`${BASE}/sets/${payload.id}/note`, { note: payload.note }), "Đã lưu ghi chú", "Không lưu được ghi chú");

export function usePreviewLegacyImport() {
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append("file", file);
      return http.post<{ rows: LegacyImportRow[] }>(`${BASE}/import/preview`, form).then(unwrap);
    },
    onError: onError("Không đọc được file"),
  });
}
export const useCommitLegacyImport = () =>
  useDocumentMutation(
    (payload: { rows: LegacyImportRow[]; fileName?: string }) => http.post(`${BASE}/import`, payload).then(unwrap),
    (data: { imported: number; skipped: number }) => `Đã nhập ${data.imported} dòng${data.skipped ? `, bỏ qua ${data.skipped}` : ""}`,
    "Không nhập được",
  );

export type PaperScanResult = {
  code: string;
  result: "RECEIVED" | "OUTDATED" | "DUPLICATE" | "INTERNAL" | "INACTIVE" | "NOT_FOUND" | "INVALID";
  message?: string;
  seq?: number;
  itemId?: string;
  setId?: string;
  documentNo?: string;
  customerCode?: string;
  month?: string;
  printNo?: number | null;
  version?: number | null;
};

/** Nhận bản giấy theo mã quét được / số in gõ tay; ghi nhận ngay, trả kết quả từng mã. */
export function usePaperScan() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: { codes: string[]; date: string; note?: string }) =>
      http.post<{ results: PaperScanResult[]; summary: Record<string, number> }>(`${BASE}/paper-scan`, payload).then(unwrap),
    onSuccess: () => void client.invalidateQueries({ queryKey: KEY }),
    onError: onError("Không ghi nhận được"),
  });
}

/** PDF bộ chứng từ (bản giấy) của các bộ đã chọn — dùng với openPdfInNewTab + useReprintGuard. */
export const printDocumentSets = (payload: { setIds: string[]; includeComplete?: boolean; repAName?: string; repATitle?: string; reason?: string; note?: string }) =>
  http.request<Blob>({ method: "POST", url: `${BASE}/print`, data: payload, responseType: "blob" }).then((r) => r.data);

/** Tải file Excel theo bộ lọc đang xem. */
export async function downloadDocumentSetsExcel(query: DocumentCheckFilter & { tab: DocumentCheckTab }) {
  try {
    const response = await http.get<Blob>(`${BASE}/export.xlsx`, { params: clean(query), responseType: "blob" });
    const url = URL.createObjectURL(response.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = `danh-sach-chung-tu${query.monthFrom && query.monthFrom === query.monthTo ? `-${query.monthFrom}` : ""}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    const data = (error as { response?: { data?: unknown } })?.response?.data;
    if (data instanceof Blob) {
      try {
        (error as { response: { data: unknown } }).response.data = JSON.parse(await data.text());
      } catch {
        /* giữ lỗi gốc */
      }
    }
    notify.error(extractApiError(error).message || "Không xuất được Excel");
  }
}
