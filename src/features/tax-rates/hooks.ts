import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { VatRatesApi } from "./api"
import type { UpsertVatRatePayload, UpsertVatRatePeriodPayload } from "./types"

const key = ["vat-rates"] as const

export const useVatRates = () =>
  useQuery({ queryKey: key, queryFn: VatRatesApi.list })

export const useVatRatesSelect = () =>
  useQuery({ queryKey: [...key, "select"], queryFn: VatRatesApi.select })

export const useCreateVatRate = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: UpsertVatRatePayload) => VatRatesApi.create(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}

export const useUpdateVatRate = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<UpsertVatRatePayload> }) => VatRatesApi.update(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}

export const useDeleteVatRate = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: VatRatesApi.delete,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  })
}

/* ===== Lịch sử áp dụng ===== */

const periodKey = [...key, "periods"] as const

export const useVatRatePeriods = () =>
  useQuery({ queryKey: periodKey, queryFn: VatRatesApi.periods })

/** Lưu mốc làm đổi "VAT hiện tại" nên làm mới cả danh mục lẫn lịch sử. */
const useInvalidateVat = () => {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: key })
}

export const useSaveVatRatePeriod = () => {
  const invalidate = useInvalidateVat()
  return useMutation({
    mutationFn: ({ id, data }: { id?: string; data: UpsertVatRatePeriodPayload }) =>
      id ? VatRatesApi.updatePeriod(id, data) : VatRatesApi.createPeriod(data),
    onSuccess: invalidate,
  })
}

export const useDeleteVatRatePeriod = () => {
  const invalidate = useInvalidateVat()
  return useMutation({
    mutationFn: VatRatesApi.deletePeriod,
    onSuccess: invalidate,
  })
}
