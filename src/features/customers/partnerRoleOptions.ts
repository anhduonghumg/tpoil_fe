import type { OperationalPartnerRole } from "./types";

/**
 * Khách hàng / Nhà cung cấp không nằm trong danh sách này: hai vai trò đó được suy ra từ
 * loại thương nhân (TNPP mua và bán, TNDM chỉ bán cho ta, TNDL chỉ mua của ta). Chỉ đối
 * tác dịch vụ — không mua bán xăng dầu — mới cần tick tay, nên chúng chỉ hiện khi bỏ
 * trống ô loại thương nhân.
 */
export const SERVICE_PARTNER_ROLE_OPTIONS: readonly { label: string; value: OperationalPartnerRole }[] = [
  { label: "Chủ tàu", value: "SHIP_OWNER" },
  { label: "Đơn vị vận tải biển", value: "SEA_CARRIER" },
  { label: "Vận tải đường bộ", value: "ROAD_CARRIER" },
  { label: "Bảo hiểm", value: "INSURER" },
  { label: "Giám định", value: "SURVEYOR" },
  { label: "Đại lý tàu", value: "SHIPPING_AGENT" },
  { label: "Cho thuê kho / bồn", value: "STORAGE_LESSOR" },
  { label: "Đối tác khác", value: "OTHER" },
];

export const TRADE_PARTNER_ROLE_OPTIONS = [
  { label: "Khách hàng", value: "CUSTOMER" },
  { label: "Nhà cung cấp", value: "SUPPLIER" },
  { label: "Nội bộ", value: "INTERNAL" },
] as const;
