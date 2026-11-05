import { apiCall } from "../../shared/lib/api"
import type { ApiResponse } from "../../shared/lib/types"
import type { UpsertVatRatePayload, UpsertVatRatePeriodPayload, VatRate, VatRatePeriod } from "./types"

export const VatRatesApi = {
  list: () =>
    apiCall<ApiResponse<VatRate[]> | VatRate[]>("vatRates.list").then(
      (result) => (result.data as any)?.data ?? result.data ?? [],
    ),
  select: () =>
    apiCall<ApiResponse<VatRate[]> | VatRate[]>("vatRates.select").then(
      (result) => (result.data as any)?.data ?? result.data ?? [],
    ),
  create: (data: UpsertVatRatePayload) =>
    apiCall<ApiResponse<VatRate> | VatRate>("vatRates.create", { data }).then(
      (result) => (result.data as any)?.data ?? result.data,
    ),
  update: (id: string, data: Partial<UpsertVatRatePayload>) =>
    apiCall<ApiResponse<VatRate> | VatRate>("vatRates.update", {
      params: { id },
      data,
    }).then((result) => (result.data as any)?.data ?? result.data),
  delete: (id: string) =>
    apiCall<ApiResponse<{ id: string }>>("vatRates.delete", {
      params: { id },
    }),
  periods: () =>
    apiCall<ApiResponse<VatRatePeriod[]> | VatRatePeriod[]>("vatRates.periods").then(
      (result) => (result.data as any)?.data ?? result.data ?? [],
    ),
  createPeriod: (data: UpsertVatRatePeriodPayload) =>
    apiCall<ApiResponse<VatRatePeriod> | VatRatePeriod>("vatRates.createPeriod", { data }).then(
      (result) => (result.data as any)?.data ?? result.data,
    ),
  updatePeriod: (id: string, data: Partial<UpsertVatRatePeriodPayload>) =>
    apiCall<ApiResponse<VatRatePeriod> | VatRatePeriod>("vatRates.updatePeriod", { params: { id }, data }).then(
      (result) => (result.data as any)?.data ?? result.data,
    ),
  deletePeriod: (id: string) =>
    apiCall<ApiResponse<{ id: string }>>("vatRates.deletePeriod", { params: { id } }),
}
