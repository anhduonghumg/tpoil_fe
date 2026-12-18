// features/customers/types.ts
export type CustomerType = "B2B" | "B2C" | "Distributor" | "Other";
export type CustomerStatus = "Active" | "Inactive" | "Blacklisted";
export type CustomerRole = "Agent" | "Retail" | "Wholesale" | "Other";
export type PartyType = "SUPPLIER" | "CUSTOMER" | "INTERNAL";
export type OperationalPartnerRole =
  | "SHIP_OWNER"
  | "SEA_CARRIER"
  | "SURVEYOR"
  | "SHIPPING_AGENT"
  | "INSURER"
  | "STORAGE_LESSOR"
  | "ROAD_CARRIER"
  | "OTHER";
export type PartnerRole = PartyType | OperationalPartnerRole;

export interface Customer {
  id: string;
  code: string;
  name: string;

  type: CustomerType;
  partyType: PartyType;
  merchantRole?: MerchantRole | null;
  /** Tên đầy đủ của loại thương nhân; chỉ API overview trả về. */
  merchantLabel?: string | null;
  roles?: CustomerRole[];
  partnerRoles?: OperationalPartnerRole[];

  status: CustomerStatus;

  taxCode?: string | null;
  taxVerified?: boolean;
  taxSource?: string | null;

  billingAddress?: string | null;
  shippingAddress?: string | null;

  contactEmail?: string | null;
  contactPhone?: string | null;
  /** Bản sao của tài khoản mặc định trong `bankAccounts`, backend tự đồng bộ. */
  bankAccountNo?: string | null;
  bankAccounts?: PartyBankAccount[];

  /** Ngày loại thương nhân mới bắt đầu có hiệu lực (chỉ dùng khi gửi lên). */
  merchantEffectiveFrom?: string;
  /** Ngày người phụ trách mới bắt đầu phụ trách (khi đổi người phụ trách); trống = hôm nay. */
  ownersEffectiveFrom?: string;
  /** Ngày áp dụng riêng từng vai trò phụ trách (SALES, ACCOUNTING, DOCUMENT, LEGAL, MANAGER). */
  ownerEffectiveDates?: Partial<Record<"SALES" | "ACCOUNTING" | "DOCUMENT" | "LEGAL" | "MANAGER", string>>;
  /** Các kỳ phân loại thương nhân, mới nhất trước; chỉ có ở API chi tiết. */
  merchantHistory?: MerchantRolePeriod[];

  /**
   * Hạn mức và kỳ thanh toán thuộc màn Quản lý công nợ (có kiểm quyền, lý do và lịch sử).
   * Ở đây chỉ để đọc, form hồ sơ đối tác không gửi lên.
   */
  creditLimit?: number | null;
  paymentTermDays?: number | null;

  salesOwnerEmpId?: string | null;
  accountingOwnerEmpId?: string | null;
  legalOwnerEmpId?: string | null;
  groupId?: string | null;
  documentOwnerEmpId?: string | null;
  /** Người quản lý khách. */
  managerOwnerEmpId?: string | null;

  salesOwnerName?: string | null;
  accountingOwnerName?: string | null;
  documentOwnerName?: string | null;
  managerOwnerName?: string | null;

  isCustomer: boolean;
  isSupplier: boolean;
  isInternal: boolean;

  note?: string | null;

  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

/**
 * Tài khoản ngân hàng của đối tác. Một nhà cung cấp thường có nhiều tài khoản, và đề
 * nghị thanh toán chọn tài khoản thụ hưởng trong số này.
 */
export interface PartyBankAccount {
  id?: string;
  bankName: string;
  bankCode?: string | null;
  accountNo: string;
  accountName: string;
  isDefault?: boolean;
  isActive?: boolean;
}

export interface CustomerGroupOption {
  id: string;
  code: string;
  name?: string | null;
}
export interface CustomerAddress {
  id: string;
  customerId: string;
  validFrom: string;
  validTo?: string | null;
  addressLine: string;
  note?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type ContractStatus =
  | "Draft"
  | "Pending"
  | "Active"
  | "Terminated"
  | "Cancelled";

export type RiskLevel = "Low" | "Medium" | "High";

export interface CustomerContractOverviewItem {
  id: string;
  code: string;
  name: string;

  startDate: string;
  endDate: string;

  status: ContractStatus;
  riskLevel: RiskLevel;

  paymentTermDays?: number | null;
  creditLimitOverride?: string | null;

  renewalOfId?: string | null;
}

export interface AssignableContract {
  id: string;
  code: string;
  name: string;

  contractTypeName?: string;

  startDate: string;
  endDate: string;

  status: ContractStatus;
  riskLevel: RiskLevel;
}

export interface CustomerContractGroups {
  active: CustomerContractOverviewItem[];
  expired: CustomerContractOverviewItem[];
  upcoming: CustomerContractOverviewItem[];
  cancelled: CustomerContractOverviewItem[];
  terminated: CustomerContractOverviewItem[];
}

export interface CustomerOverview {
  customer: Customer;
  contracts: CustomerContractGroups;

  debtSummary?: {
    totalReceivable: number;
    overdue: number;
    lastUpdated: string;
  };

  inventorySummary?: {
    totalStock: number;
    totalValue: number;
    lastUpdated: string;
  };
}

export interface CustomerListQuery {
  code?: string;
  name?: string;
  taxCode?: string;
  billingAddress?: string;
  keyword?: string;
  status?: CustomerStatus;
  // partyType?: PartyType;
  role?: PartnerRole;
  salesOwnerEmpId?: string;
  accountingOwnerEmpId?: string;
  documentOwnerEmpId?: string;
  managerOwnerEmpId?: string;
  page?: number;
  pageSize?: number;
}

export interface CustomerContract {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  riskLevel: string;
}

export interface AttachableContract {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  contractType: { name: string };
  riskLevel: string;
  status: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CustomerContractBrief {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  riskLevel: string;
}

export interface AttachableContractBrief {
  id: string;
  code: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  riskLevel: string;
  contractType: { name: string };
}

export interface AssignContractsResult {
  customerId: string;
  assigned: string[];
  failed: { contractId: string; code: string; reason: string }[];
}

export interface CustomerPurchaseDefaults {
  id: string;
  code: string;
  fullName: string;
  shortName?: string | null;
  defaultPurchaseContractNo?: string | null;
  defaultDeliveryLocation?: string | null;
  updatedAt: string;
}

export interface UpdateCustomerPurchaseDefaultsPayload {
  defaultPurchaseContractNo?: string;
  defaultDeliveryLocation?: string;
}

export interface CustomerListQuery {
  keyword?: string;
  status?: CustomerStatus;
  // partyType?: PartyType;
  role?: PartnerRole;
  salesOwnerEmpId?: string;
  accountingOwnerEmpId?: string;
  documentOwnerEmpId?: string;
  managerOwnerEmpId?: string;
  page?: number;
  pageSize?: number;
}

/**
 * Mã loại thương nhân xăng dầu trong danh mục (Cài đặt → Loại thương nhân), VD TNPP, TNDM, MBTTBB.
 * Chiều được phép giao dịch của từng loại nằm trong danh mục (features/merchant-types).
 */
export type MerchantRole = string;

/** Một kỳ phân loại: loại nào áp dụng từ ngày nào đến ngày nào. */
export type MerchantRolePeriod = {
  id: string;
  role: MerchantRole;
  label: string;
  validFrom: string;
  validTo: string | null;
  note?: string | null;
  isCurrent: boolean;
};

/** Sửa nhiều đối tác: chỉ trường được gửi mới bị đổi; null = bỏ trống. */
export interface CustomerBulkUpdatePayload {
  ids: string[];
  merchantRole?: MerchantRole | null;
  merchantEffectiveFrom?: string;
  addPartnerRoles?: OperationalPartnerRole[];
  removePartnerRoles?: OperationalPartnerRole[];
  salesOwnerEmpId?: string;
  accountingOwnerEmpId?: string;
  legalOwnerEmpId?: string;
  documentOwnerEmpId?: string | null;
  managerOwnerEmpId?: string | null;
  ownerEffectiveDates?: Partial<Record<"SALES" | "ACCOUNTING" | "DOCUMENT" | "LEGAL" | "MANAGER", string>>;
}
