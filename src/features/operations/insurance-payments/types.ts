export type PaymentPrintSigner = { title: string; name: string };

export type PaymentPrintLine = {
  content: string;
  qty: number | null;
  unitPrice: number | null;
  amount: number;
  vatAmount: number;
  total: number;
  note: string;
};

/** Câu chữ phiếu in đã điền số liệu, lưu theo từng đề nghị (sửa riêng cho phiếu đó). */
export type PaymentPrintContent = {
  title: string;
  place: string;
  recipients: string[];
  summary: string;
  lines: PaymentPrintLine[];
  commitment: string;
  signers: PaymentPrintSigner[];
};

/** Mẫu lưu trong hệ thống: câu chữ có chỗ điền {…}. */
export type PaymentPrintTemplateContent = {
  title: string;
  place: string;
  recipients: string[];
  summary: string;
  lineContent: string;
  lineNote: string;
  commitment: string;
  signers: PaymentPrintSigner[];
};

export type PaymentRequestStatus =
  | "PENDING_APPROVAL"
  | "REJECTED"
  | "APPROVED"
  | "BANK_VERIFIED"
  | "BANK_RETURNED"
  | "PARTIALLY_PAID"
  | "PAID"
  | "CANCELLED";

/** Tình trạng thanh toán gắn trên từng dòng bảo hiểm. */
export type InsurancePaymentSummary = {
  id: string;
  requestNo: string;
  status: PaymentRequestStatus;
  amountVnd: number;
  paidAmountVnd: number;
  reconciled: boolean;
  proofFileUrl: string | null;
  reason: string | null;
};

export type InsurancePaymentRequest = {
  id: string;
  requestNo: string;
  requestDate: string;
  status: PaymentRequestStatus;
  paymentDeadline: string | null;
  requesterName: string | null;
  requesterDepartment: string | null;
  beneficiaryName: string;
  beneficiaryAccountNo: string | null;
  beneficiaryAccountName: string | null;
  beneficiaryBankName: string | null;
  invoiceNo: string | null;
  note: string | null;
  amountVnd: number;
  approvalNote: string | null;
  approvedAt: string | null;
  returnedReason: string | null;
  editable: boolean;
  printContent: PaymentPrintContent;
  payment: InsurancePaymentSummary;
};

export type InsurancePaymentDraft = {
  insurance: {
    id: string;
    policyNo: string | null;
    policyDate: string | null;
    premiumAmount: number;
    vatRate: number | null;
    vatAmount: number;
    insuranceCompany: { id: string; code: string | null; name: string };
    charterOrder: { id: string; charterOrderNo: string; termOrderNo: string | null; vesselName: string | null };
  };
  accounts: Array<{ id: string; accountNo: string; accountName: string; bankName: string; isDefault: boolean }>;
  request: InsurancePaymentRequest | null;
  defaults: {
    requestDate: string;
    paymentDeadline: string | null;
    requesterName: string;
    requesterDepartment: string;
    beneficiaryName: string;
    beneficiaryAccountNo: string | null;
    beneficiaryAccountName: string | null;
    beneficiaryBankName: string | null;
    invoiceNo: string | null;
    note: string | null;
    printContent: PaymentPrintContent;
  };
};

export type PaymentPrintHeader = {
  requestNo?: string | null;
  requestDate?: string | null;
  requesterName?: string | null;
  requesterDepartment?: string | null;
  beneficiaryName?: string | null;
  beneficiaryAccountNo?: string | null;
  beneficiaryBankName?: string | null;
};
