/** Mẫu in chứng từ bán hàng: câu chữ người dùng sửa, bố cục bảng cố định theo loại. */

export type SalesPrintKind =
  | "RETAIL_ORDER"
  | "RETAIL_FREIGHT_ORDER"
  | "LOT_ORDER"
  | "LOT_PROGRESS_ORDER"
  | "ORDER_LIST"
  | "CONSIGNMENT_STATEMENT"
  | "DEBT_RECONCILIATION"
  | "LOT_DELIVERY_LIST";

export type RepresentativeSource = "SALES_OWNER" | "ACCOUNTING_OWNER" | "DOCUMENT_OWNER" | "LEGAL_OWNER" | "NONE";

export type SalesPrintSection = "subtitle" | "bases" | "intro" | "clauses" | "representative";

export type SalesPrintContent = {
  title: string;
  subtitle: string | null;
  bases: string[];
  intro: string[];
  clauses: string[];
  signLeft: string;
  signRight: string;
  /** Cột chữ ký số của công ty; cột còn lại là ô ký trống cho khách. */
  companySignSide?: "LEFT" | "RIGHT";
  representativeSource: RepresentativeSource;
};

export type SalesPrintKindMeta = {
  kind: SalesPrintKind;
  label: string;
  description: string;
  sections: SalesPrintSection[];
  placeholders: Array<{ key: string; label: string }>;
  defaults: SalesPrintContent;
};

export type SalesPrintMeta = {
  kinds: SalesPrintKindMeta[];
  representativeSources: Array<{ value: RepresentativeSource; label: string }>;
};

export type SalesPrintTemplate = SalesPrintContent & {
  id: string;
  kind: SalesPrintKind;
  customerPartyId: string | null;
  customerParty: { id: string; code: string; name: string } | null;
  name: string;
  isDefault: boolean;
  active: boolean;
  note: string | null;
  updatedAt: string;
};

export type SalesPrintTemplatePayload = SalesPrintContent & {
  kind: SalesPrintKind;
  customerPartyId: string | null;
  name: string;
  isDefault: boolean;
  active: boolean;
  note: string | null;
};

/** Một lựa chọn mẫu khi in; id "SYSTEM" là mẫu viết sẵn trong hệ thống. */
export type SalesPrintTemplateOption = SalesPrintContent & {
  id: string;
  name: string;
  isDefault: boolean;
  customerParty: { id: string; code: string; name: string } | null;
};

export const SYSTEM_TEMPLATE_ID = "SYSTEM";

/** Thứ tự hiển thị các mẫu (khớp danh sách mẫu giấy của phòng kinh doanh). */
export const SALES_PRINT_KIND_ORDER: SalesPrintKind[] = [
  "RETAIL_ORDER",
  "RETAIL_FREIGHT_ORDER",
  "LOT_ORDER",
  "LOT_PROGRESS_ORDER",
  "ORDER_LIST",
  "CONSIGNMENT_STATEMENT",
  "DEBT_RECONCILIATION",
  "LOT_DELIVERY_LIST",
];

/** Các mẫu in từng tờ đơn. */
export type OrderPrintKind = "RETAIL_ORDER" | "RETAIL_FREIGHT_ORDER" | "LOT_ORDER" | "LOT_PROGRESS_ORDER";
export const ORDER_PRINT_KINDS: OrderPrintKind[] = ["RETAIL_ORDER", "RETAIL_FREIGHT_ORDER", "LOT_ORDER", "LOT_PROGRESS_ORDER"];
export const isOrderPrintKind = (kind: SalesPrintKind | null): kind is OrderPrintKind => ORDER_PRINT_KINDS.some((item) => item === kind);
export const ORDER_KIND_LABELS: Record<OrderPrintKind, string> = {
  RETAIL_ORDER: "Lẻ",
  RETAIL_FREIGHT_ORDER: "Lẻ theo cước",
  LOT_ORDER: "Lô xuất ngay",
  LOT_PROGRESS_ORDER: "Lô theo tiến độ",
};
