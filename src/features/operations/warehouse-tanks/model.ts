import type { TankDetailItem, TankGroup, TankParts, TankRow, TankStatus } from "./types";

export const STATUSES: Array<{ key: TankStatus; label: string; groups: TankGroup[] }> = [
  { key: "sellable", label: "Được bán", groups: ["available", "awaiting"] },
  { key: "issuable", label: "Được xuất", groups: ["available", "reservedReady"] },
  { key: "held", label: "Không được bán", groups: ["reservedReady", "reservedAwaiting", "consigned", "blocked"] },
];

export const GROUPS: Record<TankGroup, { title: string; hint: string }> = {
  available: { title: "Khả dụng", hint: "Chưa hứa cho ai, bán và xuất được ngay." },
  awaiting: { title: "Chờ mở xuất", hint: "Bán được, nhưng chưa xuất được." },
  reservedReady: { title: "Đơn khách đặt, chờ lấy", hint: "Đã giữ trên hàng đã mở xuất: xe tới là xuất." },
  reservedAwaiting: { title: "Đơn khách đặt, chờ mở xuất", hint: "Đã giữ nhưng hàng chưa được mở xuất." },
  consigned: { title: "Hàng lô khách gửi", hint: "Khách đã mua cả lô, chưa rút hết." },
  blocked: { title: "Đang khóa", hint: "Không bán, không xuất cho tới khi xử lý xong." },
};

const PART_KEYS: Array<keyof TankParts> = ["onHand", "available", "awaiting", "reservedReady", "reservedAwaiting", "consigned", "blocked"];

/** Tổng các phần của ngăn; bằng tồn thực trừ khi giữ/khóa vượt tồn. */
export const partsTotal = (row: Pick<TankRow, "sellable" | "held">) => row.sellable + row.held;

export function sumRows(rows: TankRow[]): TankRow {
  const parts = Object.fromEntries(PART_KEYS.map((key) => [key, rows.reduce((sum, row) => sum + row.parts[key], 0)])) as TankParts;
  const sum = (pick: (row: TankRow) => number) => rows.reduce((total, row) => total + pick(row), 0);
  return {
    product: { id: "", code: "", name: "Cả kho", shortName: "Cả kho", uom: rows[0]?.product.uom ?? "LITER" },
    parts,
    sellable: sum((row) => row.sellable),
    issuable: sum((row) => row.issuable),
    held: sum((row) => row.held),
    overCommitted: sum((row) => row.overCommitted),
    dailyIssue: sum((row) => row.dailyIssue),
    coverDays: null,
  };
}

/** Một bồn chỉ vẽ hàng cùng đơn vị: lít nếu có, không thì đơn vị của hàng nhiều nhất. */
export function drawnUom(rows: TankRow[]) {
  return rows.some((row) => row.product.uom === "LITER") ? "LITER" : rows[0]?.product.uom ?? "LITER";
}

export type CoverLevel = "danger" | "warning" | "ok" | "unknown";
export const coverLevel = (days: number | null): CoverLevel => (days == null ? "unknown" : days < 3 ? "danger" : days < 7 ? "warning" : "ok");

export function tankLevel(rows: TankRow[]): CoverLevel {
  const levels = rows.map((row) => coverLevel(row.coverDays));
  return levels.includes("danger") ? "danger" : levels.includes("warning") ? "warning" : levels.includes("ok") ? "ok" : "unknown";
}

/** Màu tên hàng: tránh xanh lá, xanh dương, đỏ của trạng thái; chữ trắng đọc được trên mọi màu. */
const PRODUCT_COLORS = ["#7c3aad", "#a8570a", "#b3257f", "#686a10", "#0f6f7d", "#6d4030", "#56546f", "#3d3a8c"];

/** Một mặt hàng một màu ở mọi kho; xếp theo mã nên lọc kho hay đổi tồn cũng không đổi màu. */
export function productColors(rows: TankRow[]) {
  const codes = new Map(rows.map((row) => [row.product.id, row.product.code]));
  const ids = [...codes.keys()].sort((a, b) => codes.get(a)!.localeCompare(codes.get(b)!));
  return new Map(ids.map((id, index) => [id, PRODUCT_COLORS[index % PRODUCT_COLORS.length]]));
}

const numberFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
export const qtyText = (value: number) => numberFormat.format(value);
/** Không làm tròn thành 0% hay 100% khi thực tế vẫn còn một phần. */
export function percentText(part: number, whole: number) {
  if (whole <= 0 || part <= 0) return "0%";
  const percent = Math.round((part / whole) * 100);
  if (percent === 0) return "<1%";
  return percent === 100 && part < whole ? ">99%" : `${percent}%`;
}
const UOM: Record<string, string> = { LITER: "lít", KG: "kg", UNIT: "đơn vị" };
export const uomText = (uom: string) => UOM[uom] ?? uom;
export function coverText(days: number | null) {
  if (days == null) return "chưa có mức xuất";
  if (days <= 0) return "hết hàng bán";
  return days < 1 ? "đủ bán chưa tới 1 ngày" : `đủ bán ${numberFormat.format(Math.floor(days))} ngày`;
}

const dayText = (day: string) => day.split("-").reverse().join("/");
const DATE_LABEL: Record<TankDetailItem["kind"], string> = { STOCK_LOT: "nhập", ORDER: "đặt", WITHDRAWAL: "rút", MANUAL: "giữ", BLOCK: "khóa" };

export function itemText(item: TankDetailItem, group: TankGroup, showProduct: boolean) {
  const dateLabel = group === "consigned" ? "mua lô" : DATE_LABEL[item.kind];
  return [
    item.customer ? `${item.customer.code}, ${item.customer.name}` : null,
    item.supplier ? `NCC ${item.supplier}` : null,
    item.date ? `${dateLabel} ${dayText(item.date)}` : null,
    item.vehicle ? `xe ${item.vehicle}` : null,
    item.note,
    showProduct ? item.product : null,
  ].filter(Boolean).join(" · ");
}
