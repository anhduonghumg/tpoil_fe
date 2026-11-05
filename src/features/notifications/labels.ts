import type { CommonNotification } from "./types";

/* Nhãn phân hệ trên từng thông báo, dùng chung cho chuông và trang thông báo. */
export const TAB_LABELS: Record<string, string> = {
  SALES: "Bán hàng",
  PURCHASES: "Mua hàng",
  OPERATIONS: "Kho & vận chuyển",
  FINANCE: "Tài chính",
  SYSTEM: "Hệ thống",
  GENERAL: "Chung",
};

/**
 * Thẻ màu đầu dòng. "Cần xử lý" chỉ dành cho người thực sự được giao việc (actionRequired của
 * chính người đang xem), không theo loại thông báo, để người chỉ được báo tin không thấy nhãn cam.
 */
export function notificationTag(item: CommonNotification): { label: string; color: string } {
  if (item.actionRequired) return { label: "Cần xử lý", color: "orange" };
  const label = TAB_LABELS[item.tab] ?? item.tab;
  if (item.severity === "ERROR") return { label, color: "red" };
  if (item.severity === "WARNING") return { label, color: "gold" };
  if (item.severity === "SUCCESS") return { label, color: "green" };
  return { label, color: "blue" };
}
