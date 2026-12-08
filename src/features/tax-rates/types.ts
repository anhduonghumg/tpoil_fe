/** Loại thuế ghi trên hóa đơn — đúng các nhãn MISA meInvoice nhận. */
export type VatRateKind = "RATE" | "KCT" | "KKKNT" | "KTPVDC" | "KTGTT"

export const VAT_KIND_OPTIONS: Array<{ value: VatRateKind; label: string; hint: string }> = [
  { value: "RATE", label: "Thuế suất %", hint: "0%, 5%, 8%, 10% hoặc mức khác (in KHAC:x%)" },
  { value: "KCT", label: "Không chịu thuế (KCT)", hint: "Hàng hóa, dịch vụ không chịu thuế GTGT" },
  { value: "KKKNT", label: "Không kê khai, tính nộp thuế (KKKNT)", hint: "Không phải kê khai, tính nộp thuế GTGT" },
  { value: "KTPVDC", label: "Không thuộc phạm vi điều chỉnh (KTPVDC)", hint: "Không thuộc phạm vi điều chỉnh của Luật thuế GTGT" },
  { value: "KTGTT", label: "Không tính vào giá tính thuế (KTGTT)", hint: "Khoản không tính vào giá tính thuế GTGT" },
]

const STANDARD_RATES = [0, 5, 8, 10]

/** Nhãn sẽ ghi lên hóa đơn điện tử cho một mức thuế. */
export function vatInvoiceLabel(rate: Pick<VatRate, "kind" | "rate" | "isExempt">) {
  const kind = rate.kind ?? (rate.isExempt ? "KCT" : "RATE")
  if (kind !== "RATE") return kind
  const percent = Number(rate.rate)
  return STANDARD_RATES.includes(percent) ? `${percent}%` : `KHAC:${percent}%`
}

export type VatRate = {
  id: string
  name: string
  rate: number | string
  kind: VatRateKind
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
  vatRate: Pick<VatRate, "id" | "name" | "rate" | "isExempt" | "kind">
}

export type UpsertVatRatePeriodPayload = {
  vatRateId: string
  effectiveFrom: string
  effectiveTo?: string | null
  note?: string | null
}

export type UpsertVatRatePayload = {
  name: string
  kind: VatRateKind
  rate: number
  isActive?: boolean
  isDefault?: boolean
  sortOrder?: number
}
