/** Mẫu đơn đặt hàng gửi NCC (mỗi đối tác một mẫu). */

export type OrderTemplateColumnKey =
  | "product"
  | "qty"
  | "retail"
  | "discount"
  | "unitPrice"
  | "amount"
  | "warehouse"
  | "laycan"
  | "note"
  | "vehicle"
  | "receiver"
  | "idCard";

export type OrderTemplateColumn = { key: OrderTemplateColumnKey; label: string };
export type OrderTemplateScope = "TERM" | "COMMERCIAL" | "ALL";

export type PurchaseOrderTemplate = {
  id: string;
  supplierPartyId: string | null;
  supplierParty: { id: string; code: string; name: string } | null;
  name: string;
  scope: OrderTemplateScope;
  isDefault: boolean;
  active: boolean;
  title: string;
  bases: string[];
  intro: string | null;
  columns: OrderTemplateColumn[];
  clauses: string[];
  signLeft: string;
  signRight: string;
  sourceSheet: string | null;
  note: string | null;
  updatedAt: string;
};

export type PurchaseOrderTemplatePayload = Omit<PurchaseOrderTemplate, "id" | "supplierParty" | "sourceSheet" | "updatedAt">;

export type OrderTemplateMeta = {
  columns: Array<{ key: OrderTemplateColumnKey; label: string }>;
  placeholders: Array<{ key: string; label: string }>;
};

/** Nội dung đơn đã điền theo mẫu (lưu trên đơn đã lập). */
export type OrderTemplateContent = {
  templateId: string | null;
  templateName: string;
  title: string;
  bases: string[];
  intro: string | null;
  columns: OrderTemplateColumn[];
  clauses: string[];
  signLeft: string;
  signRight: string;
  laycan?: string | null;
};

export const SCOPE_LABELS: Record<OrderTemplateScope, string> = {
  TERM: "Mua kỳ hạn",
  COMMERCIAL: "Mua thương mại",
  ALL: "Dùng chung",
};
