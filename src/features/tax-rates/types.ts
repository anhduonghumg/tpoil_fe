export type VatRate = {
  id: string
  name: string
  rate: number | string
  isExempt: boolean
  isActive: boolean
  isDefault: boolean
  sortOrder: number
}

/** Một mốc áp dụng thuế GTGT; effectiveTo null là đang áp dụng tới nay. */
export type VatRatePeriod = {
  id: string
  vatRateId: string
  effectiveFrom: string
  effectiveTo: string | null
  note: string | null
  vatRate: Pick<VatRate, "id" | "name" | "rate" | "isExempt">
}

export type UpsertVatRatePeriodPayload = {
  vatRateId: string
  effectiveFrom: string
  effectiveTo?: string | null
  note?: string | null
}

export type UpsertVatRatePayload = {
  name: string
  rate: number
  isExempt?: boolean
  isActive?: boolean
  isDefault?: boolean
  sortOrder?: number
}
