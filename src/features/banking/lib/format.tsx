import React from "react";
import { Tag } from "antd";
import dayjs from "dayjs";
import type { BankAccountOption } from "../types";

/* Định dạng và nhãn trạng thái dùng chung cho mọi màn ngân hàng: trước đây mỗi
   panel tự khai báo một bản, nên cùng một trạng thái mỗi nơi gọi một kiểu. */

export const formatMoney = (value?: string | number | null) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Math.round(Number(value ?? 0)));

export const dateText = (value?: string | null) => (value ? dayjs(value).format("DD/MM/YYYY") : "—");

export const accountText = (account?: Pick<BankAccountOption, "bankCode" | "accountNo"> | null) =>
  account ? `${account.bankCode} · ${account.accountNo}` : "—";

export type StatusMeta = { label: string; color?: string };

/** Trạng thái hồ sơ chi ngoài mua hàng. */
export const GENERAL_REQUEST_STATUS: Record<string, StatusMeta> = {
  PENDING_APPROVAL: { label: "Chờ phê duyệt", color: "gold" },
  REJECTED: { label: "Từ chối", color: "red" },
  APPROVED: { label: "Chờ kiểm tra", color: "blue" },
  BANK_VERIFIED: { label: "Sẵn sàng lập lệnh", color: "cyan" },
  BANK_RETURNED: { label: "Trả lại hồ sơ", color: "orange" },
  PARTIALLY_PAID: { label: "Trả một phần", color: "geekblue" },
  PAID: { label: "Đã thanh toán", color: "green" },
  CANCELLED: { label: "Đã hủy" },
};

/** Trạng thái đề nghị thanh toán mua hàng (lô thương mại / TERM). */
export const COMMERCIAL_REQUEST_STATUS: Record<string, StatusMeta> = {
  PENDING_BANK_PLAN: { label: "Chờ lập kế hoạch", color: "purple" },
  PENDING_DIRECTOR_APPROVAL: { label: "Chờ phê duyệt", color: "gold" },
  // Đề nghị gửi là chờ chi ngay; GĐ duyệt KẾ HOẠCH (xem trạng thái kế hoạch), không duyệt đề nghị.
  APPROVED: { label: "Chờ chi", color: "cyan" },
  IN_BATCH: { label: "Đã vào bảng kê", color: "blue" },
  SENT_TO_BANK: { label: "Đã gửi ngân hàng", color: "blue" },
  DIRECTOR_REJECTED: { label: "Từ chối", color: "red" },
  SUBMITTED: { label: "Chờ kiểm tra", color: "blue" },
  BANK_VERIFIED: { label: "Sẵn sàng lập lệnh", color: "cyan" },
  BANK_RETURNED: { label: "Trả lại hồ sơ", color: "orange" },
  PARTIALLY_PAID: { label: "Trả một phần", color: "geekblue" },
  PAID: { label: "Đã thanh toán", color: "green" },
  CANCELLED: { label: "Đã hủy" },
};

/** Trạng thái đối soát của một dòng sao kê. */
export const RECONCILIATION_STATUS: Record<string, StatusMeta> = {
  PENDING: { label: "Chờ đối soát", color: "gold" },
  SUGGESTED: { label: "Có gợi ý", color: "blue" },
  PARTIALLY_ALLOCATED: { label: "Phân bổ một phần", color: "orange" },
  ALLOCATED: { label: "Đã đối soát", color: "green" },
  IGNORED: { label: "Bỏ qua" },
};

export const MATCH_STATUS: Record<string, StatusMeta> = {
  UNMATCHED: { label: "Chưa khớp", color: "gold" },
  AUTO_MATCHED: { label: "Đã khớp", color: "green" },
  MANUAL_MATCHED: { label: "Đã khớp", color: "green" },
  PARTIAL_MATCHED: { label: "Khớp một phần", color: "blue" },
};

export const statusTag = (map: Record<string, StatusMeta>, status?: string | null) => {
  const meta = (status && map[status]) || { label: status || "—" };
  return <Tag color={meta.color}>{meta.label}</Tag>;
};

export const isReconciled = (status?: string | null) => ["ALLOCATED", "IGNORED"].includes(status ?? "PENDING");

/** Số tiền có dấu và màu theo chiều: tiền vào xanh, tiền ra đỏ. */
export const SignedAmount: React.FC<{ direction: "IN" | "OUT"; value?: number | string | null }> = ({ direction, value }) => (
  <span className={`data-grid-num data-grid-strong banking-amount-${direction === "IN" ? "in" : "out"}`}>
    {direction === "IN" ? "+" : "−"}
    {formatMoney(value)}
  </span>
);

/** Ô hai dòng theo chuẩn .data-grid. */
export const stack = (main: React.ReactNode, sub?: React.ReactNode, strong = false) => (
  <div className="data-grid-stack">
    <span className={`data-grid-clip${strong ? " data-grid-strong" : ""}`}>{main || "—"}</span>
    <span className="data-grid-clip data-grid-sub">{sub || "—"}</span>
  </div>
);

export const downloadCsv = (fileName: string, rows: unknown[][]) => {
  const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

/* ---------------- Chi tiền: nguồn, bước và nhãn thống nhất ---------------- */

export const SOURCE_META: Record<string, { label: string; color: string }> = {
  TM_LOT: { label: "TM lô", color: "blue" },
  TM_RETAIL: { label: "TM lẻ", color: "cyan" },
  TERM: { label: "TERM", color: "purple" },
  GENERAL: { label: "Chi khác", color: "default" },
};

/** Năm bước chung cho mọi nguồn chi (cộng trả lại / hủy). */
export const STAGE_META: Record<string, { label: string; color?: string }> = {
  PLAN: { label: "Chờ lập KH", color: "purple" },
  APPROVAL: { label: "Chờ GĐ duyệt", color: "gold" },
  PAY: { label: "Chờ chi", color: "cyan" },
  MATCH: { label: "Đã chi · chờ khớp", color: "blue" },
  RETURNED: { label: "Trả lại", color: "orange" },
  DONE: { label: "Hoàn tất", color: "green" },
};

export const sourceTag = (source?: string | null) => {
  const meta = (source && SOURCE_META[source]) || { label: source || "—", color: "default" };
  return <Tag color={meta.color} style={{ marginInlineEnd: 0 }}>{meta.label}</Tag>;
};

export const FLAG_META: Record<string, { label: string; danger?: boolean }> = {
  OVERDUE: { label: "Quá hạn", danger: true },
  MISSING_UNC: { label: "Thiếu UNC" },
  NO_BENEFICIARY_ACCOUNT: { label: "Thiếu TK nhận", danger: true },
};

export const flagChips = (flags: string[] = []) =>
  flags.map((flag) => (
    <span key={flag} className={`bank-flag${FLAG_META[flag]?.danger ? " is-danger" : ""}`}>
      {FLAG_META[flag]?.label ?? flag}
    </span>
  ));

/** Phí chuyển tiền tối đa được tách khỏi một dòng sao kê (khớp với backend). */
export const FEE_TOLERANCE = 200_000;

export const parseMoneyInput = (value?: string) => String(value || "").replace(/[^\d-]/g, "") as unknown as number;
