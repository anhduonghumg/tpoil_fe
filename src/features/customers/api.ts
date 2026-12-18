// features/customers/api.ts
import { apiCall } from "../../shared/lib/api";
import { ApiResponse, Paged } from "../../shared/lib/types";
import { Contract } from "../contracts/types";
import type {
  AssignContractsResult,
  AttachableContractBrief,
  Customer,
  CustomerAddress,
  CustomerBulkUpdatePayload,
  CustomerContractBrief,
  CustomerGroupOption,
  CustomerListQuery,
  MerchantRole,
  MerchantRolePeriod,
  PartyBankAccount,
  CustomerOverview,
  CustomerPurchaseDefaults,
  UpdateCustomerPurchaseDefaultsPayload,
} from "./types";

export const CustomersApi = {
  list: (query: CustomerListQuery) =>
    apiCall<ApiResponse<Paged<Customer>>>("customer.list", { query }).then(
      (r) => r.data!.data,
    ),

  detail: (id: string) =>
    apiCall<ApiResponse<Customer>>("customer.detail", { params: { id } }).then(
      (r) => r.data!,
    ),

  overview: (id: string) =>
    apiCall<ApiResponse<CustomerOverview>>("customer.overview", {
      params: { id },
    }).then((r) => r.data!),

  create: (data: Partial<Customer>) =>
    apiCall<ApiResponse<Customer>>("customer.create", { data }).then(
      (r) => r.data!,
    ),

  update: (id: string, data: Partial<Customer>) =>
    apiCall<ApiResponse<Customer>>("customer.update", {
      params: { id },
      data,
    }).then((r) => r.data!),

  bulkUpdate: (data: CustomerBulkUpdatePayload) =>
    apiCall<ApiResponse<{ updated: number }>>("customer.bulkUpdate", { data }).then((r) => r.data!.data!),

  delete: (id: string) =>
    apiCall<ApiResponse<null>>("customer.delete", { params: { id } }).then(
      (r) => r.data!,
    ),
  generateCode: () =>
    apiCall<ApiResponse<{ customerId: string }>>(
      "customer.generateCode",
      {},
    ).then((r) => r.data!.data),

  contracts: (customerId: string) =>
    apiCall<ApiResponse<Contract[]>>("customer.contracts", {
      params: { id: customerId },
    }).then((r) => r.data),

  /** Lấy danh sách HĐ đã gán cho 1 khách (sidebar) */
  getCustomerContracts(customerId: string): Promise<CustomerContractBrief[]> {
    return apiCall<ApiResponse<CustomerContractBrief[]>>(
      "contracts.byCustomer",
      { params: { customerId } },
    ).then((r) => r.data.data ?? []);
  },

  /** Lấy danh sách HĐ có thể gán cho khách (modal) */
  getAttachableContracts(opts: {
    customerId: string;
    keyword?: string;
    page?: number;
    pageSize?: number;
  }): Promise<Paged<AttachableContractBrief>> {
    return apiCall<ApiResponse<Paged<AttachableContractBrief>>>(
      "contracts.attachable",
      {
        query: {
          customerId: opts.customerId,
          keyword: opts.keyword ?? "",
          page: opts.page ?? 1,
          pageSize: opts.pageSize ?? 10,
        },
      },
    ).then((r) => r.data!.data as Paged<AttachableContractBrief>);
  },

  /** Gán nhiều HĐ cho 1 khách */
  assignContracts(
    customerId: string,
    contractIds: string[],
  ): Promise<AssignContractsResult> {
    return apiCall<ApiResponse<AssignContractsResult>>(
      "customer.assignContracts",
      {
        params: { id: customerId },
        data: { contractIds },
      },
    ).then((r) => r.data!.data as AssignContractsResult);
  },

  /** Gỡ gán 1 HĐ khỏi 1 khách */
  unassignContracts(
    customerId: string,
    contractIds: string[],
  ): Promise<AssignContractsResult> {
    return apiCall<ApiResponse<AssignContractsResult>>(
      "customer.unassignContract",
      {
        params: { id: customerId },
        data: { contractIds },
      },
    ).then((r) => r.data!.data as AssignContractsResult);
  },

  customerGroupsSelect(keyword?: string): Promise<CustomerGroupOption[]> {
    return apiCall<ApiResponse<CustomerGroupOption[]>>(
      "customerGroups.select",
      {
        query: { keyword: keyword ?? "" },
      },
    ).then((r) => (r.data.data ?? []) as CustomerGroupOption[]);
  },

  // ---- Addresses ----
  listAddresses: (customerId: string): Promise<CustomerAddress[]> =>
    apiCall<ApiResponse<CustomerAddress[]>>("customerAddresses.list", {
      params: { customerId },
    }).then((r) => (r.data!.data ?? []) as CustomerAddress[]),

  createAddress: (
    customerId: string,
    data: Pick<CustomerAddress, "validFrom" | "addressLine"> & {
      validTo?: string | null;
      note?: string | null;
    },
  ): Promise<CustomerAddress> =>
    apiCall<ApiResponse<CustomerAddress>>("customerAddresses.create", {
      params: { customerId },
      data,
    }).then((r) => r.data!.data as CustomerAddress),

  updateAddress: (
    customerId: string,
    addressId: string,
    data: Partial<
      Pick<CustomerAddress, "validFrom" | "addressLine" | "validTo" | "note">
    >,
  ): Promise<CustomerAddress> =>
    apiCall<ApiResponse<CustomerAddress>>("customerAddresses.update", {
      params: { customerId, addressId },
      data,
    }).then((r) => r.data!.data as CustomerAddress),

  deleteAddress: (
    customerId: string,
    addressId: string,
  ): Promise<CustomerAddress> =>
    apiCall<ApiResponse<CustomerAddress>>("customerAddresses.delete", {
      params: { customerId, addressId },
    }).then((r) => r.data!.data as CustomerAddress),

  getPurchaseDefaults: (id: string) =>
    apiCall<ApiResponse<CustomerPurchaseDefaults>>(
      "customer.purchaseDefaults",
      {
        params: { id },
      },
    ).then((r) => r.data?.data ?? (r.data as any)),

  updatePurchaseDefaults: (
    id: string,
    payload: UpdateCustomerPurchaseDefaultsPayload,
  ) =>
    apiCall<ApiResponse<CustomerPurchaseDefaults>>(
      "customer.updatePurchaseDefaults",
      {
        params: { id },
        data: payload,
      },
    ).then((r) => r.data?.data ?? (r.data as any)),

  // ---- Tài khoản ngân hàng ----
  listBankAccounts: (customerId: string): Promise<PartyBankAccount[]> =>
    apiCall<ApiResponse<PartyBankAccount[]>>("partyBankAccounts.list", {
      params: { customerId },
    }).then((r) => (r.data?.data ?? []) as PartyBankAccount[]),

  createBankAccount: (
    customerId: string,
    data: PartyBankAccount,
  ): Promise<PartyBankAccount> =>
    apiCall<ApiResponse<PartyBankAccount>>("partyBankAccounts.create", {
      params: { customerId },
      data,
    }).then((r) => r.data!.data as PartyBankAccount),

  updateBankAccount: (
    customerId: string,
    accountId: string,
    data: Partial<PartyBankAccount>,
  ): Promise<PartyBankAccount> =>
    apiCall<ApiResponse<PartyBankAccount>>("partyBankAccounts.update", {
      params: { customerId, accountId },
      data,
    }).then((r) => r.data!.data as PartyBankAccount),

  /** Tài khoản đã gắn đề nghị thanh toán chỉ được ngừng sử dụng, không xóa hẳn. */
  deleteBankAccount: (
    customerId: string,
    accountId: string,
  ): Promise<{ deleted: boolean; message: string }> =>
    apiCall<ApiResponse<{ deleted: boolean; message: string }>>(
      "partyBankAccounts.delete",
      { params: { customerId, accountId } },
    ).then((r) => r.data!.data as { deleted: boolean; message: string }),

  merchantRole: (id: string) =>
    apiCall<ApiResponse<MerchantRolePeriod[]>>("customer.merchantRole", {
      params: { id },
    }).then((r) => r.data?.data ?? []),

  setMerchantRole: (
    id: string,
    payload: { merchantRole: MerchantRole | null; effectiveFrom?: string },
  ) =>
    apiCall<ApiResponse<MerchantRolePeriod[]>>("customer.setMerchantRole", {
      params: { id },
      data: payload,
    }).then((r) => r.data?.data ?? []),
};
