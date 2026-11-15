export type CommercialLotLifecycle =
  | "PENDING_APPROVAL"
  | "PENDING_INVOICE"
  | "PENDING_PAYMENT"
  | "READY_TO_WITHDRAW"
  | "WITHDRAWING"
  | "COMPLETED"
  | "CANCELLED";

export type CommercialLotStockState =
  | "EXPORTABLE"
  | "TEMPORARY_EXPORT"
  | "NON_EXPORTABLE";

export type CommercialLotPosition = {
  id: string;
  purchaseOrderLineId: string;
  supplierCustomerId: string;
  plannedWarehouseId?: string | null;
  plannedWarehouseAreaId?: string | null;
  productId: string;
  invoicedQty: string;
  withdrawnQty: string;
  accountingValue: string;
  stockState: CommercialLotStockState;
  releaseCode?: "TP" | "NCC" | null;
};

export type CommercialLotOrderLine = {
  id: string;
  lineNo: number;
  productId: string;
  orderedQty: string;
  actualReceivedQty?: string | null;
  unitPrice?: string | null;
  taxRate?: string | null;
  discountAmount?: string | null;
  product?: {
    id: string;
    code: string;
    name: string;
    uom: "LITER" | "KG" | "UNIT";
  };
  receivingWarehouse?: {
    id: string;
    code: string;
    name: string;
  } | null;
  plannedReceivingArea?: {
    id: string;
    code: string;
    name: string;
  } | null;
  commercialLotPosition?: CommercialLotPosition | null;
};

export type CommercialLotWithdrawal = {
  id: string;
  withdrawalNo: string;
  withdrawalDate: string;
  status: "DRAFT" | "CONFIRMED" | "CANCELLED";
  note?: string | null;
  confirmedAt?: string | null;
  destinationWarehouse: {
    id: string;
    code: string;
    name: string;
  };
  lines: Array<{
    id: string;
    lineNo: number;
    actualQty: string;
    v15Qty?: string | null;
    temperatureC?: string | null;
    density?: string | null;
    destinationWarehouse?: {
      id: string;
      code: string;
      name: string;
    } | null;
    commercialLotPosition: CommercialLotPosition & {
      product: {
        id: string;
        code: string;
        name: string;
        uom: "LITER" | "KG" | "UNIT";
      };
    };
  }>;
};

export type CommercialLotPurchase = {
  id: string;
  orderNo: string;
  orderDate: string;
  expectedDate?: string | null;
  status: "DRAFT" | "APPROVED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  paymentMode: "PREPAID" | "POSTPAID";
  releaseCode?: "TP" | "NCC" | null;
  note?: string | null;
  lifecycle: CommercialLotLifecycle;
  supplier: {
    id: string;
    code: string;
    name: string;
    taxCode?: string | null;
    bankAccountNo?: string | null;
  };
  contract?: {
    id: string;
    code: string;
    name: string;
    startDate: string;
    endDate: string;
  } | null;
  quantities: {
    orderedQty: number;
    invoicedQty: number;
    withdrawnQty: number;
    /** Còn phải rút theo số đặt. */
    remainingToWithdraw: number;
    /** Đã có hóa đơn, chưa rút. */
    withdrawableQty: number;
    /** Chưa có hóa đơn. */
    uninvoicedQty: number;
    accountingValue: number;
  };
  /** Bộ hồ sơ 4 mục: đánh dấu bản giấy và file đính kèm (cùng bảng với hồ sơ TERM). */
  termDossierItems?: LotDossierItemState[];
  termDossierFiles?: LotDossierFile[];
  /** Việc đang mở trong hộp việc (Việc của tôi), việc tới lượt sớm nhất trước. */
  openTasks?: CommercialLotOpenTask[];
  approvedAt?: string | null;
  createdAt?: string;
  /** Thanh toán đơn lô chạy riêng, đứng trước hóa đơn: đề nghị theo đơn, tiền chi tự trừ vào hóa đơn. */
  payment: {
    /** Tổng tiền theo đơn (sau chiết khấu, gồm thuế). */
    orderAmount: number;
    /** Tổng hóa đơn NCC đã ghi sổ. */
    invoicedAmount: number;
    /** Hóa đơn − đơn (dương = hóa đơn lớn hơn). */
    invoiceDifferenceAmount: number;
    /** Phải trả = max(tổng đơn, tổng hóa đơn). */
    payableAmount: number;
    paidAmount: number;
    outstandingAmount: number;
    invoiceOutstandingAmount: number;
    /** Tiền đã chi theo đơn, chưa có hóa đơn để trừ. */
    unappliedPrepaidAmount: number;
    requestedAmount: number;
    unrequestedAmount: number;
    isPaid: boolean;
  };
  lines: CommercialLotOrderLine[];
  supplierInvoices: Array<{
    id: string;
    invoiceNo: string;
    invoiceSymbol?: string | null;
    invoiceDate: string;
    status: "DRAFT" | "POSTED" | "VOIDED";
    totalAmount: string;
    sourceFileName?: string | null;
    sourceFileUrl?: string | null;
    lines?: Array<{ id: string; purchaseOrderLineId?: string | null; actualQty?: string | null }>;
    openItem?: {
      id: string;
      status: "OPEN" | "PARTIALLY_SETTLED" | "SETTLED" | "VOIDED";
      originalAmount: string;
      outstandingAmount: string;
    } | null;
  }>;
  termPaymentRequests: Array<{
    id: string;
    supplierInvoiceId?: string | null;
    requestNo: string;
    requestDate: string;
    amountVnd: string;
    status: "DRAFT" | "PENDING_BANK_PLAN" | "PENDING_DIRECTOR_APPROVAL" | "APPROVED" | "DIRECTOR_REJECTED" | "SUBMITTED" | "BANK_VERIFIED" | "BANK_RETURNED" | "IN_BATCH" | "SENT_TO_BANK" | "PAID" | "PARTIALLY_PAID" | "CANCELLED";
    beneficiaryAccountNo?: string | null;
    beneficiaryAccountName?: string | null;
    approvalNote?: string | null;
    bankCheckNote?: string | null;
    returnedReason?: string | null;
    payments?: CommercialPayment[];
    supplierInvoice?: { id: string; invoiceNo: string } | null;
  }>;
  commercialLotWithdrawals: CommercialLotWithdrawal[];
};

export type CommercialPayment = {
  id: string;
  fundingSource?: "OWN_BANK" | "DIRECT_DISBURSEMENT";
  amountVnd: string;
  paidAt: string;
  lenderBankName?: string | null;
  creditFacilityRef?: string | null;
  disbursementNo?: string | null;
  proofFileUrl?: string | null;
  proofFileName?: string | null;
  note?: string | null;
  sourceBankAccount?: {
    id: string;
    bankCode: string;
    bankName?: string | null;
    accountNo: string;
  } | null;
};

export type CommercialPaymentRequest = {
  id: string;
  purchaseOrderId: string;
  requestNo: string;
  requestDate: string;
  amountVnd: string;
  paidAmount: string;
  remainingAmount: string;
  quantity: string;
  status: CommercialLotPurchase["termPaymentRequests"][number]["status"];
  beneficiaryAccountNo?: string | null;
  beneficiaryAccountName?: string | null;
  beneficiaryBankName?: string | null;
  approvalNote?: string | null;
  bankCheckNote?: string | null;
  returnedReason?: string | null;
  purchaseOrder: {
    id: string;
    orderNo: string;
    supplier: { code: string; name: string };
  };
  supplierInvoice?: { id: string; invoiceNo: string; invoiceDate: string } | null;
  payments: CommercialPayment[];
};

export type LotDossierItemState = {
  itemNo: number;
  hasPhoto: boolean;
  hasOriginal: boolean;
  bothSigned: boolean;
};

export type LotDossierFile = {
  id: string;
  itemNo: number;
  fileName: string;
  fileUrl: string;
  fileChecksum?: string | null;
  sizeBytes?: number | null;
  createdAt: string;
};

export type CommercialLotOpenTask = {
  stepKey: string;
  title: string;
  departmentKey: string;
  status: "OPEN" | "IN_PROGRESS";
  availableAt: string;
  expectedAt: string;
  note?: string | null;
};

export type CommercialLotListResult = {
  items: CommercialLotPurchase[];
  total: number;
  page: number;
  limit: number;
  /** Số đơn theo tab: ALL, MINE (cần xử lý), WITHDRAW (rút lô) và từng trạng thái. */
  counts?: Record<string, number>;
};

export type CommercialLotListQuery = {
  keyword?: string;
  supplierCustomerId?: string;
  /** Trạng thái, hoặc nhóm: MINE (cần xử lý), WITHDRAW (rút lô), ALL. */
  lifecycle?: CommercialLotLifecycle | "MINE" | "WITHDRAW" | "ALL";
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
};

export type CommercialLotWithdrawalQueueItem = CommercialLotWithdrawal & {
  purchaseOrder: {
    id: string;
    orderNo: string;
    supplier: { code: string; name: string };
  };
};

export type CommercialLotWithdrawalListResult = {
  items: CommercialLotWithdrawalQueueItem[];
  total: number;
  page: number;
  limit: number;
};

export type CommercialLotWithdrawalListQuery = {
  keyword?: string;
  status?: "DRAFT" | "CONFIRMED" | "CANCELLED";
  page?: number;
  limit?: number;
};

export type CreateLotWithdrawalPayload = {
  withdrawalNo: string;
  /** Kho đích cấp phiếu, chỉ dùng để tương thích dữ liệu cũ. */
  destinationWarehouseId?: string;
  withdrawalDate: string;
  note?: string;
  lines: Array<{
    commercialLotPositionId: string;
    destinationWarehouseId: string;
    actualQty: number;
    v15Qty?: number;
    temperatureC?: number;
    density?: number;
  }>;
};

export type ActivePurchaseContractResult = {
  level: "info" | "warning";
  code: "CONTRACT_OK" | "CONTRACT_NONE" | "CONTRACT_EXPIRING_SOON";
  message: string;
  contractId?: string;
  contractCode?: string;
  contractName?: string;
  startDate?: string;
  endDate?: string;
};
