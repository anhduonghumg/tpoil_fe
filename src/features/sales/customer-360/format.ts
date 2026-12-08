import dayjs from "dayjs";

export const numberText = (value: number, digits = 0) => value.toLocaleString("vi-VN", { maximumFractionDigits: digits });

/** Tiền gọn cho chỉ số lớn; bảng chi tiết dùng formatMoney để giữ đủ số. */
export function shortMoney(value?: number | null) {
  if (value == null) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${numberText(value / 1e9, 2)} tỷ`;
  if (abs >= 1e6) return `${numberText(value / 1e6, 1)} triệu`;
  return `${numberText(value)} đ`;
}

const UOM_LABELS: Record<string, string> = { LITER: "lít", KG: "kg", UNIT: "đơn vị" };
export const uomText = (uom: string) => UOM_LABELS[uom] ?? uom;

export const dayText = (day?: string | null) => (day ? dayjs(day).format("DD/MM/YYYY") : "—");

export const percentText = (value?: number | null) =>
  value == null ? "chưa đủ dữ liệu để so" : `${value > 0 ? "+" : ""}${numberText(value)}%`;
