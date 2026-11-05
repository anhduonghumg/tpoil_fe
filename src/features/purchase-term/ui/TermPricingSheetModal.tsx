import React, { useEffect, useMemo, useState } from "react";
import { Button, DatePicker, Form, Input, InputNumber, message, Modal, Select, Space, Tag, Typography, Upload } from "antd";
import { UploadOutlined } from "@ant-design/icons";
import dayjs, { Dayjs } from "dayjs";
import type { CreateTermPricingPayload, TermPricingStage, TermPurchaseOrderDetail, TermPricingStageType } from "../types";
import { TermPurchaseOrdersApi } from "../api";
import { notifyApiError } from "../../../shared/lib/notification";

const { Text } = Typography;

type SheetPricingKind = Extract<TermPricingStageType, "ESTIMATE" | "BILL_NORMALIZE" | "FINAL">;

type PriceDayForm = {
  quoteDate?: Dayjs;
  priceUsdPerBbl?: number;
};

type FormValues = {
  billDate?: Dayjs;
  plattsBaseDate?: Dayjs;
  qtyBasisSelected?: "ACTUAL" | "V15";
  priceDays?: PriceDayForm[];
  mopsAvgUsdPerBbl?: number;
  premiumUsdPerBbl?: number;
  specialConsumptionTaxUsdPerBbl?: number;
  fxRateDate?: Dayjs;
  fxRate?: number;
  billBarrelQty?: number | string;
  tankQtyLiter?: number;
  insuranceAmountVnd?: number;
  inspectionFeeVnd?: number;
  transportFeeVnd?: number;
  storageFeeVnd?: number;
  transportLossAmountVnd?: number;
  transportDeductionVnd?: number;
  envTaxVndPerLiter?: number;
  extraCostVndPerLiter?: number;
  /** Bảng chính thức: đơn giá chi phí khác (VND/lít), chỉ dùng trên form để tính tiền chi phí khác. */
  extraCostUnitVnd?: number;
  fundAdjustmentVndPerLiter?: number;
  fundAdjustmentMode?: FundAdjustmentMode;
  contractPaymentRate?: number;
  /** Giá trị thanh toán theo đơn hàng nhập tay; bỏ trống = tự tính. */
  contractPaymentAmountInputVnd?: number | null;
  bankGuaranteeRate?: number;
  note?: string;
};

type FundAdjustmentMode = "TRICH" | "CHI";

type ImportedPricingFields = Partial<
  Omit<FormValues, "billDate" | "plattsBaseDate" | "fxRateDate" | "priceDays">
> & {
  billDate?: string;
  plattsBaseDate?: string;
  fxRateDate?: string;
  priceDays?: Array<{ quoteDate?: string; priceUsdPerBbl?: number }>;
};

type Props = {
  open: boolean;
  kind: SheetPricingKind;
  data: TermPurchaseOrderDetail;
  initialStage?: TermPricingStage | null;
  loading?: boolean;
  onCancel: () => void;
  onSubmit: (payload: CreateTermPricingPayload) => void;
};

const titleMap: Record<SheetPricingKind, string> = {
  ESTIMATE: "Bảng giá tạm tính",
  BILL_NORMALIZE: "Bảng xuất hóa đơn",
  FINAL: "Bảng chính thức",
};

function cleanNumber(value?: number | string | null) {
  if (value === null || value === undefined || value === "") return undefined;
  const raw = typeof value === "string" ? value.trim() : value;
  const normalized =
    typeof raw === "string" && raw.includes(",")
      ? raw.replace(/\./g, "").replace(/,/g, ".")
      : raw;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : undefined;
}

// Trích quỹ cộng vào đơn giá, chi quỹ trừ bớt; backend lưu giá trị có dấu.
function signedFundAdjustment(values?: FormValues) {
  const raw = cleanNumber(values?.fundAdjustmentVndPerLiter);
  if (raw === undefined) return undefined;
  const abs = Math.abs(raw);
  return values?.fundAdjustmentMode === "CHI" ? -abs : abs;
}

function toDate(value?: Dayjs) {
  return value ? value.format("YYYY-MM-DD") : undefined;
}

function fmt(value?: number | null, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: digits }).format(Number(value));
}

function fmtFixed(value?: number | null, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "--";
  return new Intl.NumberFormat("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(value));
}

function roundNumber(value: number, digits = 3) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function formatPlainDecimalComma(value: number | string | null | undefined, digits = 6): string {
  if (value === null || value === undefined || value === "") return "";
  const num = cleanNumber(value);
  if (!Number.isFinite(num)) return "";
  return Number(num).toFixed(digits).replace(".", ",");
}

function formatPercentRate(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const num = cleanNumber(value);
  if (num === undefined) return "";
  return fmt(num * 100, 6);
}

function parsePercentRate(value?: string): number {
  const num = cleanNumber(value);
  return num === undefined ? NaN : num / 100;
}

function sanitizeNumericText(value: string) {
  const cleaned = value.replace(/[^\d.,]/g, "");
  const commaIndex = cleaned.indexOf(",");
  const withSingleComma =
    commaIndex < 0
      ? cleaned
      : cleaned.slice(0, commaIndex + 1) + cleaned.slice(commaIndex + 1).replace(/,/g, "");
  const dotIndex = withSingleComma.indexOf(".");
  if (commaIndex >= 0 || dotIndex < 0) return withSingleComma;
  return withSingleComma.slice(0, dotIndex + 1) + withSingleComma.slice(dotIndex + 1).replace(/\./g, "");
}

// Parse Vietnamese number format (comma as decimal separator)
function parseVietnameseNumber(str: string): number {
  if (!str) return NaN;
  const normalized = str
    .replace(/\./g, "")
    .replace(/,/g, ".");
  return parseFloat(normalized);
}

function formatVietnameseNumber(
  value: number | string | null | undefined,
  info?: { userTyping: boolean; input: string },
): string {
  // Đang gõ thì giữ nguyên chữ người dùng nhập, không định dạng lại giữa chừng.
  if (info?.userTyping) return info.input;
  if (value === null || value === undefined || value === "") return "";
  // antd truyền giá trị dạng chuỗi số máy ("3.05": dấu chấm là thập phân), không phải chữ tiếng Việt:
  // đọc bằng Number, không qua parseVietnameseNumber (sẽ bỏ dấu chấm thành 305).
  const num = Number(value);
  if (!Number.isFinite(num)) return "";
  return fmt(num, 6);
}

const roundPlatts = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;

function averagePriceDays(days?: PriceDayForm[]) {
  const prices = (days || [])
    .map((item) => cleanNumber(item?.priceUsdPerBbl))
    .filter((value): value is number => value !== undefined);

  if (!prices.length) return undefined;
  // Giá Platts trung bình chỉ lấy 3 số thập phân, các bước sau tính trên số đã làm tròn.
  return roundPlatts(prices.reduce((sum, value) => sum + value, 0) / prices.length);
}

function confirmedQty(data: TermPurchaseOrderDetail) {
  const receipts = (data.receipts || []).filter((item) => item.status === "CONFIRMED");
  const actual = receipts.reduce((sum, item) => sum + Number(item.qty || 0), 0);
  const v15 = receipts.reduce((sum, item) => sum + Number(item.standardQtyV15 || item.qty || 0), 0);
  const ordered = (data.lines || []).reduce((sum, line) => sum + Number(line.orderedQty || 0), 0);
  return {
    actual: actual || ordered,
    v15: v15 || actual || ordered,
    ordered,
  };
}

function calculatePreview(values: FormValues | undefined, data: TermPurchaseOrderDetail) {
  const qtyInfo = confirmedQty(data);
  const qty = cleanNumber(values?.tankQtyLiter) ?? qtyInfo.v15;
  const mops = cleanNumber(values?.mopsAvgUsdPerBbl) ?? averagePriceDays(values?.priceDays) ?? 0;
  const premium = cleanNumber(values?.premiumUsdPerBbl) ?? 0;
  const specialTax = cleanNumber(values?.specialConsumptionTaxUsdPerBbl) ?? 0;
  const fxRate = cleanNumber(values?.fxRate) ?? 0;
  const envTax = cleanNumber(values?.envTaxVndPerLiter) ?? 0;
  const extraCostAmount = cleanNumber(values?.extraCostVndPerLiter) ?? 0;
  const fundAdjustment = signedFundAdjustment(values) ?? 0;
  const insuranceAmount = cleanNumber(values?.insuranceAmountVnd) ?? 0;
  const lossAmount = cleanNumber(values?.transportLossAmountVnd) ?? 0;
  const inspectionFeeVnd = cleanNumber(values?.inspectionFeeVnd) ?? 0;
  const transportFeeVnd = cleanNumber(values?.transportFeeVnd) ?? 0;
  const storageFeeVnd = cleanNumber(values?.storageFeeVnd) ?? 0;
  const transportDeductionVnd = cleanNumber(values?.transportDeductionVnd) ?? 0;
  const vatRate = Number(data.lines?.[0]?.taxRate ?? 8) / 100;

  const fobUsdPerBbl = roundNumber(mops + premium + specialTax, 3);
  const billBarrelQty = cleanNumber(values?.billBarrelQty) ?? (qty ? qty / 159 : 0);
  const amountUsd = fobUsdPerBbl * billBarrelQty;
  const amountVnd = amountUsd * fxRate;
  const billTotal = amountVnd + insuranceAmount + inspectionFeeVnd + transportFeeVnd + storageFeeVnd + lossAmount - transportDeductionVnd;
  const unitAverage = qty ? billTotal / qty : 0;
  const extraCost = qty ? extraCostAmount / qty : 0;
  const fundAdjustmentAmount = fundAdjustment * qty;
  const unitBeforeVat = unitAverage + envTax + extraCost + fundAdjustment;
  const amountBeforeVat = unitBeforeVat * qty;
  const vatAmount = amountBeforeVat * vatRate;
  const totalAmount = amountBeforeVat + vatAmount;
  const contractPaymentRate = cleanNumber(values?.contractPaymentRate) ?? 100;
  // Giống thông báo tạm tính của NCC: khoản đệm LC chỉ áp trên tiền hàng sau VAT (USD × tỷ giá),
  // BVMT và các khoản khác giữ nguyên. 100% = đúng tổng sau VAT. Có số nhập tay thì dùng số đó.
  const contractPaymentAuto = totalAmount + amountVnd * (1 + vatRate) * (contractPaymentRate - 100) / 100;
  const contractPaymentInput = cleanNumber(values?.contractPaymentAmountInputVnd ?? undefined);
  const contractPaymentAmount = contractPaymentInput ?? contractPaymentAuto;
  // Đơn giá trước VAT tương ứng số chuyển trước — để đối chiếu đơn giá trên hóa đơn L1 của NCC.
  const contractPaymentUnitBeforeVat = qty ? contractPaymentAmount / (1 + vatRate) / qty : 0;
  // Thu bảo lãnh tính trên giá trị thanh toán theo đơn hàng; chỉ ghi để biết, không cộng vào.
  const bankGuaranteeRate = cleanNumber(values?.bankGuaranteeRate) ?? 0;
  const bankGuaranteeFee = contractPaymentAmount * bankGuaranteeRate / 100;

  return {
    qty,
    mops,
    premium,
    fobUsdPerBbl,
    billBarrelQty,
    amountUsd,
    amountVnd,
    insuranceAmount,
    inspectionFeeVnd,
    transportFeeVnd,
    storageFeeVnd,
    lossAmount,
    transportDeductionVnd,
    extraCostAmount,
    fundAdjustment,
    fundAdjustmentAmount,
    billTotal,
    unitAverage,
    unitBeforeVat,
    amountBeforeVat,
    vatAmount,
    totalAmount,
    contractPaymentRate,
    contractPaymentAuto,
    contractPaymentAmount,
    contractPaymentUnitBeforeVat,
    bankGuaranteeRate,
    bankGuaranteeFee,
    vatRate,
  };
}

function padPriceDays(stage?: TermPricingStage | null) {
  const source = (stage?.priceDays || []).map((item) => ({
    quoteDate: item.quoteDate ? dayjs(item.quoteDate) : undefined,
    priceUsdPerBbl: Number(item.priceUsdPerBbl || 0) || undefined,
  }));

  if (source.length >= 11) return source.slice(0, 11);

  return [
    ...source,
    ...Array.from({ length: 11 - source.length }).map((_, index) => ({
      quoteDate: dayjs().subtract(10 - index, "day"),
    })),
  ];
}

/** Bảng chính thức: 11 ngày Platts = 5 ngày có giá trước ngày bill, ngày bill, 5 ngày có giá sau (như bảng sếp). */
const FINAL_PLATTS_DAYS_AFTER = 5;

/** Ngày mốc của bảng chính thức đã lưu = ngày thứ 6 trong 11 ngày (ngày bill). */
function plattsCenterDate(days?: TermPricingStage["priceDays"]) {
  const sorted = (days || []).map((item) => item.quoteDate).filter(Boolean).sort();
  const center = sorted[sorted.length - 1 - FINAL_PLATTS_DAYS_AFTER];
  return center ? dayjs(center) : undefined;
}

/** Ngày làm việc kế tiếp (bỏ thứ 7, chủ nhật). */
function nextWorkday(value: string) {
  let day = dayjs(value).add(1, "day");
  while (day.day() === 0 || day.day() === 6) day = day.add(1, "day");
  return day;
}

/** Ngày mốc Platts T đã lưu trên bảng; bảng cũ chưa lưu mốc thì suy ra từ các ngày giá. */
function savedPlattsBaseDate(stage: TermPricingStage | null | undefined, kind: SheetPricingKind) {
  const saved = stage?.inputSnapshot?.plattsBaseDate;
  if (saved) return dayjs(saved);
  if (kind === "FINAL") return plattsCenterDate(stage?.priceDays);
  // Bảng tạm: 11 ngày có giá tới T-1, nên T là ngày làm việc sau ngày giá cuối.
  const days = (stage?.priceDays || []).map((item) => item.quoteDate).filter(Boolean).sort();
  return days.length ? nextWorkday(days[days.length - 1]) : undefined;
}

/** Tổng hợp từ các phiếu giao nhận đã xác nhận: số thùng nhận tại nhà máy, lượng trên bill nhà máy thực tế (L), ngày bill sớm nhất. */
function receiptTotals(data: TermPurchaseOrderDetail) {
  const receipts = (data.receipts || []).filter((item) => item.status === "CONFIRMED");
  const billActual = receipts.reduce((sum, item) => sum + Number(item.billQty ?? item.qty ?? 0), 0);
  const barrelReceipts = receipts.filter((item) => item.factoryBarrelQty != null);
  const barrels = barrelReceipts.reduce((sum, item) => sum + Number(item.factoryBarrelQty || 0), 0);
  const billDates = receipts.map((item) => item.billDate).filter((value): value is string => !!value).sort();
  return {
    billActual: billActual || undefined,
    barrels: barrelReceipts.length ? barrels : undefined,
    billDate: billDates[0],
  };
}

function findStage(data: TermPurchaseOrderDetail, stageType: TermPricingStageType) {
  return (data.pricingRuns || []).flatMap((run) => run.stages || []).find((item) => item.stageType === stageType) ?? null;
}

/** Số lượng xuất HĐ = số lượng của bảng xuất HĐ; chưa có bảng HĐ thì lấy số lượng mua của bảng chính thức. */
function invoiceQtyOf(data: TermPurchaseOrderDetail, fallback?: number) {
  const qty = Number(findStage(data, "BILL_NORMALIZE")?.tankQtyLiter ?? 0);
  return qty > 0 ? qty : (fallback ?? 0);
}

/**
 * Chi phí khác bảng chính thức = đơn giá (VND/lít) × số lượng xuất HĐ.
 * Lập mới: đơn giá lấy theo bảng HĐ, chưa có thì theo bảng tạm. Mở lại bảng đã lưu: giữ đúng số tiền đã lưu.
 */
function finalExtraCost(data: TermPurchaseOrderDetail, initialStage: TermPricingStage | null | undefined, finalQty?: number) {
  const invoiceQty = invoiceQtyOf(data, finalQty);
  if (initialStage) {
    const amount = Number(initialStage.extraCostVndPerLiter ?? 0) * Number(initialStage.tankQtyLiter ?? finalQty ?? 0);
    return { amount: Math.round(amount), unit: invoiceQty ? Math.round((amount / invoiceQty) * 1000) / 1000 : undefined };
  }
  const unit = Number((findStage(data, "BILL_NORMALIZE") ?? findStage(data, "ESTIMATE"))?.extraCostVndPerLiter ?? 0);
  return { amount: Math.round(unit * invoiceQty), unit: Math.round(unit * 1000) / 1000 };
}

function buildInitialValues(data: TermPurchaseOrderDetail, kind: SheetPricingKind, initialStage?: TermPricingStage | null): FormValues {
  const qtyInfo = confirmedQty(data);
  // Bảng HĐ và bảng chính thức: kế thừa giá/phí từ bảng tạm, số lượng theo phiếu giao nhận.
  const usesReceipts = kind === "BILL_NORMALIZE" || kind === "FINAL";
  // Bảng xuất HĐ lập lần đầu: kế thừa giá, tỷ giá, phí từ bảng tạm tính.
  const source = initialStage ?? (usesReceipts ? findStage(data, "ESTIMATE") : null);
  // Bảng xuất HĐ luôn tính theo phiếu giao nhận: số thùng tại nhà máy và số lượng mua = bill nhà máy thực tế (L).
  const received = usesReceipts ? receiptTotals(data) : null;

  const fxDate = source?.fxRateDate ? dayjs(source.fxRateDate) : dayjs(data.orderDate);
  const billBarrelQty = received?.barrels ?? source?.billBarrelQty;
  const sourceQty = source?.tankQtyLiter ?? qtyInfo.v15;
  const tankQtyLiter = received?.billActual ?? (usesReceipts ? qtyInfo.actual : sourceQty);
  // Bảng lập mới: bảo hiểm/giám định lấy theo đăng ký của vận hành trên các chuyến tàu (nếu đã có).
  const charter = !initialStage ? data.charter : undefined;
  const insuranceAmountVnd = charter?.insuranceCount ? charter.insuranceVnd : (source?.insuranceAmountVnd ?? 0);
  const inspectionFeeVnd = charter?.inspectionCount ? charter.inspectionVnd : (source?.inspectionFeeVnd ?? 0);
  // Bảng chính thức lập mới: không chép giá Platts của bảng tạm, lấy lại quanh ngày bill (modal tự lấy khi mở).
  const freshFinalPlatts = kind === "FINAL" && !initialStage;
  // Bảng chính thức: mốc = ngày bill phiếu giao nhận (T±5). Bảng tạm: mốc đã lưu, lấy 11 ngày tới T-1.
  const plattsBaseDate =
    kind === "FINAL"
      ? received?.billDate ? dayjs(received.billDate) : savedPlattsBaseDate(initialStage, kind)
      : (savedPlattsBaseDate(source, kind) ?? dayjs(data.orderDate));
  const finalExtra = kind === "FINAL" ? finalExtraCost(data, initialStage, tankQtyLiter) : null;

  return {
    billDate: received?.billDate ? dayjs(received.billDate) : fxDate,
    plattsBaseDate,
    qtyBasisSelected: usesReceipts ? "ACTUAL" : "V15",
    priceDays: padPriceDays(freshFinalPlatts ? null : source),
    mopsAvgUsdPerBbl: freshFinalPlatts ? undefined : (source?.mopsAvgUsdPerBbl ?? undefined),
    premiumUsdPerBbl: source?.premiumUsdPerBbl ?? data.premium ?? data.termPremiumUsdPerBbl ?? undefined,
    specialConsumptionTaxUsdPerBbl: source?.specialConsumptionTaxUsdPerBbl ?? 0,
    fxRateDate: fxDate,
    fxRate: source?.fxRate ?? undefined,
    billBarrelQty: billBarrelQty == null ? undefined : formatPlainDecimalComma(billBarrelQty, 6),
    tankQtyLiter,
    insuranceAmountVnd,
    inspectionFeeVnd,
    transportFeeVnd: source?.transportFeeVnd ?? 0,
    storageFeeVnd: source?.storageFeeVnd ?? 0,
    transportLossAmountVnd: source?.transportLossAmountVnd ?? 0,
    transportDeductionVnd: source?.transportDeductionVnd ?? 0,
    envTaxVndPerLiter: source?.envTaxVndPerLiter ?? 0,
    // Chi phí khác lưu theo lít: quy về tổng tiền theo số lượng của bảng nguồn.
    // Bảng chính thức: = đơn giá chi phí khác × số lượng xuất HĐ (tự tính, vẫn sửa được).
    extraCostVndPerLiter: finalExtra ? finalExtra.amount : Math.round((source?.extraCostVndPerLiter ?? 0) * Number(tankQtyLiter ?? sourceQty ?? 0)),
    extraCostUnitVnd: finalExtra ? finalExtra.unit : roundNumber(Number(source?.extraCostVndPerLiter ?? 0), 3),
    fundAdjustmentVndPerLiter: Math.abs(source?.fundAdjustmentVndPerLiter ?? 0),
    fundAdjustmentMode: (source?.fundAdjustmentVndPerLiter ?? 0) < 0 ? "CHI" : "TRICH",
    contractPaymentRate: source?.contractPaymentRate ?? 100,
    // Số nhập tay chỉ giữ khi mở lại đúng bảng đó, không mang sang bảng khác.
    contractPaymentAmountInputVnd: initialStage?.contractPaymentAmountInputVnd ?? null,
    bankGuaranteeRate: source?.bankGuaranteeRate ?? 0,
    note: initialStage?.note ?? undefined,
  };
}

function buildImportedValues(fields?: ImportedPricingFields | null): Partial<FormValues> {
  if (!fields) return {};

  const next: Partial<FormValues> = {};

  if (fields.billDate) next.billDate = dayjs(fields.billDate);
  if (fields.plattsBaseDate) next.plattsBaseDate = dayjs(fields.plattsBaseDate);
  if (fields.fxRateDate) next.fxRateDate = dayjs(fields.fxRateDate);
  if (fields.priceDays?.length) {
    next.priceDays = fields.priceDays.slice(0, 11).map((item) => ({
      quoteDate: item.quoteDate ? dayjs(item.quoteDate) : undefined,
      priceUsdPerBbl: item.priceUsdPerBbl,
    }));
  }

  if (fields.mopsAvgUsdPerBbl !== undefined) next.mopsAvgUsdPerBbl = fields.mopsAvgUsdPerBbl;
  if (fields.premiumUsdPerBbl !== undefined) next.premiumUsdPerBbl = fields.premiumUsdPerBbl;
  if (fields.specialConsumptionTaxUsdPerBbl !== undefined) next.specialConsumptionTaxUsdPerBbl = fields.specialConsumptionTaxUsdPerBbl;
  if (fields.fxRate !== undefined) next.fxRate = fields.fxRate;
  if (fields.billBarrelQty !== undefined) next.billBarrelQty = formatPlainDecimalComma(fields.billBarrelQty, 6);
  if (fields.tankQtyLiter !== undefined) next.tankQtyLiter = fields.tankQtyLiter;
  if (fields.insuranceAmountVnd !== undefined) next.insuranceAmountVnd = fields.insuranceAmountVnd;
  if (fields.inspectionFeeVnd !== undefined) next.inspectionFeeVnd = fields.inspectionFeeVnd;
  if (fields.transportFeeVnd !== undefined) next.transportFeeVnd = fields.transportFeeVnd;
  if (fields.storageFeeVnd !== undefined) next.storageFeeVnd = fields.storageFeeVnd;
  if (fields.transportLossAmountVnd !== undefined) next.transportLossAmountVnd = fields.transportLossAmountVnd;
  if (fields.transportDeductionVnd !== undefined) next.transportDeductionVnd = fields.transportDeductionVnd;
  if (fields.envTaxVndPerLiter !== undefined) next.envTaxVndPerLiter = fields.envTaxVndPerLiter;
  if (fields.extraCostVndPerLiter !== undefined) {
    next.extraCostVndPerLiter = fields.extraCostVndPerLiter;
    if (fields.tankQtyLiter) next.extraCostUnitVnd = roundNumber(fields.extraCostVndPerLiter / fields.tankQtyLiter, 3);
  }
  if (fields.fundAdjustmentVndPerLiter !== undefined) {
    next.fundAdjustmentVndPerLiter = Math.abs(fields.fundAdjustmentVndPerLiter);
    next.fundAdjustmentMode = fields.fundAdjustmentVndPerLiter < 0 ? "CHI" : "TRICH";
  }
  if (fields.contractPaymentRate !== undefined) next.contractPaymentRate = fields.contractPaymentRate;
  if (fields.bankGuaranteeRate !== undefined) next.bankGuaranteeRate = fields.bankGuaranteeRate;
  if (fields.note) next.note = fields.note;

  return next;
}

function buildLines(data: TermPurchaseOrderDetail, kind: SheetPricingKind) {
  const confirmedReceipts = (data.receipts || []).filter((item) => item.status === "CONFIRMED");

  return data.lines.map((line) => {
    const receiptsOfLine = confirmedReceipts.filter((receipt) => receipt.purchaseOrderLineId === line.id);
    // Bảng xuất HĐ: lượng thực tế của dòng là số lượng mua theo bill nhà máy.
    const receiptActual = receiptsOfLine.reduce(
      (sum, receipt) => sum + Number((kind === "BILL_NORMALIZE" || kind === "FINAL" ? receipt.billQty ?? receipt.qty : receipt.qty) || 0),
      0,
    );
    const receiptV15 = receiptsOfLine.reduce((sum, receipt) => sum + Number(receipt.standardQtyV15 || receipt.qty || 0), 0);
    const ordered = Number(line.orderedQty || 0);

    if (kind === "ESTIMATE") {
      return {
        purchaseOrderLineId: line.id,
        qtyActual: ordered,
        qtyV15: ordered,
      };
    }

    return {
      purchaseOrderLineId: line.id,
      qtyActual: receiptActual || ordered,
      qtyV15: receiptV15 || receiptActual || ordered,
    };
  });
}

function buildPayload(values: FormValues, data: TermPurchaseOrderDetail, kind: SheetPricingKind): CreateTermPricingPayload {
  const priceDays = (values.priceDays || [])
    .filter((item) => item?.quoteDate && cleanNumber(item.priceUsdPerBbl) !== undefined)
    .map((item) => ({
      quoteDate: toDate(item.quoteDate)!,
      priceUsdPerBbl: Number(item.priceUsdPerBbl),
    }));

  return {
    billDate: toDate(values.billDate) ?? data.orderDate,
    qtyBasisSelected: values.qtyBasisSelected ?? "V15",
    qtyBasisLocked: kind === "FINAL",
    plattsBaseDate: toDate(values.plattsBaseDate) ?? toDate(values.priceDays?.[0]?.quoteDate) ?? data.orderDate,
    plattsDaysBefore: kind === "FINAL" ? FINAL_PLATTS_DAYS_AFTER : 11,
    plattsDaysAfter: kind === "FINAL" ? FINAL_PLATTS_DAYS_AFTER : 0,
    priceDays,
    mopsAvgUsdPerBbl: cleanNumber(values.mopsAvgUsdPerBbl) ?? averagePriceDays(values.priceDays),
    premiumUsdPerBbl: cleanNumber(values.premiumUsdPerBbl),
    specialConsumptionTaxUsdPerBbl: cleanNumber(values.specialConsumptionTaxUsdPerBbl),
    fxRateDate: toDate(values.fxRateDate) ?? data.orderDate,
    fxStage: kind === "FINAL" ? "OFFICIAL" : "ESTIMATE",
    fxRate: cleanNumber(values.fxRate),
    billBarrelQty: cleanNumber(values.billBarrelQty) ?? calculatePreview(values, data).billBarrelQty,
    tankQtyLiter: cleanNumber(values.tankQtyLiter),
    insuranceAmountVnd: cleanNumber(values.insuranceAmountVnd),
    inspectionFeeVnd: cleanNumber(values.inspectionFeeVnd),
    transportFeeVnd: cleanNumber(values.transportFeeVnd),
    storageFeeVnd: cleanNumber(values.storageFeeVnd),
    transportLossAmountVnd: cleanNumber(values.transportLossAmountVnd),
    transportDeductionVnd: cleanNumber(values.transportDeductionVnd),
    envTaxVndPerLiter: cleanNumber(values.envTaxVndPerLiter),
    extraCostVndPerLiter: cleanNumber(values.extraCostVndPerLiter) && cleanNumber(values.tankQtyLiter)
      ? cleanNumber(values.extraCostVndPerLiter)! / cleanNumber(values.tankQtyLiter)!
      : undefined,
    fundAdjustmentVndPerLiter: signedFundAdjustment(values),
    contractPaymentRate: cleanNumber(values.contractPaymentRate),
    contractPaymentAmountInputVnd: cleanNumber(values.contractPaymentAmountInputVnd ?? undefined),
    vatRate: Number(data.lines?.[0]?.taxRate ?? 8),
    bankGuaranteeRate: cleanNumber(values.bankGuaranteeRate),
    note: values.note?.trim() || undefined,
    lines: buildLines(data, kind),
  };
}

/** Ghi chú số tiền vận hành đã đăng ký trên các chuyến tàu; khác số đang nhập thì cho bấm dùng. */
function CharterAmountNote({
  count,
  amount,
  current,
  onApply,
}: {
  count?: number;
  amount?: number;
  current?: number | string | null;
  onApply: (value: number) => void;
}) {
  if (!count || amount === undefined) return null;
  const same = Math.abs(Number(cleanNumber(current) ?? 0) - amount) < 1;
  return (
    <span>
      Vận hành: {fmt(amount)}
      {same ? null : (
        <Button size="small" type="link" style={{ padding: "0 4px", height: "auto" }} onClick={() => onApply(amount)}>
          Dùng số này
        </Button>
      )}
    </span>
  );
}

function SheetRow({
  label,
  unit,
  note,
  children,
  strong,
}: {
  label: React.ReactNode;
  unit?: React.ReactNode;
  note?: React.ReactNode;
  children: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <tr>
      <td className={strong ? "term-price-sheet-label strong" : "term-price-sheet-label"}>{label}</td>
      <td className="term-price-sheet-unit">{unit}</td>
      <td className={strong ? "term-price-sheet-value strong" : "term-price-sheet-value"}>{children}</td>
      <td className="term-price-sheet-note">{note}</td>
    </tr>
  );
}

function SheetText({ children }: { children: React.ReactNode }) {
  return <div style={{ minHeight: 24, display: "flex", justifyContent: "flex-end", alignItems: "center" }}>{children}</div>;
}

function RateAmountInput({ name, amount }: { name: keyof FormValues; amount: number }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "92px minmax(0, 1fr)", gap: 6, alignItems: "center" }}>
      <Form.Item name={name} noStyle>
        <InputNumber
          min={0}
          style={{ width: "100%" }}
          precision={6}
          parser={parsePercentRate}
          formatter={formatPercentRate}
          addonAfter="%"
        />
      </Form.Item>
      <div style={{ textAlign: "right", fontWeight: 700 }}>{fmt(amount)}</div>
    </div>
  );
}

export function TermPricingSheetModal({ open, kind, data, initialStage, loading, onCancel, onSubmit }: Props) {
  const [form] = Form.useForm<FormValues>();
  const [fetchingPlatts, setFetchingPlatts] = useState(false);
  const [fetchingFx, setFetchingFx] = useState(false);
  const [fetchingEnvTax, setFetchingEnvTax] = useState(false);
  const [importingSheet, setImportingSheet] = useState(false);
  const [showPlattsRows, setShowPlattsRows] = useState(false);
  const [showCostRows, setShowCostRows] = useState(false);
  const watched = Form.useWatch([], form) as FormValues | undefined;
  const orderedTotal = (data.lines || []).reduce((sum, line) => sum + Number(line.orderedQty || 0), 0);
  const watchedContractPaymentInput = watched?.contractPaymentAmountInputVnd;
  const preview = useMemo(() => calculatePreview(watched, data), [watched, data]);
  const invoiceQty = invoiceQtyOf(data, cleanNumber(watched?.tankQtyLiter));

  useEffect(() => {
    if (!open) return;
    const initial = buildInitialValues(data, kind, initialStage);
    form.setFieldsValue(initial);
    setShowPlattsRows(false);
    setShowCostRows(false);
    // Bảng chính thức lập mới: tự lấy 11 ngày Platts quanh ngày bill.
    if (kind === "FINAL" && !initialStage) void fetchLast11Platts(true);
    // Mở lại bảng chính thức mà ngày bill trên phiếu giao nhận đã đổi: lấy lại Platts T±5 theo ngày mới.
    if (kind === "FINAL" && initialStage) {
      const savedAnchor = savedPlattsBaseDate(initialStage, kind);
      if (initial.plattsBaseDate && savedAnchor && !initial.plattsBaseDate.isSame(savedAnchor, "day")) {
        message.info(`Ngày bill phiếu giao nhận đã đổi sang ${initial.plattsBaseDate.format("DD/MM/YYYY")}: đã lấy lại giá Platts T±5.`);
        void fetchLast11Platts(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind, data, initialStage, form]);

  const fetchLast11Platts = async (silent = false) => {
    const productId = data.lines?.[0]?.productId;
    const isFinal = kind === "FINAL";
    const baseDate: Dayjs | undefined = form.getFieldValue("plattsBaseDate") || (isFinal ? undefined : form.getFieldValue("billDate"));

    if (!productId) {
      if (!silent) message.warning("Không tìm thấy sản phẩm để lấy giá Platts.");
      return;
    }

    if (!baseDate) {
      message.warning(isFinal ? "Phiếu giao nhận chưa có ngày bill. Chọn ngày bill để lấy giá Platts." : "Chọn ngày mốc Platts.");
      return;
    }

    setFetchingPlatts(true);
    try {
      const res = await TermPurchaseOrdersApi.getPlattsAverage({
        productId,
        baseDate: baseDate.format("YYYY-MM-DD"),
        limit: 11,
        after: isFinal ? FINAL_PLATTS_DAYS_AFTER : 0,
      });

      const items = (res?.items || []).map((item: any) => ({
        quoteDate: dayjs(item.quoteDate),
        priceUsdPerBbl: Number(item.priceUsdPerBbl),
      }));

      if (!items.length) {
        message.warning(isFinal ? "Không tìm thấy giá Platts quanh ngày bill." : "Không tìm thấy giá Platts trước ngày mốc.");
        return;
      }

      form.setFieldsValue({
        priceDays: items,
        mopsAvgUsdPerBbl: averagePriceDays(items),
      });
      const daysAfter = items.filter((item: { quoteDate: Dayjs }) => item.quoteDate.isAfter(baseDate, "day")).length;
      if (isFinal && daysAfter < FINAL_PLATTS_DAYS_AFTER) {
        message.warning(`Mới có ${daysAfter}/${FINAL_PLATTS_DAYS_AFTER} ngày giá Platts sau ngày bill ${baseDate.format("DD/MM/YYYY")}, đang tính trên ${items.length} ngày. Bấm lấy lại khi đủ giá.`);
      } else if (isFinal) {
        message.success(`Đã lấy 11 ngày giá Platts quanh ngày bill ${baseDate.format("DD/MM/YYYY")}.`);
      } else if (!silent) {
        message.success(`Đã lấy ${items.length} ngày giá Platts trước ngày mốc ${baseDate.format("DD/MM/YYYY")} (tới T-1).`);
      }
    } catch (error) {
      console.error(error);
      message.error("Lấy giá Platts thất bại.");
    } finally {
      setFetchingPlatts(false);
    }
  };

  const fetchVcbFxRate = async () => {
    const fxRateDate: Dayjs | undefined = form.getFieldValue("fxRateDate") || form.getFieldValue("billDate");

    if (!fxRateDate) {
      message.warning("Chọn ngày tỷ giá.");
      return;
    }

    setFetchingFx(true);
    try {
      const res = await TermPurchaseOrdersApi.getVcbFxRate({
        date: fxRateDate.format("YYYY-MM-DD"),
        currencyCode: "USD",
      });

      const rate = Number(
        res?.sellRate ??
          res?.sell ??
          res?.rate ??
          res?.data?.sellRate ??
          res?.data?.sell ??
          res?.data?.rate ??
          res?.data?.data?.sellRate ??
          res?.data?.data?.sell ??
          0,
      );

      if (!rate) {
        message.warning("Không có tỷ giá VCB cho ngày đã chọn.");
        return;
      }

      form.setFieldsValue({ fxRate: rate });
      message.success("Đã lấy tỷ giá VCB.");
    } catch (error) {
      console.error(error);
      message.error("Lấy tỷ giá VCB thất bại.");
    } finally {
      setFetchingFx(false);
    }
  };

  const fetchEnvironmentTax = async () => {
    const productId = data.lines?.[0]?.productId;
    const taxDate: Dayjs | undefined = form.getFieldValue("billDate") || form.getFieldValue("fxRateDate");

    if (!productId) {
      message.warning("Không tìm thấy sản phẩm để lấy thuế môi trường.");
      return;
    }

    if (!taxDate) {
      message.warning("Chọn ngày bảng giá trước khi lấy thuế môi trường.");
      return;
    }

    setFetchingEnvTax(true);
    try {
      const res = await TermPurchaseOrdersApi.getEnvironmentTax({
        productId,
        date: taxDate.format("YYYY-MM-DD"),
      });

      const rawTax =
        res?.taxVndPerLiter ??
        res?.envTaxVndPerLiter ??
        res?.rate ??
        res?.data?.taxVndPerLiter ??
        res?.data?.envTaxVndPerLiter ??
        res?.data?.rate;

      if (rawTax === null || rawTax === undefined || rawTax === "") {
        message.warning("Không có thuế môi trường cho sản phẩm/ngày đã chọn.");
        return;
      }

      form.setFieldsValue({ envTaxVndPerLiter: Number(rawTax) });
      message.success("Đã lấy thuế môi trường.");
    } catch (error) {
      console.error(error);
      message.error("Lấy thuế môi trường thất bại.");
    } finally {
      setFetchingEnvTax(false);
    }
  };

  const importPricingSheet = async (file: File) => {
    const isSupported =
      file.type === "application/pdf" ||
      file.type.startsWith("image/") ||
      file.type.startsWith("text/") ||
      /\.(pdf|png|jpe?g|webp|txt)$/i.test(file.name);

    if (!isSupported) {
      message.warning("Chỉ nhận PDF, ảnh hoặc file TXT.");
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      message.warning("File bảng giá tối đa 8MB.");
      return;
    }

    setImportingSheet(true);
    try {
      const res = await TermPurchaseOrdersApi.importPricingSheet(file);
      const fields = (res?.fields ?? res?.data?.fields ?? {}) as ImportedPricingFields;
      const warnings = (res?.warnings ?? res?.data?.warnings ?? []) as string[];
      const supported = Boolean(res?.supported ?? res?.data?.supported);

      if (!supported) {
        message.warning(res?.message || "Chưa đọc được dữ liệu từ file.");
        return;
      }

      const nextValues = buildImportedValues(fields);
      form.setFieldsValue(nextValues);

      if (fields.priceDays?.length) setShowPlattsRows(true);
      if (
        fields.insuranceAmountVnd !== undefined ||
        fields.inspectionFeeVnd !== undefined ||
        fields.transportFeeVnd !== undefined ||
        fields.storageFeeVnd !== undefined ||
        fields.transportLossAmountVnd !== undefined ||
        fields.transportDeductionVnd !== undefined
      ) {
        setShowCostRows(true);
      }

      if (warnings.length) {
        message.warning(`Đã đọc file, cần kiểm tra: ${warnings.slice(0, 2).join("; ")}`);
      } else {
        message.success("Đã đọc bảng giá và điền vào form.");
      }
    } catch (error: any) {
      console.error(error);
      notifyApiError(error, "Đọc bảng giá thất bại.");
    } finally {
      setImportingSheet(false);
    }
  };

  const submit = async () => {
    const values = await form.validateFields();
    onSubmit(buildPayload(values, data, kind));
  };

  return (
    <Modal
      open={open}
      title={titleMap[kind]}
      width="min(1180px, calc(100vw - 32px))"
      onCancel={onCancel}
      onOk={submit}
      okText={initialStage ? "Lưu thay đổi" : "Tạo bảng giá"}
      cancelText="Hủy"
      confirmLoading={loading}
      destroyOnHidden
      centered
      styles={{ body: { paddingTop: 8, maxHeight: "calc(100vh - 220px)", overflowY: "auto", overflowX: "hidden" } }}
    >
      <Form<FormValues>
        form={form}
        layout="vertical"
        size="small"
        onValuesChange={(changed: Partial<FormValues>) => {
          if (!("extraCostUnitVnd" in changed) && !("tankQtyLiter" in changed)) return;
          const unit = Number(cleanNumber(form.getFieldValue("extraCostUnitVnd")) ?? 0);
          const qty = Number(cleanNumber(form.getFieldValue("tankQtyLiter")) ?? 0);
          const base = kind === "FINAL" ? invoiceQtyOf(data, qty) : qty;
          form.setFieldValue("extraCostVndPerLiter", Math.round(unit * base));
        }}
      >
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8, alignItems: "center" }}>
          <Tag color="blue">{data.orderNo}</Tag>
          <Tag>{data.supplierName || "--"}</Tag>
          <Tag color={kind === "FINAL" ? "green" : kind === "BILL_NORMALIZE" ? "purple" : "gold"}>{titleMap[kind]}</Tag>
          <Upload
            accept=".pdf,.txt,image/*"
            showUploadList={false}
            beforeUpload={(file) => {
              void importPricingSheet(file as File);
              return Upload.LIST_IGNORE;
            }}
          >
            <Button size="small" icon={<UploadOutlined />} loading={importingSheet}>
              Đọc ảnh/PDF
            </Button>
          </Upload>
        </div>

        <table className="term-price-sheet">
          <colgroup>
            <col style={{ width: "42%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "29%" }} />
            <col style={{ width: "16%" }} />
          </colgroup>
          <thead>
            <tr>
              <th>Nội dung</th>
              <th>Đơn vị tính</th>
              <th>Giá trị</th>
              <th>Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            <SheetRow label="Ngày bảng giá" note={kind === "ESTIMATE" ? "Tạm tính" : kind === "BILL_NORMALIZE" ? "Xuất hóa đơn" : "Chính thức"}>
              <Form.Item name="billDate" rules={[{ required: true, message: "Chọn ngày bảng giá" }]} noStyle>
                <DatePicker style={{ width: "100%" }} format="DD/MM/YYYY" />
              </Form.Item>
            </SheetRow>

            <SheetRow label="Sản phẩm">
              <SheetText>{data.lines?.[0]?.productName || data.productSummary || "--"}</SheetText>
            </SheetRow>

            <SheetRow label={kind === "FINAL" ? "Ngày bill (mốc Platts)" : "Ngày mốc Platts"}>
              <Space.Compact style={{ width: "100%" }}>
                <Form.Item name="plattsBaseDate" noStyle>
                  <DatePicker style={{ width: "55%" }} format="DD/MM/YYYY" />
                </Form.Item>
                <Button loading={fetchingPlatts} onClick={() => void fetchLast11Platts()} style={{ width: "45%" }}>
                  {kind === "FINAL" ? "Lấy 5 + 1 + 5" : "Lấy 11 ngày"}
                </Button>
              </Space.Compact>
              <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                {kind === "FINAL"
                  ? "T±5: 5 ngày có giá trước ngày bill, ngày bill và 5 ngày có giá sau"
                  : "T-1: 11 ngày có giá liền trước ngày mốc (không lấy ngày mốc)"}
              </div>
            </SheetRow>

            <SheetRow
              label={
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span>Giá Platts</span>
                  <Button size="small" type="link" onClick={() => setShowPlattsRows((value) => !value)}>
                    {showPlattsRows ? "Ẩn" : "Mở 11 ngày"}
                  </Button>
                </div>
              }
              strong
            >
              <SheetText>{preview.mops ? `TB ${fmt(preview.mops, 3)}` : "Chưa có giá"}</SheetText>
            </SheetRow>

            {showPlattsRows
              ? Array.from({ length: 11 }).map((_, index) => (
                  <SheetRow
                    key={index}
                    label={
                      <Form.Item name={["priceDays", index, "quoteDate"]} noStyle>
                        <DatePicker style={{ width: "100%" }} format="DD/MM/YYYY" />
                      </Form.Item>
                    }
                  >
                    <Form.Item name={["priceDays", index, "priceUsdPerBbl"]} noStyle>
                      <InputNumber min={0} style={{ width: "100%" }} precision={3} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
                    </Form.Item>
                  </SheetRow>
                ))
              : null}

            <SheetRow label="Giá trung bình MOPS" unit="USD/thùng">
              <Form.Item name="mopsAvgUsdPerBbl" noStyle>
                <InputNumber min={0} style={{ width: "100%" }} precision={3} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} placeholder={preview.mops ? fmt(preview.mops, 3) : "Tự tính từ Platts"} />
              </Form.Item>
            </SheetRow>

            <SheetRow label="Premium" unit="USD/thùng">
              <Form.Item name="premiumUsdPerBbl" noStyle>
                <InputNumber style={{ width: "100%" }} precision={3} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
              </Form.Item>
            </SheetRow>

            <SheetRow label="Thuế TTĐB" unit="USD/thùng">
              <Form.Item name="specialConsumptionTaxUsdPerBbl" noStyle>
                <InputNumber min={0} style={{ width: "100%" }} precision={3} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
              </Form.Item>
            </SheetRow>

            <SheetRow label="FOB" unit="USD/thùng" strong>
              <SheetText>{fmt(preview.fobUsdPerBbl, 3)}</SheetText>
            </SheetRow>

            <SheetRow label="Số thùng BILL" unit="thùng" note={kind === "BILL_NORMALIZE" || kind === "FINAL" ? "Theo giao nhận (thùng tại nhà máy)" : undefined}>
              <Form.Item name="billBarrelQty" noStyle>
                <Input
                  inputMode="decimal"
                  style={{ width: "100%" }}
                  placeholder={preview.billBarrelQty ? formatPlainDecimalComma(preview.billBarrelQty, 6) : undefined}
                  onChange={(event) => {
                    const sanitized = sanitizeNumericText(event.target.value);
                    if (sanitized !== event.target.value) {
                      form.setFieldValue("billBarrelQty", sanitized);
                    }
                  }}
                />
              </Form.Item>
            </SheetRow>

            <SheetRow label="Số tiền thanh toán" unit="USD">
              <SheetText>{fmt(preview.amountUsd, 3)}</SheetText>
            </SheetRow>

            <SheetRow label="Tỷ giá" unit="VND/USD">
              <Space.Compact style={{ width: "100%" }}>
                <Button loading={fetchingFx} onClick={fetchVcbFxRate}>
                  Lấy VCB
                </Button>
                <Form.Item name="fxRateDate" noStyle>
                  <DatePicker style={{ width: "42%" }} format="DD/MM/YYYY" />
                </Form.Item>
                <Form.Item name="fxRate" noStyle>
                  <InputNumber min={0} style={{ width: "42%" }} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
                </Form.Item>
              </Space.Compact>
            </SheetRow>

            <SheetRow label="Số tiền thanh toán" unit="VND">
              <SheetText>{fmt(preview.amountVnd)}</SheetText>
            </SheetRow>

            <SheetRow
              label={
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span>Chi phí & điều chỉnh BILL</span>
                  <Button size="small" type="link" onClick={() => setShowCostRows((value) => !value)}>
                    {showCostRows ? "Ẩn" : "Mở chi tiết"}
                  </Button>
                </div>
              }
              unit="VND"
              strong
              note={data.charter?.insuranceCount || data.charter?.inspectionCount ? "Có bảo hiểm/giám định từ vận hành" : undefined}
            >
              <SheetText>{fmt(preview.billTotal - preview.amountVnd)}</SheetText>
            </SheetRow>

            {showCostRows ? (
              <>
                <SheetRow
                  label="Bảo hiểm hàng hóa"
                  unit="VND"
                  note={
                    <CharterAmountNote
                      count={data.charter?.insuranceCount}
                      amount={data.charter?.insuranceVnd}
                      current={watched?.insuranceAmountVnd}
                      onApply={(value) => form.setFieldValue("insuranceAmountVnd", value)}
                    />
                  }
                >
                  <Form.Item name="insuranceAmountVnd" noStyle>
                    <InputNumber min={0} style={{ width: "100%" }} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
                  </Form.Item>
                </SheetRow>

                <SheetRow
                  label="Phí giám định"
                  unit="VND"
                  note={
                    <CharterAmountNote
                      count={data.charter?.inspectionCount}
                      amount={data.charter?.inspectionVnd}
                      current={watched?.inspectionFeeVnd}
                      onApply={(value) => form.setFieldValue("inspectionFeeVnd", value)}
                    />
                  }
                >
                  <Form.Item name="inspectionFeeVnd" noStyle>
                    <InputNumber min={0} style={{ width: "100%" }} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
                  </Form.Item>
                </SheetRow>

                <SheetRow label="Cước vận chuyển" unit="VND">
                  <Form.Item name="transportFeeVnd" noStyle>
                    <InputNumber min={0} style={{ width: "100%" }} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
                  </Form.Item>
                </SheetRow>

                <SheetRow label="Phí thuê kho" unit="VND">
                  <Form.Item name="storageFeeVnd" noStyle>
                    <InputNumber min={0} style={{ width: "100%" }} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
                  </Form.Item>
                </SheetRow>

                <SheetRow label="Hao hụt vận chuyển trừ thẳng vào lượng" unit="VND">
                  <Form.Item name="transportLossAmountVnd" noStyle>
                    <InputNumber min={0} style={{ width: "100%" }} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
                  </Form.Item>
                </SheetRow>
                <SheetRow label="Trừ cước/chi quỹ" unit="VND">
                  <Form.Item name="transportDeductionVnd" noStyle>
                    <InputNumber min={0} style={{ width: "100%" }} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
                  </Form.Item>
                </SheetRow>
              </>
            ) : null}

            <SheetRow label="Tổng tiền BILL" unit="VND" strong>
              <SheetText>{fmt(preview.billTotal)}</SheetText>
            </SheetRow>

            <SheetRow label="Số lượng bồn" unit="Lít">
              <SheetText>{fmt(preview.qty)}</SheetText>
            </SheetRow>

            <SheetRow label="Đơn giá/Lít TT bồn" unit="VND/lít" strong>
              <SheetText>{fmt(preview.unitAverage, 3)}</SheetText>
            </SheetRow>

            <SheetRow
              label={
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span>Phí bảo vệ môi trường</span>
                  <Button size="small" type="link" loading={fetchingEnvTax} onClick={fetchEnvironmentTax}>
                    Lấy BVMT
                  </Button>
                </div>
              }
              unit="VND/lít"
            >
              <Form.Item name="envTaxVndPerLiter" noStyle>
                <InputNumber min={0} style={{ width: "100%" }} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
              </Form.Item>
            </SheetRow>

            <SheetRow
              label="Chi phí khác"
              unit="VND/lít"
              note={kind === "FINAL" ? `Thành tiền = đơn giá × SL xuất HĐ ${fmt(invoiceQty)} lít` : "Thành tiền = đơn giá × số lượng nhập"}
            >
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 120px", gap: 6, alignItems: "center" }}>
                <Form.Item name="extraCostUnitVnd" noStyle>
                  <InputNumber min={0} style={{ width: "100%" }} precision={3} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
                </Form.Item>
                <div style={{ textAlign: "right", fontWeight: 700 }}>{fmt(cleanNumber(watched?.extraCostVndPerLiter) ?? 0)}</div>
                <Form.Item name="extraCostVndPerLiter" hidden>
                  <InputNumber />
                </Form.Item>
              </div>
            </SheetRow>

            <SheetRow
              label={
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span>Trích/chi quỹ</span>
                  <Form.Item name="fundAdjustmentMode" noStyle>
                    <Select
                      size="small"
                      style={{ width: 90 }}
                      options={[
                        { value: "TRICH", label: "Trích (+)" },
                        { value: "CHI", label: "Chi (−)" },
                      ]}
                    />
                  </Form.Item>
                </div>
              }
              unit="VND/lít"
            >
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 120px", gap: 6, alignItems: "center" }}>
                <Form.Item name="fundAdjustmentVndPerLiter" noStyle>
                  <InputNumber min={0} style={{ width: "100%" }} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
                </Form.Item>
                <div style={{ textAlign: "right", fontWeight: 700 }}>{fmt(preview.fundAdjustmentAmount)}</div>
              </div>
            </SheetRow>

            <SheetRow label="Đơn giá trước VAT" unit="VND/lít" strong>
              <SheetText>{fmt(preview.unitBeforeVat, 3)}</SheetText>
            </SheetRow>

            <SheetRow label="Thành tiền trước thuế VAT" unit="VND" strong>
              <SheetText>{fmt(preview.amountBeforeVat)}</SheetText>
            </SheetRow>

            <SheetRow
              label={kind === "BILL_NORMALIZE" || kind === "FINAL" ? "Số lượng mua" : "Số lượng nhập"}
              unit="Lít"
              strong
              note={
                kind === "BILL_NORMALIZE" || kind === "FINAL"
                  ? "Theo giao nhận (bill nhà máy thực tế)"
                  : orderedTotal && cleanNumber(watched?.tankQtyLiter) && Math.abs(Number(cleanNumber(watched?.tankQtyLiter)) - orderedTotal) >= 0.001
                    ? `Đơn đang đặt ${fmt(orderedTotal)} L — lưu bảng này sẽ đổi số đặt của đơn mua (và lệnh thuê tàu chưa xác nhận) theo số mới.`
                    : undefined
              }
            >
              <Form.Item
                name="tankQtyLiter"
                rules={[{ required: true, message: kind === "BILL_NORMALIZE" || kind === "FINAL" ? "Nhập số lượng mua" : "Nhập số lượng nhập" }]}
                noStyle
              >
                <InputNumber min={0.001} style={{ width: "100%" }} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} />
              </Form.Item>
            </SheetRow>

            <SheetRow label={`${fmt(preview.vatRate * 100)}% VAT`} unit="VND">
              <SheetText>{fmt(preview.vatAmount)}</SheetText>
            </SheetRow>

            <SheetRow label="Tổng tiền thanh toán" unit="VND" strong>
              <SheetText>{fmt(preview.totalAmount)}</SheetText>
            </SheetRow>

            <SheetRow
              label={
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span>Giá trị thanh toán theo đơn hàng</span>
                  <Form.Item name="contractPaymentRate" noStyle>
                    <InputNumber min={0} max={200} style={{ width: 84 }} precision={3} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} addonAfter="%" />
                  </Form.Item>
                </div>
              }
              unit="VND"
              strong
              note={
                preview.contractPaymentRate !== 100 || cleanNumber(watchedContractPaymentInput ?? undefined) !== undefined
                  ? `Tỷ lệ áp trên tiền hàng sau VAT · đơn giá trước VAT tương ứng ${fmt(preview.contractPaymentUnitBeforeVat, 6)} đ/lít`
                  : "Tỷ lệ áp trên tiền hàng sau VAT (BVMT, chi phí khác giữ nguyên)"
              }
            >
              <Space.Compact style={{ width: "100%" }}>
                <Form.Item name="contractPaymentAmountInputVnd" noStyle>
                  <InputNumber
                    min={0}
                    style={{ width: "100%" }}
                    placeholder={fmt(preview.contractPaymentAuto)}
                    parser={parseVietnameseNumber}
                    formatter={formatVietnameseNumber}
                  />
                </Form.Item>
                {cleanNumber(watchedContractPaymentInput ?? undefined) !== undefined ? (
                  <Button onClick={() => form.setFieldValue("contractPaymentAmountInputVnd", null)}>Tự tính</Button>
                ) : null}
              </Space.Compact>
            </SheetRow>

            <SheetRow
              label={
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span>Thu bảo lãnh</span>
                  <Form.Item name="bankGuaranteeRate" noStyle>
                    <InputNumber min={0} style={{ width: 84 }} precision={3} parser={parseVietnameseNumber} formatter={formatVietnameseNumber} addonAfter="%" />
                  </Form.Item>
                </div>
              }
              unit="VND"
              strong
            >
              <SheetText>{fmt(preview.bankGuaranteeFee)}</SheetText>
            </SheetRow>
          </tbody>
        </table>

        <Form.Item name="note" label="Ghi chú bảng giá" style={{ marginTop: 8, marginBottom: 0 }}>
          <Input.TextArea rows={2} />
        </Form.Item>

        <div style={{ marginTop: 8 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Ba bảng tạm tính, xuất hóa đơn và chính thức dùng cùng cấu trúc trường. Bảng sếp được xử lý riêng.
          </Text>
        </div>
      </Form>

      <style>
        {`
          .term-price-sheet {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            background: #fff;
            font-size: 13px;
          }
          .term-price-sheet th,
          .term-price-sheet td {
            border: 1px solid #1f2937;
            padding: 4px 6px;
            vertical-align: middle;
          }
          .term-price-sheet th {
            background: #f8fafc;
            text-align: center;
            font-weight: 900;
          }
          .term-price-sheet-label {
            font-weight: 700;
          }
          .term-price-sheet-label.strong,
          .term-price-sheet-value.strong {
            font-weight: 900;
          }
          .term-price-sheet-unit {
            text-align: center;
            color: #0f172a;
          }
          .term-price-sheet-value {
            text-align: right;
          }
          .term-price-sheet-note {
            color: #64748b;
            font-size: 12px;
          }
          .term-price-sheet .ant-form-item {
            margin-bottom: 0;
          }
        `}
      </style>
    </Modal>
  );
}
