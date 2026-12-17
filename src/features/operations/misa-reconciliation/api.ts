import { http } from "../../../shared/lib/http";

const API = "/misa-reconciliation";
const unwrap = <T,>(r: any): T => (r?.data?.data ?? r?.data ?? r) as T;

export type MatchStatus = "MATCHED" | "VARIANCE" | "NOT_IN_MISA" | "NO_INVOICE" | "NOT_TRACKED" | "NO_LEDGER";
export type Ref = { id: string | null; code: string; name: string };

export type CardSummary = {
  key: string;
  supplier: Ref;
  warehouse: { id: string; code: string; name: string };
  rowCount: number;
  statusCounts: Partial<Record<MatchStatus, number>>;
  products: Array<{ productId: string; productName: string; opening: number; inQty: number; outQty: number; closing: number }>;
  /** Số chỗ lệch dính thẻ này (chỉ có ở tổng quan). */
  discrepancyCount?: number;
};
export type DiscrepancyKind = "QTY_VARIANCE" | "MISA_ONLY" | "NOT_IN_MISA" | "NO_INVOICE";
/** Một chỗ lệch hệ thống – MISA: lệch ở đâu, chứng từ nào, hai bên bao nhiêu. */
export type Discrepancy = {
  key: string; kind: DiscrepancyKind; kindLabel: string; where: string; cardKeys: string[]; productName: string; date: string;
  docs: string; systemQty: number | null; misaQty: number | null; diff: number | null; note: string;
};
export type Overview = {
  month: string;
  ledger: { fileName: string; title: string | null; rowCount: number } | null;
  mapping: Array<{ code: string; name: string; productId: string | null }>;
  products: Array<{ id: string; code: string; name: string }>;
  cards: CardSummary[];
  discrepancies: Discrepancy[];
  discrepancyCounts: Partial<Record<DiscrepancyKind, number>>;
};
export type CardRow = {
  key: string; date: string; direction: "IN" | "OUT"; kind: string; kindLabel: string; inQty: number; outQty: number; balance: number;
  plate: string; driver: string; partnerCode: string; partnerName: string; docNo: string; orderNo: string; takeMode: string;
  status: MatchStatus; note: string; invoiceNos: string[]; customerName: string;
  purchase: null | { supplierName: string; taxCode: string; qty: number; unitPrice: number; value: number; orderCode: string };
};
export type CardDetail = {
  month: string;
  hasLedger: boolean;
  discrepancies: Discrepancy[];
  summary: CardSummary;
  products: Array<{ product: { id: string; code: string; name: string }; opening: number; inQty: number; outQty: number; closing: number; rows: CardRow[] }>;
};

/**
 * Sổ MISA người dùng chọn trên máy: chỉ giữ trong trình duyệt, gửi kèm mỗi lần đối soát, hệ thống không lưu.
 * mapping = ghép mã hàng MISA người dùng tự chọn (đè lên ghép tự động theo tên / mã).
 */
export type LedgerFile = { file: File; mapping: Record<string, string | null> } | null;
export const ledgerFileId = (ledger: LedgerFile) =>
  ledger ? `${ledger.file.name}|${ledger.file.size}|${ledger.file.lastModified}|${JSON.stringify(ledger.mapping)}` : "none";

const formOf = (fields: Record<string, string>, ledger: LedgerFile) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  if (ledger) {
    form.append("file", ledger.file);
    form.append("mapping", JSON.stringify(ledger.mapping));
  }
  return form;
};

export const misaReconApi = {
  overview: async (month: string, ledger: LedgerFile) => unwrap<Overview>(await http.post(`${API}/overview`, formOf({ month }, ledger))),
  card: async (month: string, key: string, ledger: LedgerFile) => unwrap<CardDetail>(await http.post(`${API}/card`, formOf({ month, key }, ledger))),
  cardExcel: async (month: string, key: string, ledger: LedgerFile): Promise<{ blob: Blob; fileName: string }> => {
    const response = await http.post(`${API}/card.xlsx`, formOf({ month, key }, ledger), { responseType: "blob" });
    const disposition = String(response.headers?.["content-disposition"] ?? "");
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
    return { blob: response.data, fileName: encoded ? decodeURIComponent(encoded) : `the-kho-${month}.xlsx` };
  },
};

export const STATUS_META: Record<MatchStatus, { label: string; color: string }> = {
  MATCHED: { label: "Khớp", color: "green" },
  VARIANCE: { label: "Lệch MISA", color: "gold" },
  NOT_IN_MISA: { label: "Chưa có trên MISA", color: "red" },
  NO_INVOICE: { label: "Chưa xuất HĐ", color: "volcano" },
  NOT_TRACKED: { label: "MISA không theo dõi", color: "default" },
  NO_LEDGER: { label: "Chưa tải sổ MISA", color: "default" },
};
export const DISCREPANCY_META: Record<DiscrepancyKind, { label: string; tag: string; short: string; color: string }> = {
  QTY_VARIANCE: { label: "Lệch số lượng", tag: "Lệch SL", short: "lệch số lượng", color: "gold" },
  MISA_ONLY: { label: "Có trên MISA, hệ thống không có", tag: "Chỉ có trên MISA", short: "chỉ có trên MISA", color: "red" },
  NOT_IN_MISA: { label: "Có trên hệ thống, MISA chưa ghi", tag: "MISA chưa ghi", short: "MISA chưa ghi", color: "red" },
  NO_INVOICE: { label: "Đã xuất kho, chưa xuất HĐ", tag: "Chưa xuất HĐ", short: "chưa xuất HĐ", color: "volcano" },
};
export const ISSUE_STATUSES: MatchStatus[] = ["VARIANCE", "NOT_IN_MISA", "NO_INVOICE"];
/** "3 lệch số lượng · 2 MISA chưa ghi" */
export const discrepancySummary = (counts: Partial<Record<DiscrepancyKind, number>>) =>
  (Object.keys(DISCREPANCY_META) as DiscrepancyKind[]).filter((kind) => counts[kind]).map((kind) => `${counts[kind]} ${DISCREPANCY_META[kind].short}`).join(" · ");
export const qtyText = (qty: number | null | undefined) =>
  qty == null ? "" : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(qty);

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
