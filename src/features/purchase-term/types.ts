// =========================
import type { PaymentPlanSummary } from "../banking/ui/PaymentPlanTag";
// COMMON
// =========================
import type { Paged } from "../../shared/lib/types";

export type UUID = string;

export type FxStageType = string;

// =========================
// ORDER
// =========================

export type TermOrderStatus =
  | "DRAFT"
  | "APPROVED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

/** Trả trước hay trả sau; khớp enum PaymentMode bên Prisma. */
export type PaymentMode = "PREPAID" | "POSTPAID";

export type TermPurchaseFlowType = "ESTIMATE_FIRST" | "DIRECT_ORDER";

export type TermNextAction =
  | "CREATE_ORDER_DOCUMENT"
  | "CREATE_PAYMENT_REQUEST"
  | "CREATE_BANK_INSTRUCTION"
  | "MATCH_BANK_TRANSACTION"
  | "CREATE_RECEIPT"
  | "CALCULATE_ESTIMATE"
  | "CALCULATE_TEMP_PRICE"
  | "CALCULATE_BILL_NORMALIZE"
  | "CALCULATE_INVOICE_PRICE"
  | "CALCULATE_FINAL"
  | "CALCULATE_OFFICIAL_FX"
  | "CREATE_SETTLEMENT_ADJUSTMENT"
  | "CREATE_BOSS_SHEET"
  | "COMPLETE_ORDER"
  | "VIEW_ONLY";

// =========================
// CREATE ORDER
// =========================

export type CreateTermBillInfoPayload = {
  premium?: number;
};

export type CreateTermPurchaseOrderLinePayload = {
  productId: UUID;
  supplierLocationId?: UUID;
  orderedQty: number;
  unitPrice?: number;
  taxRate?: number;
  discountAmount?: number;
};

export type CreateTermPurchaseOrderPayload = {
  /** Backend tự đặt TERM / SINGLE; màn hình không cần gửi. */
  bizType?: "TERM";

  orderType?: "SINGLE";

  /** Nguồn gốc hàng hóa (danh mục Mua hàng). */
  goodsOriginId?: UUID | null;

  supplierCustomerId: UUID;

  supplierLocationId?: UUID;

  orderDate: string;

  expectedDate?: string;

  contractNo?: string;

  transportMode?: TermTransportMode;

  charterVessel?: boolean;

  termFlowType?: TermPurchaseFlowType;

  deliveryLocation?: string;

  paymentNote?: string;

  note?: string;

  billInfo?: CreateTermBillInfoPayload;

  lines: CreateTermPurchaseOrderLinePayload[];
};

export type CreateTermPurchaseOrderResult = {
  id: UUID;
  orderNo: string;
};

export type TermOrderDocumentSourceType = "ESTIMATE_PRICING" | "DIRECT";

export type TermOrderDocumentLine = {
  id: UUID;
  productId?: UUID | null;
  productCode?: string | null;
  productName: string;
  qtyLiter: number;
  unitPriceVndPerLiter: number;
  amountVnd: number;
  vatRate?: number | null;
  /** Cột riêng của mẫu Hải Linh. */
  retailPriceVndPerLiter?: number | null;
  discountVndPerLiter?: number | null;
  warehouseText?: string | null;
  note?: string | null;
};

export type TermDeliveryMode = "FACTORY" | "WAREHOUSE";

export type TermOrderTemplateCode = "STANDARD" | "HAI_LINH" | "CUSTOM";

export type TermOrderDocument = {
  id: UUID;
  purchaseOrderId: UUID;
  sourceType: TermOrderDocumentSourceType;
  sourcePricingStageId?: UUID | null;
  /** Mẫu in theo NCC: STANDARD = đơn đặt hàng chung, HAI_LINH = đề nghị mua hàng Hải Linh. */
  templateCode?: TermOrderTemplateCode;
  /** Đơn lập theo mẫu đơn của NCC: nội dung đã điền (tiêu đề, căn cứ, cột, điều khoản, ô ký). */
  content?: import("../purchase-order-templates/types").OrderTemplateContent | null;
  /** Hải Linh: các hồ sơ in chung một đề nghị mua hàng. */
  groupOrderNos?: string[];
  documentNo: string;
  documentDate: string;
  buyerName: string;
  buyerAddress?: string | null;
  buyerPhone?: string | null;
  buyerFax?: string | null;
  supplierName: string;
  supplierAddress?: string | null;
  supplierPhone?: string | null;
  contractNo?: string | null;
  contractDate?: string | null;
  appendixNo?: string | null;
  deliveryTimeText?: string | null;
  deliveryLocation?: string | null;
  deliveryMode?: TermDeliveryMode | null;
  paymentMethodText?: string | null;
  priceBasisNote?: string | null;
  officialPriceNote?: string | null;
  includedTaxNote?: string | null;
  totalQtyLiter: number;
  unitPriceVndPerLiter: number;
  amountVnd: number;
  vatRate: number;
  totalAmountVnd: number;
  status: string;
  version: number;
  lines: TermOrderDocumentLine[];
};

export type PrintTermOrderDocumentsResult = {
  items: TermOrderDocument[];
  skipped: Array<{ orderId: UUID; reason: string }>;
};

/** Xem trước đơn đặt hàng theo mẫu của NCC (content = null: NCC chưa có mẫu, in theo mẫu hệ thống). */
export type TermOrderDocumentPreview = {
  templates: Array<{ id: string; name: string; scope: string; isDefault: boolean; sourceSheet: string | null }>;
  templateId: string;
  content: import("../purchase-order-templates/types").OrderTemplateContent | null;
};

export type GenerateTermOrderDocumentPayload = {
  /** Mẫu đơn của NCC (id) hoặc "SYSTEM" = mẫu viết sẵn. Trống = mẫu mặc định của NCC. */
  templateId?: string;
  laycan?: string;
  /** Câu chữ sửa riêng cho đơn này. */
  content?: Partial<{ title: string; bases: string[]; intro: string | null; clauses: string[]; signLeft: string; signRight: string }>;
  deliveryMode?: "FACTORY" | "WAREHOUSE";
  originSource?: "BINH_SON" | "NGHI_SON" | "IMPORT";
  paymentMethodText?: string;
};

export type TermPaymentRequest = {
  id: UUID;
  requestNo: string;
  requestDate: string;
  supplierName: string;
  content?: string | null;
  amountVnd: number;
  currency: string;
  paymentDeadline?: string | null;
  status: string;
  note?: string | null;
  returnedReason?: string | null;
  approvalNote?: string | null;
  /** Kế hoạch chi của ngân hàng (chỉ để biết, không chặn chi). */
  plan?: PaymentPlanSummary;
  batchItems?: Array<{
    id: UUID;
    batchId: UUID;
    batchNo?: string | null;
    bankTransactionId?: UUID | null;
    amountVnd?: number | null;
    paidAmountVnd?: number | null;
    status: string;
    createdAt: string;
    updatedAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
};

export type TermBankInstruction = {
  id: UUID;
  paymentRequestId?: UUID | null;
  bankTransactionId?: UUID | null;
  instructionNo?: string | null;
  instructionDate?: string | null;
  amountVnd: number;
  beneficiaryName?: string | null;
  beneficiaryBankAccount?: string | null;
  beneficiaryBankName?: string | null;
  status: string;
  note?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TermSettlementAdjustmentType = "ADDITIONAL_PAYMENT" | "REFUND" | "NO_ADJUSTMENT";
export type TermSettlementAdjustmentStatus = "DRAFT" | "CONFIRMED" | "CANCELLED";

/** Phiếu quyết toán TERM: nháp → chốt → trả thêm (qua đề nghị thanh toán) / NCC hoàn (ghép sao kê). */
export type TermSettlementAdjustment = {
  id: UUID;
  finalPricingStageId?: UUID | null;
  adjustmentType: TermSettlementAdjustmentType | string;
  amountVnd: number;
  reason?: string | null;
  status: TermSettlementAdjustmentStatus | string;
  note?: string | null;
  documentNo?: string | null;
  settlementDate?: string | null;
  /** Số liệu lúc lập/tính lại phiếu. */
  finalAmountVnd?: number | null;
  paidAmountVnd?: number | null;
  confirmedAt?: string | null;
  paymentRequestId?: UUID | null;
  paymentRequest?: { id: UUID; requestNo: string; status: string } | null;
  bankTransactionId?: UUID | null;
  bankTransaction?: { id: UUID; txnDate: string; amountVnd: number; description?: string | null; counterpartyName?: string | null } | null;
  receivedAmountVnd?: number | null;
  receivedAt?: string | null;
  receivedNote?: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Đánh dấu bản giấy của một mục trong bộ hồ sơ TERM. */
export type TermDossierItemState = {
  itemNo: number;
  hasPhoto: boolean;
  hasOriginal: boolean;
  bothSigned: boolean;
  note?: string | null;
  updatedAt?: string;
};

export type TermDossierFile = {
  id: UUID;
  itemNo: number;
  fileName: string;
  fileUrl: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  note?: string | null;
  createdAt: string;
};

export type TermRefundCandidate = {
  id: UUID;
  txnDate: string;
  amountVnd: number;
  description?: string | null;
  counterpartyName?: string | null;
  bankAccount?: string;
  exact: boolean;
};

// =========================
// LIST
// =========================

export type TermPurchaseOrderListItem = {
  id: UUID;

  orderNo: string;

  status: TermOrderStatus;

  termFlowType?: TermPurchaseFlowType;

  /** Kiểu giá: chuẩn (STS) hay Hải Linh. */
  pricingMethod?: "STANDARD" | "HAI_LINH";

  orderDate: string;

  expectedDate?: string | null;

  supplierCustomerId: UUID;

  supplierName?: string | null;

  supplierCode?: string | null;

  productSummary: string;

  lineCount: number;

  totalQty: number;

  totalAmount?: number | null;

  premium?: number | null;

  /* API vẫn trả về trường này (PurchaseTermMapper.toOrderListItem) nhưng kiểu ở
     đây bỏ sót, nên cột "Thanh toán" đọc phải undefined và hàng nào cũng hiện
     "Trả sau". */
  paymentMode?: PaymentMode;

  paymentStatus?: string | null;

  transportMode?: TermTransportMode | null;

  charterVessel?: boolean | null;

  nextAction: TermNextAction;

  /** 6 mục chính của bộ hồ sơ 17 mục (backend tính, cùng quy tắc panel Danh sách hồ sơ). */
  keyDocs?: TermKeyDocs;
  /** Phải trả theo bảng giá mới nhất; null khi chưa có bảng giá. */
  payable?: number | null;
  /** Ngân hàng đã chi trừ NCC hoàn. */
  netPaid?: number;
  /** Việc đang mở trong hộp việc của hồ sơ này. */
  waiting?: Array<{ stepKey: string; departmentKey: string; label: string; title: string; expectedAt: string }>;

  createdAt: string;

  updatedAt: string;
};

export type TermKeyDocState = "ok" | "pending" | "na";
export type TermKeyDoc = { state: TermKeyDocState; hint: string };
export type TermKeyDocs = Record<"payL1" | "delivery" | "invoiceL1" | "pricing" | "invoiceAdj" | "settlement", TermKeyDoc>;
export type TermListScope = "OPEN" | "COMPLETED" | "CANCELLED" | "ALL";

export type TermPurchaseOrderListQuery = {
  keyword?: string;

  scope?: TermListScope;

  status?: TermOrderStatus;

  paymentStatus?: string;

  paymentMode?: PaymentMode;

  supplierCustomerId?: UUID;

  fromDate?: string;

  toDate?: string;

  page?: number;

  pageSize?: number;
};

// =========================
// GOODS RECEIPT
// =========================

export type TermGoodsReceipt = {
  id: UUID;

  receiptNo: string;

  status: string;

  receiptDate: string;

  purchaseOrderLineId?: UUID | null;

  supplierLocationId?: UUID | null;

  supplierLocationName?: string | null;

  productId: UUID;

  productCode?: string | null;

  productName?: string | null;

  qty: number;

  standardQtyV15?: number | null;

  billQty?: number | null;

  tankQty?: number | null;

  temporaryWithdrawQty?: number | null;

  billToTankLossQty?: number | null;

  billQtyV15?: number | null;

  tankQtyV15?: number | null;

  billToTankLossQtyV15?: number | null;

  billDate?: string | null;

  tankDate?: string | null;

  factoryBarrelQty?: number | null;

  /** Mua hàng đã yêu cầu kho nhập lúc nào. */
  stockInRequestedAt?: string | null;

  /** Kho đã nhập vào tồn lúc nào; giao nhận xong (CONFIRMED) mà chưa có thì hàng chưa vào tồn. */
  stockPostedAt?: string | null;
  adjustmentRequests?: ReceiptAdjustmentRequest[];

  /** Kho duyệt nhập "được bán, chưa được xuất": chờ quản lý kho mở xuất. */
  issueHeld?: boolean;

  receiptDocumentTemplate?: "TEMPLATE_1" | "TEMPLATE_2" | string | null;

  sourceFileName?: string | null;

  sourceFileUrl?: string | null;

  sourceFileMimeType?: string | null;

  sourceFileSizeBytes?: number | null;

  tempC?: number | null;

  density?: number | null;

  note?: string | null;
};

// =========================
// ORDER LINE
// =========================

export type TermPurchaseOrderLine = {
  id: UUID;

  productId: UUID;

  productCode?: string | null;

  productName?: string | null;

  supplierLocationId?: UUID | null;

  supplierLocationName?: string | null;

  orderedQty: number;

  unitPrice?: number | null;

  taxRate?: number | null;

  discountAmount?: number | null;

  withdrawnQty?: number | null;
};

// =========================
// PRICING
// =========================

export type TermPricingStageType =
  | "ESTIMATE"
  | "BILL_NORMALIZE"
  | "FINAL"
  | "BOSS_SHEET";

export type TermPricingCostType =
  | "INSURANCE"
  | "INSPECTION"
  | "TRANSPORT"
  | "STORAGE"
  | "LOSS"
  | "OTHER";

export type TermPricingSheetRowType =
  | "PRICE_DAY"
  | "INPUT"
  | "FORMULA"
  | "COST"
  | "TAX"
  | "RESULT"
  | "NOTE";

export type TermPricingSheetValueType =
  | "NUMBER"
  | "MONEY"
  | "PERCENT"
  | "TEXT"
  | "DATE";

// =========================
// PRICE DAYS
// =========================

export type TermPricingPriceDayPayload = {
  quoteDate: string;
  priceUsdPerBbl: number;
};

export type TermPricingPriceDay = {
  id: UUID;

  quoteDate: string;

  priceUsdPerBbl: number;
};

// =========================
// RECEIPTS PAYLOAD
// =========================

export type TermPricingReceiptPayload = {
  goodsReceiptId: UUID;

  qtyActualUsed?: number;

  qtyV15Used?: number;
};

// =========================
// PRICING LINE
// =========================

export type TermPricingLinePayload = {
  purchaseOrderLineId: UUID;

  qtyActual?: number;

  qtyV15?: number;

  note?: string;
};

export type TermPricingStageLine = {
  id: UUID;

  purchaseOrderLineId?: UUID | null;

  productId: UUID;

  productCode?: string | null;

  productName?: string | null;

  supplierLocationId?: UUID | null;

  supplierLocationName?: string | null;

  qtyActual?: number | null;

  qtyV15?: number | null;

  unitVndPerLiter?: number | null;

  amountVnd?: number | null;

  note?: string | null;

  createdAt?: string;

  updatedAt?: string;
};

// =========================
// COSTS
// =========================

export type TermPricingCostPayload = {
  costType: TermPricingCostType;

  name?: string;

  amountVnd: number;

  sourceDocNo?: string;

  note?: string;

  sortOrder?: number;
};

export type TermPricingStageCost = {
  id: UUID;

  costType: TermPricingCostType;

  name?: string | null;

  amountVnd?: number | null;

  sourceDocNo?: string | null;

  note?: string | null;

  sortOrder?: number | null;

  createdAt?: string;

  updatedAt?: string;
};

// =========================
// SHEET ROWS
// =========================

export type TermPricingSheetRow = {
  id: UUID;

  rowNo: number;

  code?: string | null;

  label: string;

  rowType: TermPricingSheetRowType;

  valueType: TermPricingSheetValueType;

  inputValue?: number | null;

  calculatedValue?: number | null;

  displayValue?: string | null;

  unit?: string | null;

  formula?: string | null;

  note?: string | null;

  isInput: boolean;

  isResult: boolean;

  isBold: boolean;

  isHighlighted: boolean;

  sortOrder: number;

  createdAt?: string;

  updatedAt?: string;
};

// =========================
// STAGE
// =========================

export type TermPricingStage = {
  id: UUID;

  stageType: TermPricingStageType;

  mopsAvgUsdPerBbl?: number | null;

  premiumUsdPerBbl?: number | null;

  specialConsumptionTaxUsdPerBbl?: number | null;

  unitUsdPerBbl?: number | null;

  amountUsd?: number | null;

  paymentAmountUsd?: number | null;

  fxRateDate?: string | null;

  fxStage?: FxStageType | null;

  fxRate?: number | null;

  billBarrelQty?: number | null;

  tankQtyLiter?: number | null;

  insuranceRate?: number | null;

  insuranceAmountVnd?: number | null;

  inspectionFeeVnd?: number | null;

  transportFeeVnd?: number | null;

  storageFeeVnd?: number | null;

  transportLossRate?: number | null;

  transportLossAmountVnd?: number | null;

  transportDeductionVnd?: number | null;

  envTaxAmountVnd?: number | null;

  vatAmountVnd?: number | null;

  envTaxVndPerLiter?: number | null;

  extraCostVndPerLiter?: number | null;

  retailPriceVndPerLiter?: number | null;

  amountVndBeforeTax?: number | null;

  totalAmountVnd?: number | null;

  unitVndPerLiter?: number | null;

  billTotalVnd?: number | null;

  tankUnitPriceVndPerLiter?: number | null;

  sellingUnitPriceVndPerLiter?: number | null;

  temporaryAmountVnd?: number | null;

  fundAdjustmentVndPerLiter?: number | null;

  fundAdjustmentAmountVnd?: number | null;

  contractPaymentRate?: number | null;

  contractPaymentAmountVnd?: number | null;

  bankGuaranteeRate?: number | null;

  bankGuaranteeFeeVnd?: number | null;

  /** Thuế suất VAT (%) của bảng. */
  vatRate?: number | null;

  /** Giá trị thanh toán theo đơn hàng nhập tay (null = hệ thống tự tính). */
  contractPaymentAmountInputVnd?: number | null;

  discountVndPerLiter?: number | null;

  note?: string | null;

  /** Bảng sếp: ô nhập đã lưu (tỷ giá, đơn giá phí, giá bán lẻ...). */
  inputSnapshot?: Partial<TermBossSheetPayload> | null;

  priceDays: TermPricingPriceDay[];

  costs: TermPricingStageCost[];

  lines: TermPricingStageLine[];

  sheetRows: TermPricingSheetRow[];

  createdAt?: string;

  updatedAt?: string;
};

// =========================
// RUN
// =========================

export type TermPricingRun = {
  id: UUID;

  purchaseOrderId?: UUID;

  purchaseOrderLineId?: UUID | null;

  productId?: UUID | null;

  productName?: string | null;

  billDate?: string | null;

  qtyBasisSelected?: "ACTUAL" | "V15" | null;

  qtyBasisLocked?: boolean;

  qtyActualTotal?: number | null;

  qtyV15Total?: number | null;

  status: string;

  stages: TermPricingStage[];

  createdAt?: string;

  updatedAt?: string;
};

// =========================
// CHARTER (THUÊ TÀU)
// =========================

export type TermCharterVoyage = {
  /** Tỷ lệ đã khai báo tại lệnh thuê tàu, không thay bằng hao hụt kho. */
  lossRatePercent?: number | null;
  qtyBasis?: string | null;
  productId?: UUID | null;
  receivingWarehouseId?: UUID | null;
  id: UUID;
  charterOrderNo: string;
  status: string;
  ownerName?: string | null;
  vesselName?: string | null;
  laycanFrom?: string | null;
  laycanTo?: string | null;
  freightRateVndPerLiter?: number | null;
  insuranceCount: number;
  insuranceVnd: number;
  inspectionCount: number;
  inspectionVnd: number;
};

export type TermCharterSummary = {
  voyages: TermCharterVoyage[];
  insuranceCount: number;
  insuranceVnd: number;
  inspectionCount: number;
  inspectionVnd: number;
};

// =========================
// BOSS SHEET
// =========================

/** Ô nhập của Bảng sếp; số lượng lấy từ phiếu giao nhận nên không gửi lên. */
export type TermBossSheetPayload = {
  billDate?: string;
  /** Bảng giá (tạm tính / chính thức): ngày mốc Platts T đã dùng khi lưu. */
  plattsBaseDate?: string;
  priceDays?: Array<{ quoteDate: string; priceUsdPerBbl: number }>;
  premiumUsdPerBbl?: number;
  specialConsumptionTaxUsdPerBbl?: number;
  fxRateDate?: string;
  fxRate?: number;
  envFeeVnd?: number;
  /** Quỹ bình ổn đ/lít: dương là trích, âm là chi. */
  inspectionInsuranceVnd?: number;
  fundVndPerLiter?: number;
  marginFeeVndPerLiter?: number;
  vatRate?: number;
  transportFeeVndPerLiter?: number;
  storageFeeVndPerLiter?: number;
  withdrawLossRatePercent?: number;
  retailPriceDate?: string;
  retailPriceVndPerLiter?: number;
  retailPrice2VndPerLiter?: number;
  retailPriceV15VndPerLiter?: number;
  note?: string;
};

// =========================
// CREATE PRICING
// =========================

export type CreateTermPricingPayload = {
  billDate: string;

  qtyBasisSelected: "ACTUAL" | "V15";

  qtyBasisLocked?: boolean;

  mopsAvgUsdPerBbl?: number;

  premiumUsdPerBbl?: number;

  specialConsumptionTaxUsdPerBbl?: number;

  plattsBaseDate?: string;

  plattsDaysBefore?: number;

  plattsDaysAfter?: number;

  priceDays?: TermPricingPriceDayPayload[];

  fxRateDate?: string;

  fxStage?: FxStageType;

  fxRate?: number;

  billBarrelQty?: number;

  tankQtyLiter?: number;

  insuranceRate?: number;

  insuranceAmountVnd?: number;

  inspectionFeeVnd?: number;

  transportFeeVnd?: number;

  storageFeeVnd?: number;

  transportLossRate?: number;

  transportLossAmountVnd?: number;

  transportDeductionVnd?: number;

  envTaxVndPerLiter?: number;

  extraCostVndPerLiter?: number;

  fundAdjustmentVndPerLiter?: number;

  retailPriceVndPerLiter?: number;

  contractPaymentRate?: number;

  bankGuaranteeRate?: number;
  /** Thuế suất VAT (%) của bảng. */
  vatRate?: number;
  /** Giá trị thanh toán theo đơn hàng nhập tay; bỏ trống = tự tính. */
  contractPaymentAmountInputVnd?: number;

  envTaxAmountVnd?: number;

  vatAmountVnd?: number;

  note?: string;

  receipts?: TermPricingReceiptPayload[];

  lines: TermPricingLinePayload[];

  costs?: TermPricingCostPayload[];
};

export type CreateTermPricingResult = TermPricingStage;

// =========================
// DETAIL
// =========================


// =========================
// WORKFLOW / PRINT
// =========================

export type TermWorkflowStepStatus = "DONE" | "CURRENT" | "WAITING";

export type TermWorkflowStep = {
  key: string;
  title: string;
  description?: string | null;
  status: TermWorkflowStepStatus;
  action?: TermNextAction | string | null;
};

export type TermWorkflow = {
  currentAction: TermNextAction | string;
  currentActionLabel: string;
  progress: number;
  missing: string[];
  steps: TermWorkflowStep[];
};

export type TermPrintDocumentStatus = "READY" | "WAITING";

export type TermPrintDocument = {
  key: string;
  title: string;
  description?: string | null;
  status: TermPrintDocumentStatus;
};

export type TermPurchaseOrderDetail = {
  id: UUID;

  orderNo: string;

  bizType: "TERM";

  orderType: "SINGLE";

  status: TermOrderStatus;

  termFlowType?: TermPurchaseFlowType;

  /** Kiểu giá: chuẩn (STS) hay Hải Linh. */
  pricingMethod?: "STANDARD" | "HAI_LINH";

  /** Nguồn gốc hàng hóa (danh mục Mua hàng). */
  goodsOriginId?: UUID | null;
  goodsOriginCode?: string | null;
  goodsOriginName?: string | null;

  priceOption?: "DISCOUNT" | "OFFICIAL" | null;
  supplierTaxCode?: string | null;
  supplierAddress?: string | null;

  /** Hóa đơn NCC theo đợt (kiểu Hải Linh). */
  supplierInvoices?: Array<{ id: string; invoiceSymbol: string | null; invoiceNo: string | null; invoiceDate: string | null; qtyActual: number | null; officialAmountBeforeVat: number | null; diffBeforeVat: number | null; adjustmentInvoiceNo: string | null; adjustmentInvoiceDate: string | null }>;

  orderDate: string;

  expectedDate?: string | null;

  supplierCustomerId: UUID;

  supplierName?: string | null;

  supplierCode?: string | null;

  supplierLocationId?: UUID | null;

  supplierLocationName?: string | null;

  contractNo?: string | null;

  contractId?: UUID | null;

  transportMode?: TermTransportMode | null;

  charterVessel?: boolean | null;

  deliveryLocation?: string | null;

  paymentNote?: string | null;

  note?: string | null;

  productSummary?: string;

  lineCount?: number;

  totalQty?: number | null;

  totalAmount?: number | null;

  premium?: number | null;

  lines: TermPurchaseOrderLine[];

  receipts: TermGoodsReceipt[];

  pricingRun?: TermPricingRun | null;

  pricingRuns: TermPricingRun[];

  shipments?: TermShipment[];

  logisticsCosts?: TermLogisticsCost[];

  termOrderDocuments?: TermOrderDocument[];

  /** Thuê tàu theo chuyến (vận hành nhập); mua hàng dùng tiền bảo hiểm và giám định cho bảng giá. */
  charter?: TermCharterSummary;

  termPaymentRequests?: TermPaymentRequest[];

  termBankInstructions?: TermBankInstruction[];

  termSettlementAdjustments?: TermSettlementAdjustment[];
  dossierItems?: TermDossierItemState[];
  dossierFiles?: TermDossierFile[];

  nextAction: TermNextAction;

  workflow?: TermWorkflow;

  printDocuments?: TermPrintDocument[];

  termPremiumUsdPerBbl?: number | null;

  createdAt: string;

  updatedAt: string;
};

export type CreateTermGoodsReceiptPayload = {
  purchaseOrderLineId: UUID;
  supplierLocationId?: UUID;
  productId: UUID;
  receiptDate: string;
  qty: number;
  billQty?: number;
  tankQty?: number;
  temporaryWithdrawQty?: number;
  billToTankLossQty?: number;
  billQtyV15?: number;
  tankQtyV15?: number;
  billToTankLossQtyV15?: number;
  billDate?: string;
  tankDate?: string;
  factoryBarrelQty?: number;
  receiptDocumentTemplate?: "TEMPLATE_1" | "TEMPLATE_2";
  sourceFile?: File;
  /** Tối đa 3 file chứng từ; file đầu là chứng từ gốc của phiếu. */
  sourceFiles?: File[];
  tempC?: number;
  density?: number;
  standardQtyV15?: number;
  vehicleId?: UUID;
  driverId?: UUID;
  shippingFee?: number;
  note?: string;
};

export type TermPurchaseOrderListResult = Paged<TermPurchaseOrderListItem> & { counts?: Record<TermListScope, number> };

export type ReceiptAdjustmentRequest = {
  id: string; goodsReceiptId: string; status: "PENDING" | "APPROVED" | "REJECTED" | "SUPERSEDED";
  reason: string; reviewNote?: string | null; requestedByName?: string; createdAt: string; reviewedAt?: string | null;
  beforeSnapshot: Record<string, any>; proposedSnapshot: Record<string, any>;
  receipt?: { id: string; receiptNo: string; warehouse: { name: string; code: string }; purchaseOrder?: { id: string; orderNo: string } };
};

export type TermReceiptAttachment = { id: string; fileName: string; fileUrl: string; mimeType?: string | null; sizeBytes?: number | null };

export type UpdateTermGoodsReceiptPayload =
  Partial<CreateTermGoodsReceiptPayload> & { relatedUpdatesConfirmed?: boolean; adjustmentReason?: string };


// =========================
// CONTRACT / TRANSPORT / LOGISTICS
// =========================

export type TermTransportMode = "SEA" | "PIPELINE" | "ROAD" | "TRUCK" | "BARGE" | "OTHER";

export const TERM_TRANSPORT_LABELS: Record<string, string> = { PIPELINE: "Đường ống", SEA: "Đường biển", ROAD: "Đường bộ (xe lấy tại kho NCC)" };

export type ValidateTermContractResult = {
  valid: boolean;
  /** Kiểu giá của NCC: HAI_LINH thì hồ sơ bắt đầu bằng đề nghị mua hàng, không có bảng giá tạm tính. */
  pricingMethod?: "STANDARD" | "HAI_LINH";
  reason?: string;
  message?: string;
  contract?: {
    id: UUID;
    code: string;
    name?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    status?: string | null;
  } | null;
};

export type TermShipment = {
  id: UUID;
  purchaseOrderId: UUID;
  transportMode: TermTransportMode;
  vesselName?: string | null;
  voyageNo?: string | null;
  blNo?: string | null;
  loadingPort?: string | null;
  dischargePort?: string | null;
  eta?: string | null;
  etd?: string | null;
  status?: string | null;
  note?: string | null;
};

export type TermLogisticsCostLine = {
  id: UUID;
  costType: string;
  amountBeforeVat?: number | null;
  vatRate?: number | null;
  vatAmount?: number | null;
  amountAfterVat?: number | null;
  amountVndBeforeVat?: number | null;
  isCapitalizedToCost?: boolean | null;
  /** Có giá trị khi dòng tự sang từ lệnh thuê tàu (cước, bảo hiểm, giám định, đại lý). */
  operationsSourceType?: string | null;
  note?: string | null;
};

export type TermLogisticsCost = {
  id: UUID;
  purchaseOrderId: UUID;
  shipmentId?: UUID | null;
  documentNo?: string | null;
  documentDate?: string | null;
  vendorName?: string | null;
  currency: string;
  fxRate?: number | null;
  totalBeforeVat?: number | null;
  totalVat?: number | null;
  totalAfterVat?: number | null;
  status: string;
  note?: string | null;
  lines: TermLogisticsCostLine[];
};

export type CreateTermShipmentPayload = {
  transportMode: TermTransportMode;
  vesselName?: string;
  voyageNo?: string;
  blNo?: string;
  loadingPort?: string;
  dischargePort?: string;
  eta?: string;
  etd?: string;
  surveyorName?: string;
  note?: string;
};

export type CreateTermLogisticsCostLinePayload = {
  costType: string;
  amountBeforeVat: number;
  vatRate?: number;
  amountVndBeforeVat?: number;
  isCapitalizedToCost?: boolean;
  note?: string;
};

export type CreateTermLogisticsCostPayload = {
  shipmentId?: UUID;
  /** Đối tác cung cấp dịch vụ (cước, bảo hiểm, giám định...). */
  vendorCustomerId?: UUID | null;
  documentNo?: string;
  documentDate?: string;
  vendorName?: string;
  currency?: string;
  fxRate?: number;
  note?: string;
  lines: CreateTermLogisticsCostLinePayload[];
};

export type UpdateTermShipmentPayload = Partial<CreateTermShipmentPayload>;
export type UpdateTermLogisticsCostPayload = Partial<CreateTermLogisticsCostPayload>;
