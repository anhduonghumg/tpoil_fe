import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiCall } from "../../shared/lib/api";
import { ApiResponse } from "../../shared/lib/types";
import { notify } from "../../shared/lib/notification";
import { extractApiError } from "../../shared/lib/httpError";

/* Kiểu giá Hải Linh: thông số phụ lục, số liệu tàu và bảng chính thức cả lô (công thức riêng, lưu thành bảng giá chuẩn). */

export type TermPricingMethod = "STANDARD" | "HAI_LINH";
export type HaiLinhProduct = "DO" | "E10";

export type HaiLinhParams = {
  product: HaiLinhProduct;
  premiumUsdPerBbl: number;
  specialTaxRate: number;
  priceBasis: "ACTUAL" | "V15";
  lossRate: number;
  ethanolRatio: number;
  freightVndPerV15: number;
  freightLossRate: number;
  freightOnBaseOnly: boolean;
  storageFeeVndPerLiter: number;
  marginVndPerLiter: number;
  blendFeeVndPerLiter: number;
  bnFreightVndPerLiter: number;
  bnFreightVatRate: number;
  envTaxVndPerLiter: number;
  vatRate: number;
  /** Phụ lục cho chọn 2 phương án giá (in mục 6 trên đề nghị mua hàng). */
  priceChoice?: boolean;
};

export type HaiLinhRow = { code: string; label: string; unit: string; value: number; strong?: boolean };

export type HaiLinhResult = {
  rows: HaiLinhRow[];
  purchaseV15: number;
  purchaseV15WithLoss: number;
  costVnd: number;
  unitVndPerV15: number;
  amountBeforeVat: number;
  vatAmount: number;
  totalAmount: number;
  unitVndPerLiter: number;
  diffBeforeVat: number | null;
};

export type HaiLinhCargo = {
  vesselName: string | null;
  billDate: string | null;
  mopsUsdPerBbl: number | null;
  fxRate: number | null;
  fxDate: string | null;
  billBbl: number | null;
  billV15Liter: number | null;
  billActualLiter: number | null;
  tankActualLiter: number | null;
  tankV15Liter: number | null;
};

export type HaiLinhInvoice = {
  id: string;
  goodsReceiptId: string | null;
  goodsReceipt: { id: string; receiptNo: string; receiptDate: string; status: string } | null;
  invoiceSymbol: string | null;
  invoiceNo: string | null;
  invoiceDate: string | null;
  warehouse: { id: string; name: string; code: string | null } | null;
  qtyActual: number;
  receivedV15: number | null;
  bnQtyActual: number;
  stabilizationVndPerLiter: number;
  ethanolVndPerV15: number | null;
  provisionalAmountBeforeVat: number | null;
  provisionalVatAmount: number | null;
  adjustmentInvoiceNo: string | null;
  adjustmentInvoiceDate: string | null;
  note: string | null;
  missing: string[];
  result: HaiLinhResult | null;
  /** Đủ dòng bảng tính như mẫu NCC; ô chưa đủ số liệu = null. */
  rows: Array<Omit<HaiLinhRow, "value"> & { value: number | null }>;
};

/** Bảng tính tạm cả lô khi chưa có hóa đơn NCC (số lượng đặt, lít 15 lấy từ phiếu giao nhận). */
export type HaiLinhLot = {
  rows: Array<Omit<HaiLinhRow, "value"> & { value: number | null }>;
  qtyActual: number;
  receivedV15: number | null;
  bnQtyActual: number;
  provisionalAmountBeforeVat: number | null;
  provisionalVatAmount: number | null;
  amountBeforeVat: number | null;
  vatAmount: number | null;
  totalAmount: number | null;
  unitVndPerLiter: number | null;
  diffBeforeVat: number | null;
  missing: string[];
};

export type HaiLinhSheet = {
  lot: HaiLinhLot | null;
  /** Hồ sơ khác cùng đề nghị mua hàng (mỗi sản phẩm một hồ sơ). */
  groupOrders: Array<{ id: string; orderNo: string; status: string; productName: string; qty: number }>;
  pricingMethod: TermPricingMethod;
  product: HaiLinhProduct;
  params: HaiLinhParams;
  defaults: HaiLinhParams;
  retailPriceVndPerLiter: number | null;
  provisionalDiscountVndPerLiter: number | null;
  provisionalUnitVndPerLiter: number | null;
  provisionalUnitBeforeVat: number | null;
  priceOption: "DISCOUNT" | "OFFICIAL" | null;
  appendixNo: string | null;
  cargo: HaiLinhCargo;
  cargoMissing: string[];
  /** Lần chốt giá chính thức gần nhất; stale = bảng tính đã khác số đã chốt. */
  finalized: { at: string | null; version: number; keepDiscount: boolean; amountBeforeVat: number | null; totalAmount: number | null; stale: boolean } | null;
  invoices: HaiLinhInvoice[];
  summary: {
    orderedQty: number;
    invoicedQty: number;
    pricedCount: number;
    invoiceCount: number;
    provisionalBeforeVat: number;
    amountBeforeVat: number | null;
    vatAmount: number | null;
    totalAmount: number | null;
    unitVndPerLiter: number | null;
    diffBeforeVat: number | null;
  };
};

export type PricingSetupPayload = Partial<{
  params: Partial<HaiLinhParams>;
  retailPriceVndPerLiter: number | null;
  provisionalDiscountVndPerLiter: number | null;
  priceOption: "DISCOUNT" | "OFFICIAL" | null;
  appendixNo: string | null;
  orderGroupId: string | null;
  cargoVesselName: string | null;
  cargoBillDate: string | null;
  cargoMopsUsdPerBbl: number | null;
  cargoFxRate: number | null;
  cargoFxDate: string | null;
  cargoBillBbl: number | null;
  cargoBillV15Liter: number | null;
  cargoBillActualLiter: number | null;
  cargoTankActualLiter: number | null;
  cargoTankV15Liter: number | null;
}>;

/** Số đang nhập trên hộp bảng chính thức: thông số phụ lục + số liệu tàu + số liệu lô của Thiên Phúc. */
export type HaiLinhFinalPayload = PricingSetupPayload &
  Partial<{
    qtyActual: number | null;
    receivedV15: number | null;
    bnQtyActual: number | null;
    stabilizationVndPerLiter: number | null;
    ethanolVndPerV15: number | null;
  }>;

/** Bảng chính thức cả lô tính theo số đang nhập (xem trước) — kèm số đã lưu để điền sẵn. */
export type HaiLinhFinalPreview = {
  params: HaiLinhParams;
  defaults: HaiLinhParams;
  cargo: HaiLinhCargo;
  lot: { qtyActual: number; receivedV15: number | null; bnQtyActual: number; stabilizationVndPerLiter: number; ethanolVndPerV15: number | null };
  priceOption: "DISCOUNT" | "OFFICIAL";
  provisionalBeforeVat: number | null;
  provisionalVat: number | null;
  missing: string[];
  /** Ô đang lấy từ phiếu giao nhận (chưa nhập số cả tàu): billDate, billBbl, tankActual, tankV15. */
  fromReceipt?: string[];
  rows: Array<{ code: string; label: string; unit: string; value: number | null; strong?: boolean; provisional: number | null }>;
  amountBeforeVat: number | null;
  vatAmount: number | null;
  totalAmount: number | null;
  unitVndPerLiter: number | null;
};

const data = <T,>(r: { data?: ApiResponse<T> }) => (r.data!.data ?? r.data) as T;

export const HaiLinhApi = {
  sheet: (orderId: string) => apiCall<ApiResponse<HaiLinhSheet>>("purchaseTerm.haiLinhSheet", { params: { orderId } }).then(data<HaiLinhSheet>),
  updateSetup: (orderId: string, payload: PricingSetupPayload) =>
    apiCall<ApiResponse<HaiLinhSheet>>("purchaseTerm.pricingSetup", { params: { orderId }, data: payload }).then(data<HaiLinhSheet>),
  previewFinal: (orderId: string, payload: HaiLinhFinalPayload) =>
    apiCall<ApiResponse<HaiLinhFinalPreview>>("purchaseTerm.haiLinhFinalPreview", { params: { orderId }, data: payload }).then(data<HaiLinhFinalPreview>),
  saveFinal: (orderId: string, payload: HaiLinhFinalPayload) =>
    apiCall<ApiResponse<HaiLinhFinalPreview>>("purchaseTerm.haiLinhFinalSave", { params: { orderId }, data: payload }).then(data<HaiLinhFinalPreview>),
};

const key = (orderId?: string) => ["purchase-terms", "hai-linh", orderId] as const;

export function useHaiLinhSheet(orderId?: string, enabled = true) {
  return useQuery({ queryKey: key(orderId), queryFn: () => HaiLinhApi.sheet(orderId!), enabled: !!orderId && enabled });
}

/** Lưu bảng chính thức Hải Linh rồi làm mới chi tiết hồ sơ (bảng giá, phải trả, hồ sơ 17 mục, danh sách). */
export function useSaveHaiLinhFinal(orderId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: HaiLinhFinalPayload) => HaiLinhApi.saveFinal(orderId!, p),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key(orderId) });
      qc.invalidateQueries({ queryKey: ["purchase-terms"] });
      qc.invalidateQueries({ queryKey: ["term-purchase-orders"] });
      notify.success("Đã lưu bảng chính thức");
    },
    onError: (e: unknown) => notify.error(extractApiError(e).message || "Lưu bảng chính thức thất bại"),
  });
}
