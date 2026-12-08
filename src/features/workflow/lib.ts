import dayjs, { type Dayjs } from "dayjs";
import type { PeriodKind, WorkflowDepartmentKey, WorkflowTaskRow } from "./types";

export const DEPARTMENTS: Record<WorkflowDepartmentKey, { label: string; color: string }> = {
  PURCHASE: { label: "Mua hàng", color: "#2a78d6" },
  SALES: { label: "Bán hàng", color: "#ca8a04" },
  BANKING: { label: "Ngân hàng", color: "#1baf7a" },
  OPERATIONS: { label: "Vận hành", color: "#6250d6" },
  WAREHOUSE: { label: "Kho", color: "#eb6834" },
  ACCOUNTING: { label: "Kế toán", color: "#0891b2" },
  LEGAL: { label: "Pháp chế", color: "#65a30d" },
  EXECUTIVE: { label: "Ban giám đốc", color: "#d55181" },
};

/** Khu vực làm việc (menu bên trái) → phòng trong hộp việc. Khu khác thì xem mọi phòng mình thuộc. */
export const WORKSPACE_DEPARTMENT: Record<string, WorkflowDepartmentKey> = {
  purchase: "PURCHASE",
  sales: "SALES",
  banking: "BANKING",
  operations: "OPERATIONS",
  warehouse: "WAREHOUSE",
  legal: "LEGAL",
  executive: "EXECUTIVE",
};

export const deptLabel = (key: string) => DEPARTMENTS[key as WorkflowDepartmentKey]?.label ?? key;
export const deptColor = (key: string) => DEPARTMENTS[key as WorkflowDepartmentKey]?.color ?? "#94a3b8";

/** Hồ sơ mở quá ngần này ngày thì nhắc nhẹ (TERM thường xong trong khoảng 3 tuần). */
export const LONG_OPEN_DAYS = 21;

/** Hồ sơ hợp đồng sống cả năm nên không nhắc "quá 3 tuần" (khớp CONTRACT_LEGAL_FLOW bên máy chủ). */
export const longOpen = (flowCode: string, ageDays: number) => flowCode !== "CONTRACT_LEGAL" && ageDays > LONG_OPEN_DAYS;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** "còn 2 ngày", "còn 5 giờ", "trễ 1 ngày". */
export function relativeDue(iso: string, now = Date.now()) {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const text = abs < HOUR ? `${Math.max(1, Math.round(abs / 60_000))} phút` : abs < DAY ? `${Math.round(abs / HOUR)} giờ` : `${Math.floor(abs / DAY)} ngày`;
  if (diff < 0) return { tone: "late" as const, text: `trễ ${text}` };
  return { tone: diff < DAY ? ("soon" as const) : ("ok" as const), text: `còn ${text}` };
}

/** Ưu tiên tự suy ra, không ai phải đặt tay: trễ dự kiến quá 1 ngày là Gấp, sắp tới hạn là Cao. */
export function priorityOf(row: WorkflowTaskRow, now = Date.now()) {
  if (row.kind !== "open") return null;
  const due = new Date(row.expectedAt).getTime();
  if (due < now - DAY) return { key: "urgent", label: "Gấp" } as const;
  if (due < now + DAY || row.note) return { key: "high", label: "Cao" } as const;
  return { key: "normal", label: "Thường" } as const;
}

// ===== Kỳ ngày / tuần / tháng =====
const UNIT: Record<PeriodKind, "day" | "week" | "month"> = { day: "day", week: "week", month: "month" };
export const PREV_WORD: Record<PeriodKind, string> = { day: "hôm trước", week: "tuần trước", month: "tháng trước" };
export const NEXT_WORD: Record<PeriodKind, string> = { day: "hôm sau", week: "tuần sau", month: "tháng sau" };
export const CURRENT_WORD: Record<PeriodKind, string> = { day: "Hôm nay", week: "Tuần này", month: "Tháng này" };
const WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

export const todayKey = () => dayjs().format("YYYY-MM-DD");
export const shiftAnchor = (anchor: string, kind: PeriodKind, steps: number) => dayjs(anchor).add(steps, UNIT[kind]).format("YYYY-MM-DD");

/** Tuần ISO (thứ Hai đầu tuần). */
function isoWeek(d: Dayjs) {
  const thursday = d.add(3 - ((d.day() + 6) % 7), "day");
  const firstThursday = dayjs(new Date(thursday.year(), 0, 4));
  return 1 + Math.round((thursday.diff(firstThursday, "day") - 3 + ((firstThursday.day() + 6) % 7)) / 7);
}

export function periodLabel(kind: PeriodKind, startIso: string, endIso: string) {
  const s = dayjs(startIso);
  const e = dayjs(endIso).subtract(1, "day");
  if (kind === "day") return `${WEEKDAYS[s.day()]}, ${s.format("DD/MM/YYYY")}`;
  if (kind === "week") return `Tuần ${isoWeek(s)} · ${s.format("DD/MM")} – ${e.format("DD/MM/YYYY")}`;
  return `Tháng ${s.format("M/YYYY")}`;
}

export function isCurrentPeriod(startIso: string, endIso: string, now = Date.now()) {
  return new Date(startIso).getTime() <= now && now < new Date(endIso).getTime();
}

export const fmtDateTime = (iso?: string | null) => (iso ? dayjs(iso).format("DD/MM HH:mm") : "—");
export const fmtDate = (iso?: string | null) => (iso ? dayjs(iso).format("DD/MM") : "—");
