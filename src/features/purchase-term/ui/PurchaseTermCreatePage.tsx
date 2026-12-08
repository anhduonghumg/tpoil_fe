import React, { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Tag,
  Typography,
  Upload,
  message,
} from "antd";
import { DeleteOutlined, LeftOutlined, PlusOutlined, RightOutlined, UploadOutlined } from "@ant-design/icons";

const SIDE_PANEL_KEY = "term-create.sidePanel";
import dayjs, { Dayjs } from "dayjs";
import { useNavigate, useSearchParams } from "react-router-dom";
import { apiCall } from "../../../shared/lib/api";

import { PartySelect } from "../../../shared/ui/PartySelect";
import { extractApiError } from "../../../shared/lib/httpError";
import { useProductSelect } from "../../products/hooks";
import { useSupplierLocationsSelect } from "../../purchases/hooks";
import { useGoodsOriginOptions } from "../../goods-origins/hooks";
import { TermPurchaseOrdersApi } from "../api";
import { HaiLinhApi } from "../haiLinh";
import {
  useCreateTermPurchaseOrder,
  useValidateTermPurchaseContract,
} from "../hooks";
import type {
  CreateTermPricingPayload,
  CreateTermPurchaseOrderPayload,
  TermTransportMode,
  UUID,
} from "../types";
import { notify, notifyApiError } from "../../../shared/lib/notification";

const { Text, Title } = Typography;

type TermLineForm = {
  productId?: UUID;
  supplierLocationId?: UUID;
  orderedQty?: number;
  taxRate?: number;
};

type PriceDayForm = {
  quoteDate?: Dayjs;
  priceUsdPerBbl?: number;
};

type FormValues = {
  goodsOriginId?: UUID;
  sheetTitle?: string;
  estimateLabel?: string;
  billNo?: string;
  supplierCustomerId?: UUID;
  supplierLocationId?: UUID;
  orderDate?: Dayjs;
  expectedDate?: Dayjs;
  transportMode?: TermTransportMode;
  charterVessel?: boolean;
  deliveryLocation?: string;
  contractNote?: string;
  paymentNote?: string;
  note?: string;

  lines?: TermLineForm[];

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
  inspectionFeeVnd?: number;
  transportFeeVnd?: number;
  storageFeeVnd?: number;
  transportDeductionVnd?: number;
  transportLossAmountVnd?: number;
  envTaxVndPerLiter?: number;
  extraCostUnitVnd?: number;
  fundAdjustmentVndPerLiter?: number;
  fundAdjustmentMode?: FundAdjustmentMode;
  contractPaymentRate?: number;
  bankGuaranteeRate?: number;
  pricingNote?: string;

  // Hải Linh: hồ sơ bắt đầu bằng đề nghị mua hàng (giá bán lẻ − chiết khấu tạm tính), không có bảng giá tạm tính.
  hlAppendixNo?: string;
  /** Phụ lục cho chọn 2 phương án giá → in mục 6 trên đề nghị mua hàng. */
  hlPriceChoice?: boolean;
  /** Mỗi dòng một sản phẩm → một hồ sơ TERM riêng; các hồ sơ in chung một đề nghị mua hàng. */
  hlLines?: HaiLinhLineForm[];
  hlBillDate?: Dayjs;
  hlVesselName?: string;
};

type HaiLinhLineForm = {
  productId?: UUID;
  orderedQty?: number;
  retail?: number;
  discount?: number;
  supplierLocationId?: UUID;
};

const hlLineUnit = (row?: HaiLinhLineForm) => Math.max(0, Number(row?.retail || 0) - Number(row?.discount || 0));

/**
 * Gom dòng thành hồ sơ: cùng mặt hàng + cùng giá (thường là cùng hàng, khác kho nhận HP/BN) là một lô,
 * một hồ sơ, một lần thanh toán. Khác mặt hàng hoặc khác giá thì tách hồ sơ riêng.
 */
function groupHaiLinhRows(rows: HaiLinhLineForm[]) {
  const groups = new Map<string, HaiLinhLineForm[]>();
  for (const row of rows) {
    const key = `${row.productId}|${Number(row.retail || 0)}|${Number(row.discount || 0)}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()];
}

const HAI_LINH_DELIVERY_LOCATION = "Kho xăng dầu Hải Linh Hải Phòng + Hải Linh Bắc Ninh";

type FundAdjustmentMode = "TRICH" | "CHI";

type ImportedPricingFields = Partial<
  Omit<
    FormValues,
    | "orderDate"
    | "expectedDate"
    | "billDate"
    | "plattsBaseDate"
    | "fxRateDate"
    | "priceDays"
    | "lines"
    | "extraCostUnitVnd"
  >
> & {
  billDate?: string;
  plattsBaseDate?: string;
  fxRateDate?: string;
  priceDays?: Array<{ quoteDate?: string; priceUsdPerBbl?: number }>;
  /** API đọc file trả tổng chi phí khi có số lượng, nếu không thì trả đơn giá/lít. */
  extraCostVndPerLiter?: number;
  note?: string;
};

type CreatedTermDetail = {
  id: UUID;
  lines?: Array<{ id: UUID; orderedQty?: number | null }>;
};

function toDate(value?: Dayjs) {
  return value ? value.format("YYYY-MM-DD") : undefined;
}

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

function fmt(value?: number | null, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value)))
    return "--";
  return new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: digits,
  }).format(Number(value));
}

function fmtFixed(value?: number | null, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value)))
    return "--";
  return new Intl.NumberFormat("vi-VN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(value));
}

function roundNumber(value: number, digits = 3) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function formatPlainDecimalComma(
  value: number | string | null | undefined,
  digits = 6,
): string {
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
      : cleaned.slice(0, commaIndex + 1) +
        cleaned.slice(commaIndex + 1).replace(/,/g, "");
  const dotIndex = withSingleComma.indexOf(".");
  if (commaIndex >= 0 || dotIndex < 0) return withSingleComma;
  return (
    withSingleComma.slice(0, dotIndex + 1) +
    withSingleComma.slice(dotIndex + 1).replace(/\./g, "")
  );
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

function calculatePreview(values?: FormValues) {
  const lines = values?.lines || [];
  const qtyFromLines = lines.reduce(
    (sum, line) => sum + Number(line?.orderedQty || 0),
    0,
  );
  const qty = cleanNumber(values?.tankQtyLiter) ?? qtyFromLines;
  const mops =
    cleanNumber(values?.mopsAvgUsdPerBbl) ??
    averagePriceDays(values?.priceDays) ??
    0;
  const premium = cleanNumber(values?.premiumUsdPerBbl) ?? 0;
  const specialTax = cleanNumber(values?.specialConsumptionTaxUsdPerBbl) ?? 0;
  const fxRate = cleanNumber(values?.fxRate) ?? 0;
  const envTax = cleanNumber(values?.envTaxVndPerLiter) ?? 0;
  const extraCostAmount = Math.round((cleanNumber(values?.extraCostUnitVnd) ?? 0) * qty);
  const fundAdjustment = signedFundAdjustment(values) ?? 0;
  const lossAmount = cleanNumber(values?.transportLossAmountVnd) ?? 0;
  const inspectionFeeVnd = cleanNumber(values?.inspectionFeeVnd) ?? 0;
  const transportFeeVnd = cleanNumber(values?.transportFeeVnd) ?? 0;
  const storageFeeVnd = cleanNumber(values?.storageFeeVnd) ?? 0;
  const transportDeductionVnd = cleanNumber(values?.transportDeductionVnd) ?? 0;
  const vatRate = Number(lines[0]?.taxRate ?? 8) / 100;

  const fobUsdPerBbl = roundNumber(mops + premium + specialTax, 3);
  const billBarrelQty =
    cleanNumber(values?.billBarrelQty) ?? (qty ? qty / 159 : 0);
  const amountUsd = fobUsdPerBbl * billBarrelQty;
  const amountVnd = amountUsd * fxRate;
  const baseVndPerLiter = fxRate ? (fobUsdPerBbl * fxRate) / 159 : 0;
  const billTotal =
    amountVnd +
    inspectionFeeVnd +
    transportFeeVnd +
    storageFeeVnd +
    lossAmount -
    transportDeductionVnd;
  const unitAverage = qty ? billTotal / qty : 0;
  const extraCost = qty ? extraCostAmount / qty : 0;
  const fundAdjustmentAmount = fundAdjustment * qty;
  const unitBeforeVat = unitAverage + envTax + extraCost + fundAdjustment;
  const amountBeforeVat = unitBeforeVat * qty;
  const vatAmount = amountBeforeVat * vatRate;
  const totalAmount = amountBeforeVat + vatAmount;
  const contractPaymentRate = cleanNumber(values?.contractPaymentRate) ?? 100;
  const contractPaymentAmount = (amountBeforeVat * contractPaymentRate) / 100;
  const bankGuaranteeRate = cleanNumber(values?.bankGuaranteeRate) ?? 0;
  const bankGuaranteeFee = (amountBeforeVat * bankGuaranteeRate) / 100;

  return {
    qty,
    mops,
    premium,
    fobUsdPerBbl,
    billBarrelQty,
    amountUsd,
    amountVnd,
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
    fxRate,
    unitBeforeVat,
    amountBeforeVat,
    vatAmount,
    totalAmount,
    contractPaymentRate,
    contractPaymentAmount,
    bankGuaranteeRate,
    bankGuaranteeFee,
    vatRate,
  };
}

function buildEstimatePayload(
  values: FormValues,
  created: CreatedTermDetail,
): CreateTermPricingPayload {
  if (!created.lines?.length) {
    throw new Error("TERM_LINES_NOT_FOUND_AFTER_CREATE");
  }

  const priceDays = (values.priceDays || [])
    .filter(
      (item) =>
        item?.quoteDate && cleanNumber(item.priceUsdPerBbl) !== undefined,
    )
    .map((item) => ({
      quoteDate: toDate(item.quoteDate)!,
      priceUsdPerBbl: Number(item.priceUsdPerBbl),
    }));
  const preview = calculatePreview(values);

  return {
    billDate: toDate(values.billDate) ?? toDate(values.orderDate)!,
    qtyBasisSelected: values.qtyBasisSelected ?? "V15",
    qtyBasisLocked: false,
    plattsBaseDate:
      toDate(values.plattsBaseDate) ??
      toDate(values.priceDays?.[0]?.quoteDate) ??
      toDate(values.orderDate),
    plattsDaysBefore: 11,
    plattsDaysAfter: 0,
    priceDays,
    mopsAvgUsdPerBbl:
      cleanNumber(values.mopsAvgUsdPerBbl) ??
      averagePriceDays(values.priceDays),
    premiumUsdPerBbl: cleanNumber(values.premiumUsdPerBbl),
    specialConsumptionTaxUsdPerBbl: cleanNumber(
      values.specialConsumptionTaxUsdPerBbl,
    ),
    fxRateDate: toDate(values.fxRateDate) ?? toDate(values.orderDate),
    fxStage: "ESTIMATE",
    fxRate: cleanNumber(values.fxRate),
    billBarrelQty:
      cleanNumber(values.billBarrelQty) ??
      preview.billBarrelQty,
    tankQtyLiter: cleanNumber(values.tankQtyLiter),
    inspectionFeeVnd: cleanNumber(values.inspectionFeeVnd),
    transportFeeVnd: cleanNumber(values.transportFeeVnd),
    storageFeeVnd: cleanNumber(values.storageFeeVnd),
    transportLossAmountVnd: cleanNumber(values.transportLossAmountVnd),
    transportDeductionVnd: cleanNumber(values.transportDeductionVnd),
    envTaxVndPerLiter: cleanNumber(values.envTaxVndPerLiter),
    extraCostVndPerLiter: preview.qty ? preview.extraCostAmount / preview.qty : 0,
    fundAdjustmentVndPerLiter: signedFundAdjustment(values),
    contractPaymentRate: cleanNumber(values.contractPaymentRate),
    bankGuaranteeRate: cleanNumber(values.bankGuaranteeRate),
    note: values.pricingNote?.trim() || undefined,
    lines: created.lines.map((line) => {
      const qty = Number(line.orderedQty || 0);
      return {
        purchaseOrderLineId: line.id,
        qtyActual: qty,
        qtyV15: qty,
      };
    }),
  };
}

function buildImportedValues(
  fields?: ImportedPricingFields | null,
  current?: FormValues,
): Partial<FormValues> {
  if (!fields) return {};

  const currentLine = current?.lines?.[0] || {};
  const nextLine = { ...currentLine };
  const next: Partial<FormValues> = {};

  if (fields.billDate) {
    next.billDate = dayjs(fields.billDate);
    next.orderDate = current?.orderDate || dayjs(fields.billDate);
  }
  if (fields.plattsBaseDate) next.plattsBaseDate = dayjs(fields.plattsBaseDate);
  if (fields.fxRateDate) next.fxRateDate = dayjs(fields.fxRateDate);
  if (fields.priceDays?.length) {
    next.priceDays = fields.priceDays.slice(0, 11).map((item) => ({
      quoteDate: item.quoteDate ? dayjs(item.quoteDate) : undefined,
      priceUsdPerBbl: item.priceUsdPerBbl,
    }));
  }

  if (fields.mopsAvgUsdPerBbl !== undefined)
    next.mopsAvgUsdPerBbl = fields.mopsAvgUsdPerBbl;
  if (fields.premiumUsdPerBbl !== undefined)
    next.premiumUsdPerBbl = fields.premiumUsdPerBbl;
  if (fields.specialConsumptionTaxUsdPerBbl !== undefined)
    next.specialConsumptionTaxUsdPerBbl = fields.specialConsumptionTaxUsdPerBbl;
  if (fields.fxRate !== undefined) next.fxRate = fields.fxRate;
  if (fields.billBarrelQty !== undefined)
    next.billBarrelQty = formatPlainDecimalComma(fields.billBarrelQty, 6);
  if (fields.tankQtyLiter !== undefined) {
    next.tankQtyLiter = fields.tankQtyLiter;
    nextLine.orderedQty = fields.tankQtyLiter;
  }
  if (fields.inspectionFeeVnd !== undefined)
    next.inspectionFeeVnd = fields.inspectionFeeVnd;
  if (fields.transportFeeVnd !== undefined)
    next.transportFeeVnd = fields.transportFeeVnd;
  if (fields.storageFeeVnd !== undefined)
    next.storageFeeVnd = fields.storageFeeVnd;
  if (fields.transportLossAmountVnd !== undefined)
    next.transportLossAmountVnd = fields.transportLossAmountVnd;
  if (fields.transportDeductionVnd !== undefined)
    next.transportDeductionVnd = fields.transportDeductionVnd;
  if (fields.envTaxVndPerLiter !== undefined)
    next.envTaxVndPerLiter = fields.envTaxVndPerLiter;
  if (fields.extraCostVndPerLiter !== undefined) {
    const importedQty = cleanNumber(fields.tankQtyLiter) ?? 0;
    next.extraCostUnitVnd = roundNumber(
      importedQty ? fields.extraCostVndPerLiter / importedQty : fields.extraCostVndPerLiter,
      3,
    );
  }
  if (fields.fundAdjustmentVndPerLiter !== undefined) {
    next.fundAdjustmentVndPerLiter = Math.abs(fields.fundAdjustmentVndPerLiter);
    next.fundAdjustmentMode =
      fields.fundAdjustmentVndPerLiter < 0 ? "CHI" : "TRICH";
  }
  if (fields.contractPaymentRate !== undefined)
    next.contractPaymentRate = fields.contractPaymentRate;
  if (fields.bankGuaranteeRate !== undefined)
    next.bankGuaranteeRate = fields.bankGuaranteeRate;
  if (fields.note) next.pricingNote = fields.note;

  next.lines = [nextLine];
  return next;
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
      <td className={strong ? "term-sheet-label strong" : "term-sheet-label"}>
        {label}
      </td>
      <td className="term-sheet-unit">{unit}</td>
      <td className={strong ? "term-sheet-value strong" : "term-sheet-value"}>
        {children}
      </td>
      <td className="term-sheet-note">{note}</td>
    </tr>
  );
}

function SheetText({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        minHeight: 25,
        display: "flex",
        alignItems: "center",
        justifyContent: "flex-end",
      }}
    >
      {children}
    </div>
  );
}

function RateAmountInput({
  name,
  amount,
}: {
  name: keyof FormValues;
  amount: number;
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "92px minmax(0, 1fr)",
        gap: 6,
        alignItems: "center",
      }}
    >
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

export default function TermPurchaseOrderCreatePage() {
  const [form] = Form.useForm<FormValues>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const presetSupplierCode = searchParams.get("ncc")?.trim().toUpperCase() || null;
  const [locKeyword, setLocKeyword] = useState("");
  const [savingEstimate, setSavingEstimate] = useState(false);
  const [fetchingPlatts, setFetchingPlatts] = useState(false);
  const [fetchingFx, setFetchingFx] = useState(false);
  const [fetchingEnvTax, setFetchingEnvTax] = useState(false);
  const [importingSheet, setImportingSheet] = useState(false);
  const [showPlattsRows, setShowPlattsRows] = useState(false);
  const [showCostRows, setShowCostRows] = useState(false);
  // Cột phải (tóm tắt, hợp đồng, ghi chú) đóng/mở được để bảng nhập rộng hơn; nhớ lựa chọn cho lần sau.
  const [sideOpen, setSideOpen] = useState(() => localStorage.getItem(SIDE_PANEL_KEY) !== "closed");
  const toggleSide = () =>
    setSideOpen((open) => {
      localStorage.setItem(SIDE_PANEL_KEY, open ? "closed" : "open");
      return !open;
    });

  const supplierCustomerId = Form.useWatch("supplierCustomerId", form);
  const orderDate = Form.useWatch("orderDate", form);
  const transportMode = Form.useWatch("transportMode", form);
  // preserve: đọc cả ô đang thu gọn (chi phí BILL, 11 ngày Platts) để phần xem trước không tính thiếu.
  const watched = Form.useWatch([], { form, preserve: true }) as FormValues | undefined;

  const createMutation = useCreateTermPurchaseOrder();
  const contractValidationQuery = useValidateTermPurchaseContract({
    supplierCustomerId,
    orderDate: toDate(orderDate),
  });
  const contractValidation = contractValidationQuery.data;
  const contractInvalid =
    !!supplierCustomerId && contractValidation?.valid === false;
  const contractLoading =
    !!supplierCustomerId && contractValidationQuery.isFetching;
  // Kiểu giá theo NCC: Hải Linh không có bảng giá tạm tính, hồ sơ bắt đầu bằng đề nghị mua hàng.
  const haiLinh = !!supplierCustomerId && contractValidation?.pricingMethod === "HAI_LINH";
  const hlRows = watched?.hlLines ?? [];
  const hlQty = hlRows.reduce((t, row) => t + Number(row?.orderedQty || 0), 0);
  const hlAmount = hlRows.reduce((t, row) => t + Math.round(hlLineUnit(row) * Number(row?.orderedQty || 0)), 0);
  const hlOrderCount = groupHaiLinhRows(hlRows.filter((row) => row?.productId)).length;
  // Mở từ lựa chọn "Đề nghị mua hàng – Hải Linh" (?ncc=HAILINH): chọn sẵn NCC theo mã.
  React.useEffect(() => {
    if (!presetSupplierCode) return;
    let cancelled = false;
    apiCall<any>("customer.select", { query: { keyword: presetSupplierCode, page: 1, pageSize: 20, role: "SUPPLIER" } })
      .then((res) => {
        const items: Array<{ id: string; code: string }> = res.data?.data?.items ?? [];
        const hit = items.find((item) => item.code?.toUpperCase() === presetSupplierCode);
        if (!cancelled && hit && !form.getFieldValue("supplierCustomerId")) {
          form.setFieldValue("supplierCustomerId", hit.id);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [presetSupplierCode, form]);

  React.useEffect(() => {
    if (haiLinh && !form.getFieldValue("deliveryLocation")) {
      form.setFieldValue("deliveryLocation", HAI_LINH_DELIVERY_LOCATION);
    }
  }, [haiLinh, form]);

  const productsQuery = useProductSelect("");
  const locQuery = useSupplierLocationsSelect(supplierCustomerId, locKeyword);
  const goodsOrigins = useGoodsOriginOptions();
  // Hải Linh: nguồn gốc hàng in vào câu giá tạm tính; mặc định NMLD Bình Sơn như trước.
  React.useEffect(() => {
    if (!haiLinh || form.getFieldValue("goodsOriginId")) return;
    const binhSon = goodsOrigins.items.find((item) => item.code === "BSR");
    if (binhSon) form.setFieldValue("goodsOriginId", binhSon.id);
  }, [haiLinh, goodsOrigins.items, form]);

  const productOptions = useMemo(
    () =>
      (productsQuery.data ?? []).map((product: any) => ({
        value: product.id,
        label: product.code
          ? `${product.code} - ${product.name}`
          : product.name,
      })),
    [productsQuery.data],
  );

  const locationOptions = useMemo(
    () =>
      (locQuery.data ?? []).map((location: any) => ({
        value: location.id,
        label: location.label ?? location.name ?? location.code ?? location.id,
      })),
    [locQuery.data],
  );

  const preview = useMemo(() => calculatePreview(watched), [watched]);

  const fetchLast10Platts = async () => {
    const productId = form.getFieldValue(["lines", 0, "productId"]);
    const baseDate: Dayjs | undefined =
      form.getFieldValue("plattsBaseDate") ||
      form.getFieldValue("billDate") ||
      form.getFieldValue("orderDate");

    if (!productId) {
      notify.warning("Chọn sản phẩm trước khi lấy giá Platts.");
      return;
    }

    if (!baseDate) {
      message.warning("Chọn ngày mốc Platts.");
      return;
    }

    setFetchingPlatts(true);
    try {
      const res = await TermPurchaseOrdersApi.getPlattsAverage({
        productId,
        baseDate: baseDate.format("YYYY-MM-DD"),
        limit: 11,
      });

      const items = (res?.items || []).map((item: any) => ({
        quoteDate: dayjs(item.quoteDate),
        priceUsdPerBbl: Number(item.priceUsdPerBbl),
      }));

      if (!items.length) {
        message.warning("Không tìm thấy giá Platts trước ngày đã chọn.");
        return;
      }

      form.setFieldsValue({
        priceDays: items,
        mopsAvgUsdPerBbl: averagePriceDays(items),
      });

      message.success(`Đã lấy ${items.length} ngày giá Platts gần nhất.`);
    } catch (error) {
      console.error(error);
      message.error("Lấy giá Platts thất bại.");
    } finally {
      setFetchingPlatts(false);
    }
  };

  const fetchVcbFxRate = async () => {
    const fxRateDate: Dayjs | undefined =
      form.getFieldValue("fxRateDate") ||
      form.getFieldValue("billDate") ||
      form.getFieldValue("orderDate");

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
        notify.warning("Không có tỷ giá VCB cho ngày đã chọn.");
        return;
      }

      form.setFieldsValue({ fxRate: rate });
      notify.success("Đã lấy tỷ giá VCB.");
    } catch (error) {
      console.error(error);
      notify.error("Lấy tỷ giá VCB thất bại.");
    } finally {
      setFetchingFx(false);
    }
  };

  const fetchEnvironmentTax = async () => {
    const productId = form.getFieldValue(["lines", 0, "productId"]);
    const taxDate: Dayjs | undefined =
      form.getFieldValue("billDate") ||
      form.getFieldValue("fxRateDate") ||
      form.getFieldValue("orderDate");

    if (!productId) {
      notify.warning("Chọn sản phẩm trước khi lấy phí BVMT.");
      return;
    }

    if (!taxDate) {
      notify.warning("Chọn ngày bill trước khi lấy phí BVMT.");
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
        notify.warning("Không có phí BVMT cho sản phẩm/ngày đã chọn.");
        return;
      }

      form.setFieldsValue({ envTaxVndPerLiter: Number(rawTax) });
      notify.success("Đã lấy phí BVMT.");
    } catch (error) {
      console.error(error);
      notify.error("Lấy phí BVMT thất bại.");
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
      notify.warning("Chỉ nhận PDF, ảnh hoặc file TXT.");
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      notify.warning("File bảng giá tối đa 8MB.");
      return;
    }

    setImportingSheet(true);
    try {
      const res = await TermPurchaseOrdersApi.importPricingSheet(file);
      const fields = (res?.fields ??
        res?.data?.fields ??
        {}) as ImportedPricingFields;
      const warnings = (res?.warnings ?? res?.data?.warnings ?? []) as string[];
      const supported = Boolean(res?.supported ?? res?.data?.supported);

      if (!supported) {
        notify.warning(res?.message || "Chưa đọc được dữ liệu từ file.");
        return;
      }

      form.setFieldsValue(
        buildImportedValues(fields, form.getFieldsValue(true)),
      );

      if (fields.priceDays?.length) setShowPlattsRows(true);
      if (
        fields.inspectionFeeVnd !== undefined ||
        fields.transportFeeVnd !== undefined ||
        fields.storageFeeVnd !== undefined ||
        fields.transportLossAmountVnd !== undefined ||
        fields.transportDeductionVnd !== undefined
      ) {
        setShowCostRows(true);
      }

      if (warnings.length) {
        notify.warning(
          `Đã đọc file, cần kiểm tra: ${warnings.slice(0, 2).join("; ")}`,
        );
      } else {
        notify.success("Đã đọc bảng giá và điền vào form.");
      }
    } catch (error: any) {
      console.error(error);
      notifyApiError(error, "Đọc bảng giá thất bại.");
    } finally {
      setImportingSheet(false);
    }
  };

  const initialValues: FormValues = {
    orderDate: dayjs(),
    expectedDate: dayjs().add(1, "day"),
    billDate: dayjs(),
    plattsBaseDate: dayjs(),
    qtyBasisSelected: "V15",
    fxRateDate: dayjs(),
    specialConsumptionTaxUsdPerBbl: 0,
    transportLossAmountVnd: 0,
    envTaxVndPerLiter: 0,
    extraCostUnitVnd: 0,
    inspectionFeeVnd: 0,
    transportFeeVnd: 0,
    storageFeeVnd: 0,
    transportDeductionVnd: 0,
    fundAdjustmentVndPerLiter: 0,
    fundAdjustmentMode: "TRICH",
    contractPaymentRate: 100,
    bankGuaranteeRate: 0,
    transportMode: "PIPELINE",
    charterVessel: false,
    priceDays: Array.from({ length: 11 }).map((_, index) => ({
      quoteDate: dayjs().subtract(10 - index, "day"),
    })),
    lines: [
      {
        taxRate: 8,
      },
    ],
    hlLines: [{}],
  };

  /**
   * Hải Linh: mỗi sản phẩm một hồ sơ (thanh toán, giao nhận, giá chính thức riêng) nhưng chung một đề nghị
   * mua hàng. Tạo lần lượt từng hồ sơ → lưu giá bán lẻ/chiết khấu/phụ lục + gắn nhóm → lập đề nghị.
   */
  const submitHaiLinh = async (values: FormValues) => {
    const rows = (values.hlLines || []).filter((row) => row && (row.productId || row.orderedQty || row.retail));
    if (!rows.length) {
      notify.error("Thêm ít nhất một sản phẩm.");
      return;
    }
    const bad = rows.findIndex((row) => !row.productId || !(Number(row.orderedQty) > 0) || !(Number(row.retail) > 0));
    if (bad >= 0) {
      notify.error(`Dòng ${bad + 1}: cần chọn mặt hàng, nhập số lượng và giá bán lẻ.`);
      return;
    }
    const vat = cleanNumber(values.lines?.[0]?.taxRate) ?? 8;
    const groups = groupHaiLinhRows(rows);

    setSavingEstimate(true);
    const created: Array<{ id: string; orderNo?: string }> = [];
    try {
      for (const group of groups) {
        const row = group[0];
        const payload: CreateTermPurchaseOrderPayload = {
          goodsOriginId: values.goodsOriginId || undefined,
          supplierCustomerId: values.supplierCustomerId!,
          supplierLocationId: row.supplierLocationId,
          orderDate: toDate(values.orderDate)!,
          expectedDate: toDate(values.expectedDate),
          // Nhận tại kho Hải Linh, xe lấy hàng: không thuê tàu.
          transportMode: "ROAD",
          charterVessel: false,
          deliveryLocation: values.deliveryLocation?.trim() || undefined,
          paymentNote: values.paymentNote?.trim() || undefined,
          note: values.note?.trim() || undefined,
          lines: group.map((line) => ({
            productId: line.productId!,
            supplierLocationId: line.supplierLocationId,
            orderedQty: Number(line.orderedQty),
            unitPrice: Math.round((hlLineUnit(line) / (1 + vat / 100)) * 100) / 100,
            taxRate: vat,
            discountAmount: 0,
          })),
        };
        const result = await createMutation.mutateAsync(payload);
        created.push({ id: result.id, orderNo: (result as any).orderNo });
      }

      const leaderId = created[0].id;
      for (let i = 0; i < created.length; i += 1) {
        await HaiLinhApi.updateSetup(created[i].id, {
          retailPriceVndPerLiter: Number(groups[i][0].retail),
          provisionalDiscountVndPerLiter: Number(groups[i][0].discount || 0),
          appendixNo: values.hlAppendixNo?.trim() || null,
          cargoBillDate: values.hlBillDate ? values.hlBillDate.format("YYYY-MM-DD") : null,
          cargoVesselName: values.hlVesselName?.trim() || null,
          orderGroupId: created.length > 1 ? leaderId : null,
          params: { priceChoice: !!values.hlPriceChoice },
        });
        await TermPurchaseOrdersApi.generateOrderDocument(created[i].id, {
          paymentMethodText: values.paymentNote?.trim() || undefined,
        });
      }
      message.success(
        created.length > 1
          ? `Đã tạo ${created.length} hồ sơ (${created.map((c) => c.orderNo).filter(Boolean).join(", ")}) và lập chung một đề nghị mua hàng.`
          : "Đã tạo hồ sơ và lập đề nghị mua hàng. Bấm In ở mục Đơn đặt hàng để in.",
      );
      navigate(`/purchase-terms/${leaderId}`);
    } catch (error) {
      console.error(error);
      if (created.length) {
        message.error(
          `Đã tạo ${created.length}/${groups.length} hồ sơ (${created.map((c) => c.orderNo).filter(Boolean).join(", ")}), nhưng bước sau bị lỗi: ${extractApiError(error).message}`,
        );
        navigate(`/purchase-terms/${created[0].id}`);
      } else {
        notifyApiError(error, "Tạo hồ sơ thất bại.");
      }
    } finally {
      setSavingEstimate(false);
    }
  };

  const onFinish = async (submitted: FormValues) => {
    // onFinish chỉ trả các ô đang hiển thị; gộp cả giá trị của ô đang thu gọn (chi phí BILL, bảo hiểm/giám
    // định nhập ở phần thuê tàu) để bảng tạm không bị mất số.
    const values: FormValues = { ...(form.getFieldsValue(true) as FormValues), ...submitted };
    if (contractValidation?.valid === false) {
      notify.error(
        contractValidation.message ||
          "Nhà cung cấp chưa có hợp đồng mua hàng TERM hợp lệ",
      );
      return;
    }

    if (haiLinh) {
      await submitHaiLinh(values);
      return;
    }

    const line = values.lines?.[0];
    if (!line?.productId || !cleanNumber(line.orderedQty)) {
      notify.error("Cần chọn sản phẩm và nhập sản lượng tạm tính.");
      return;
    }

    const previewAtSubmit = calculatePreview(values);
    const payload: CreateTermPurchaseOrderPayload = {
      goodsOriginId: values.goodsOriginId || undefined,
      supplierCustomerId: values.supplierCustomerId!,
      supplierLocationId: values.supplierLocationId,
      orderDate: toDate(values.orderDate)!,
      expectedDate: toDate(values.expectedDate),
      transportMode: values.transportMode,
      charterVessel:
        values.transportMode === "SEA" ? !!values.charterVessel : false,
      deliveryLocation: values.deliveryLocation?.trim() || undefined,
      paymentNote: values.paymentNote?.trim() || undefined,
      note: values.note?.trim() || undefined,
      billInfo: {
        premium: cleanNumber(values.premiumUsdPerBbl),
      },
      lines: [
        {
          productId: line.productId,
          supplierLocationId:
            line.supplierLocationId || values.supplierLocationId,
          orderedQty: Number(line.orderedQty),
          unitPrice: previewAtSubmit.unitBeforeVat || undefined,
          taxRate: cleanNumber(line.taxRate) ?? 8,
          discountAmount: 0,
        },
      ],
    };

    setSavingEstimate(true);
    let result: Awaited<ReturnType<typeof createMutation.mutateAsync>> | null =
      null;

    try {
      result = await createMutation.mutateAsync(payload);
      const createdDetail = (result as any).lines?.length
        ? (result as any)
        : await TermPurchaseOrdersApi.detail(result.id);

      await TermPurchaseOrdersApi.createEstimatePricing(
        result.id,
        buildEstimatePayload(values, createdDetail),
      );

      message.success("Đã tạo đơn mua kỳ hạn và bảng giá tạm tính.");
      navigate(`/purchase-terms/${result.id}`);
    } catch (error) {
      console.error(error);

      if (result?.id) {
        const apiError = extractApiError(error);
        message.error(
          `Đã tạo đơn mua kỳ hạn, nhưng bảng giá tạm tính chưa lưu được: ${apiError.message}`,
        );
        navigate(`/purchase-terms/${result.id}`);
      }
    } finally {
      setSavingEstimate(false);
    }
  };

  return (
    <div
      // Không tự cuộn riêng: để khung app cuộn, tránh hai thanh cuộn chồng nhau.
      style={{
        background: "#f6f8fb",
        padding: 10,
      }}
    >
      <div style={{ maxWidth: 1320, margin: "0 auto" }}>
        <Form<FormValues>
          form={form}
          layout="vertical"
          size="small"
          initialValues={initialValues}
          onFinish={onFinish}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 10,
              alignItems: "center",
              marginBottom: 8,
              flexWrap: "wrap",
            }}
          >
            <div>
              <Title level={4} style={{ margin: 0 }}>
                {haiLinh ? "Đề nghị mua hàng TERM – Hải Linh" : "Bảng giá tạm tính TERM"}
              </Title>
              <Text type="secondary">
                {haiLinh
                  ? "Hải Linh không có bảng giá tạm tính: hồ sơ bắt đầu bằng đề nghị mua hàng theo giá bán lẻ − chiết khấu tạm tính."
                  : "Nhập hồ sơ theo đúng bố cục bảng giá tạm tính, sau khi lưu hệ thống tự tạo đơn mua kỳ hạn."}
              </Text>
            </div>
            <Space>
              {haiLinh ? null : (
              <Upload
                accept=".pdf,.txt,image/*"
                showUploadList={false}
                beforeUpload={(file) => {
                  void importPricingSheet(file as File);
                  return Upload.LIST_IGNORE;
                }}
              >
                <Button icon={<UploadOutlined />} loading={importingSheet}>
                  Đọc ảnh/PDF
                </Button>
              </Upload>
              )}
              <Button onClick={() => navigate(-1)}>Quay lại</Button>
              <Button
                type="primary"
                loading={createMutation.isPending || savingEstimate}
                disabled={contractInvalid || contractLoading || savingEstimate}
                onClick={() => form.submit()}
              >
                {haiLinh ? "Lưu & lập đề nghị mua hàng" : "Lưu bảng giá tạm tính"}
              </Button>
            </Space>
          </div>

          {!sideOpen && contractInvalid ? (
            <Alert type="error" showIcon style={{ marginBottom: 8 }} message={contractValidation?.message || "Nhà cung cấp chưa có hợp đồng mua hàng TERM hợp lệ"} />
          ) : null}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: sideOpen ? "minmax(0, 1fr) 300px" : "minmax(0, 1fr) 6px",
              gap: 10,
              alignItems: "start",
            }}
          >
            <Card
              size="small"
              style={{ borderRadius: 8 }}
              styles={{ body: { padding: 10 } }}
            >
              <div className="term-sheet-title">{haiLinh ? "ĐỀ NGHỊ MUA HÀNG" : "BẢNG GIÁ TẠM TÍNH"}</div>
              <table className="term-sheet">
                <colgroup>
                  <col style={{ width: "44%" }} />
                  <col style={{ width: "13%" }} />
                  <col style={{ width: "27%" }} />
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
                  <SheetRow
                    label="Nguồn gốc hàng hóa"
                    note={
                      !goodsOrigins.loading && !goodsOrigins.options.length ? (
                        <a href="/purchase/goods-origins" target="_blank" rel="noreferrer">
                          Thêm danh mục
                        </a>
                      ) : haiLinh ? (
                        "In vào câu giá tạm tính"
                      ) : undefined
                    }
                  >
                    <Form.Item name="goodsOriginId" noStyle>
                      <Select
                        showSearch
                        allowClear
                        style={{ width: "100%" }}
                        placeholder="Chọn nguồn gốc hàng"
                        optionFilterProp="label"
                        loading={goodsOrigins.loading}
                        options={goodsOrigins.options}
                        notFoundContent="Chưa có nguồn gốc hàng"
                      />
                    </Form.Item>
                  </SheetRow>

                  <SheetRow
                    label="Nhà cung cấp"
                    note={contractLoading ? "Đang kiểm tra" : undefined}
                  >
                    <Form.Item
                      name="supplierCustomerId"
                      rules={[{ required: true, message: "Chọn nhà cung cấp" }]}
                      noStyle
                    >
                      <PartySelect
                        partyRole="SUPPLIER"
                        style={{ width: "100%" }}
                        displayMode="code"
                        fallbackLabel={presetSupplierCode}
                        placeholder="Chọn nhà cung cấp"
                        onChange={(value) => {
                          form.setFieldsValue({
                            supplierCustomerId: value || undefined,
                            supplierLocationId: undefined,
                            lines: [
                              {
                                ...(form.getFieldValue(["lines", 0]) || {}),
                                supplierLocationId: undefined,
                              },
                            ],
                          });
                          setLocKeyword("");
                        }}
                      />
                    </Form.Item>
                  </SheetRow>

                  <SheetRow
                    label="Ngày giao nhận hàng dự kiến"
                    note={
                      <Form.Item name="contractNote" noStyle>
                        <Input placeholder="Laycan..." />
                      </Form.Item>
                    }
                  >
                    <Space.Compact style={{ width: "100%" }}>
                      <Form.Item
                        name="orderDate"
                        rules={[{ required: true, message: "Chọn ngày hồ sơ" }]}
                        noStyle
                      >
                        <DatePicker
                          style={{ width: "50%" }}
                          format="DD/MM/YYYY"
                        />
                      </Form.Item>
                      <Form.Item name="expectedDate" noStyle>
                        <DatePicker
                          style={{ width: "50%" }}
                          format="DD/MM/YYYY"
                        />
                      </Form.Item>
                    </Space.Compact>
                  </SheetRow>

                  {haiLinh ? (
                    <>
                      <SheetRow
                        label="Số phụ lục hợp đồng"
                        note={
                          <Form.Item name="hlPriceChoice" valuePropName="checked" noStyle>
                            <Checkbox>Cho chọn 2 phương án giá</Checkbox>
                          </Form.Item>
                        }
                      >
                        <Form.Item name="hlAppendixNo" noStyle>
                          <Input placeholder="VD 87.2025" />
                        </Form.Item>
                      </SheetRow>
                      <tr>
                        <td colSpan={4} style={{ padding: 0, height: "auto" }}>
                          <Form.List name="hlLines">
                            {(fields, { add, remove }) => (
                              <table className="term-sheet hl-lines">
                                <colgroup>
                                  <col style={{ width: 34 }} />
                                  <col style={{ width: "20%" }} />
                                  <col style={{ width: "12%" }} />
                                  <col style={{ width: "10%" }} />
                                  <col style={{ width: "9%" }} />
                                  <col style={{ width: "9%" }} />
                                  <col style={{ width: "16%" }} />
                                  <col style={{ width: "13%" }} />
                                  <col style={{ width: 34 }} />
                                </colgroup>
                                <thead>
                                  <tr>
                                    <th>TT</th>
                                    <th>Mặt hàng</th>
                                    <th>Số lượng (lít)</th>
                                    <th>Giá bán lẻ</th>
                                    <th>CK tạm tính</th>
                                    <th>Giá thanh toán</th>
                                    <th>Thành tiền</th>
                                    <th>Kho nhận</th>
                                    <th />
                                  </tr>
                                </thead>
                                <tbody>
                                  {fields.map((field, index) => {
                                    const row = hlRows[field.name];
                                    const unit = hlLineUnit(row);
                                    return (
                                      <tr key={field.key}>
                                        <td style={{ textAlign: "center" }}>{index + 1}</td>
                                        <td>
                                          <Form.Item name={[field.name, "productId"]} noStyle>
                                            <Select
                                              style={{ width: "100%" }}
                                              showSearch
                                              placeholder="Chọn mặt hàng"
                                              optionFilterProp="label"
                                              loading={productsQuery.isLoading}
                                              options={productOptions}
                                            />
                                          </Form.Item>
                                        </td>
                                        <td>
                                          <Form.Item name={[field.name, "orderedQty"]} noStyle>
                                            <InputNumber min={0} style={{ width: "100%" }} placeholder="2.000.000" />
                                          </Form.Item>
                                        </td>
                                        <td>
                                          <Form.Item name={[field.name, "retail"]} noStyle>
                                            <InputNumber min={0} style={{ width: "100%" }} />
                                          </Form.Item>
                                        </td>
                                        <td>
                                          <Form.Item name={[field.name, "discount"]} noStyle>
                                            <InputNumber min={0} style={{ width: "100%" }} />
                                          </Form.Item>
                                        </td>
                                        <td className="term-sheet-value">{unit ? fmt(unit) : ""}</td>
                                        <td className="term-sheet-value">{unit ? fmt(Math.round(unit * Number(row?.orderedQty || 0))) : ""}</td>
                                        <td>
                                          <Form.Item name={[field.name, "supplierLocationId"]} noStyle>
                                            <Select
                                              style={{ width: "100%" }}
                                              showSearch
                                              allowClear
                                              placeholder="Kho"
                                              filterOption={false}
                                              onSearch={setLocKeyword}
                                              loading={locQuery.isLoading}
                                              options={locationOptions}
                                            />
                                          </Form.Item>
                                        </td>
                                        <td style={{ textAlign: "center" }}>
                                          {fields.length > 1 ? (
                                            <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                                          ) : null}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                  <tr>
                                    <td />
                                    <td style={{ fontWeight: 900, textAlign: "center" }}>Tổng cộng</td>
                                    <td className="term-sheet-value strong">{fmt(hlQty)}</td>
                                    <td />
                                    <td />
                                    <td />
                                    <td className="term-sheet-value strong">{fmt(hlAmount)}</td>
                                    <td colSpan={2} />
                                  </tr>
                                  <tr>
                                    <td colSpan={9}>
                                      <Space size={8}>
                                        <Button
                                          size="small"
                                          type="dashed"
                                          icon={<PlusOutlined />}
                                          onClick={() => {
                                            const last = hlRows[hlRows.length - 1];
                                            add({ productId: last?.productId, retail: last?.retail, discount: last?.discount });
                                          }}
                                        >
                                          Thêm dòng
                                        </Button>
                                        <Text type="secondary" style={{ fontSize: 12 }}>
                                          Cùng mặt hàng, cùng giá (VD khác kho nhận) gộp một hồ sơ; khác mặt hàng thì tách hồ sơ, in chung một đề nghị.
                                        </Text>
                                      </Space>
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            )}
                          </Form.List>
                        </td>
                      </tr>
                      <SheetRow label="Thuế GTGT" unit="%">
                        <Form.Item name={["lines", 0, "taxRate"]} noStyle>
                          <InputNumber min={0} max={100} style={{ width: "100%" }} />
                        </Form.Item>
                      </SheetRow>
                      <SheetRow label="Địa điểm nhận hàng">
                        <Form.Item name="deliveryLocation" noStyle>
                          <Input />
                        </Form.Item>
                      </SheetRow>
                      <SheetRow label="Bill nhà máy / tàu (nếu đã biết)">
                        <Space.Compact style={{ width: "100%" }}>
                          <Form.Item name="hlBillDate" noStyle>
                            <DatePicker style={{ width: "45%" }} format="DD/MM/YYYY" placeholder="Ngày bill" />
                          </Form.Item>
                          <Form.Item name="hlVesselName" noStyle>
                            <Input style={{ width: "55%" }} placeholder="Tên tàu, VD Hải Linh 02" />
                          </Form.Item>
                        </Space.Compact>
                      </SheetRow>
                    </>
                  ) : (
                  <>
                  <SheetRow label="Hình thức nhận hàng">
                    <Space.Compact style={{ width: "100%" }}>
                      <Form.Item
                        name="transportMode"
                        rules={[{ required: true }]}
                        noStyle
                      >
                        <Select
                          style={{
                            width: transportMode === "SEA" ? "50%" : "100%",
                          }}
                          options={[
                            { value: "PIPELINE", label: "Đường ống" },
                            { value: "SEA", label: "Đường biển" },
                          ]}
                        />
                      </Form.Item>
                      {transportMode === "SEA" ? (
                        <Form.Item
                          name="charterVessel"
                          valuePropName="checked"
                          noStyle
                        >
                          <Checkbox
          
                            style={{
                              width: "50%",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              border: "1px solid #d9d9d9",
                              borderLeft: 0,
                              borderRadius: "0 6px 6px 0",
                  
                            }}
                          >
                            Thuê tàu
                          </Checkbox>
                        </Form.Item>
                      ) : null}
                    </Space.Compact>
                  </SheetRow>

                  {/* Thuê tàu: mua hàng dự tính tiền giám định ngay khi tạo đơn. Ô này dùng chung số với dòng
                      tương ứng của bảng tạm và được báo cho vận hành khi lưu. Bảo hiểm hàng hóa chỉ có ở Bảng sếp. */}
                  {transportMode === "SEA" && watched?.charterVessel ? (
                    <>
                      <SheetRow label="Tiền giám định" unit="VND">
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          value={watched?.inspectionFeeVnd}
                          onChange={(value) => form.setFieldValue("inspectionFeeVnd", value ?? 0)}
                        />
                      </SheetRow>
                    </>
                  ) : null}

                  <SheetRow label="Kho đến">
                    <Form.Item name="supplierLocationId" noStyle>
                      <Select
                        showSearch
                        allowClear
                        disabled={!supplierCustomerId}
                        placeholder={
                          supplierCustomerId
                            ? "Chọn kho nhận"
                            : "Chọn NCC trước"
                        }
                        filterOption={false}
                        onSearch={setLocKeyword}
                        loading={locQuery.isLoading}
                        options={locationOptions}
                        onChange={(value) => {
                          const currentLine =
                            form.getFieldValue(["lines", 0]) || {};
                          form.setFieldsValue({
                            supplierLocationId: value,
                            lines: [
                              {
                                ...currentLine,
                                supplierLocationId:
                                  currentLine.supplierLocationId || value,
                              },
                            ],
                          });
                        }}
                      />
                    </Form.Item>
                  </SheetRow>

                  <SheetRow label="Sản phẩm">
                    <Form.Item
                      name={["lines", 0, "productId"]}
                      rules={[{ required: true, message: "Chọn sản phẩm" }]}
                      noStyle
                    >
                      <Select
                        showSearch
                        placeholder="Chọn sản phẩm"
                        optionFilterProp="label"
                        loading={productsQuery.isLoading}
                        options={productOptions}
                      />
                    </Form.Item>
                  </SheetRow>

                  <SheetRow label="Ngày" strong>
                    <SheetText>Giá Platts</SheetText>
                  </SheetRow>

                  <SheetRow label="Ngày mốc Platts">
                    <Space.Compact style={{ width: "100%" }}>
                      <Form.Item name="plattsBaseDate" noStyle>
                        <DatePicker
                          style={{ width: "55%" }}
                          format="DD/MM/YYYY"
                        />
                      </Form.Item>
                      <Button
                        loading={fetchingPlatts}
                        onClick={fetchLast10Platts}
                        style={{ width: "45%" }}
                      >
                        Lấy 11 ngày
                      </Button>
                    </Space.Compact>
                  </SheetRow>
                  <SheetRow
                    label={
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span>Giá Platts</span>
                        <Button
                          size="small"
                          type="link"
                          onClick={() => setShowPlattsRows((value) => !value)}
                        >
                          {showPlattsRows ? "Ẩn" : "Mở 11 ngày"}
                        </Button>
                      </div>
                    }
                    strong
                  >
                    <SheetText>
                      {preview.mops
                        ? `TB ${fmt(preview.mops, 3)}`
                        : "Chưa có giá"}
                    </SheetText>
                  </SheetRow>

                  {showPlattsRows
                    ? Array.from({ length: 11 }).map((_, index) => (
                        <SheetRow
                          key={index}
                          label={
                            <Form.Item
                              name={["priceDays", index, "quoteDate"]}
                              noStyle
                            >
                              <DatePicker
                                style={{ width: "100%" }}
                                format="DD/MM/YYYY"
                              />
                            </Form.Item>
                          }
                        >
                          <Form.Item
                            name={["priceDays", index, "priceUsdPerBbl"]}
                            noStyle
                          >
                            <InputNumber
                              min={0}
                              style={{ width: "100%" }}
                              precision={3}
                            />
                          </Form.Item>
                        </SheetRow>
                      ))
                    : null}

                  <SheetRow label="Giá trung bình MOPS" unit="USD/thùng">
                    <Form.Item name="mopsAvgUsdPerBbl" noStyle>
                      <InputNumber
                        min={0}
                        style={{ width: "100%" }}
                        precision={3}
                        placeholder={
                          preview.mops
                            ? fmt(preview.mops, 3)
                            : "Tự tính từ Platts"
                        }
                      />
                    </Form.Item>
                  </SheetRow>

                  <SheetRow label="Premium" unit="USD/thùng">
                    <Form.Item name="premiumUsdPerBbl" noStyle>
                      <InputNumber style={{ width: "100%" }} precision={3} />
                    </Form.Item>
                  </SheetRow>

                  <SheetRow label="FOB" unit="USD/thùng" strong>
                    <SheetText>{fmt(preview.fobUsdPerBbl, 3)}</SheetText>
                  </SheetRow>

                  <SheetRow label="Đơn giá thùng" unit="USD/thùng" strong>
                    <SheetText>{fmt(preview.fobUsdPerBbl, 3)}</SheetText>
                  </SheetRow>

                  <SheetRow label="Số thùng BILL" unit="thùng">
                    <Form.Item name="billBarrelQty" noStyle>
                      <Input
                        inputMode="decimal"
                        style={{ width: "100%" }}
                        placeholder={
                          preview.billBarrelQty
                            ? formatPlainDecimalComma(preview.billBarrelQty, 6)
                            : undefined
                        }
                        onChange={(event) => {
                          const sanitized = sanitizeNumericText(
                            event.target.value,
                          );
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

                  <SheetRow
                    label="Số lượng lít thực tế giao nhận tạm tính"
                    unit="Lít"
                  >
                    <Form.Item
                      name={["lines", 0, "orderedQty"]}
                      rules={[{ required: true, message: "Nhập sản lượng" }]}
                      noStyle
                    >
                      <InputNumber min={0.001} style={{ width: "100%" }} />
                    </Form.Item>
                  </SheetRow>

                  <SheetRow
                    label="Số lượng thùng giao nhận tạm tính"
                    unit="Thùng"
                  >
                    <SheetText>{fmtFixed(preview.qty / 159, 5)}</SheetText>
                  </SheetRow>

                  <SheetRow
                    label={
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <span>Tỷ giá tạm tính</span>
                        <Button
                          size="small"
                          loading={fetchingFx}
                          onClick={fetchVcbFxRate}
                        >
                          Lấy VCB
                        </Button>
                      </div>
                    }
                    unit="VND/USD"
                  >
                    <Space.Compact style={{ width: "100%" }}>
                      <Form.Item name="fxRateDate" noStyle>
                        <DatePicker
                          style={{ width: "50%" }}
                          format="DD/MM/YYYY"
                        />
                      </Form.Item>
                      <Form.Item name="fxRate" noStyle>
                        <InputNumber min={0} style={{ width: "50%" }} />
                      </Form.Item>
                    </Space.Compact>
                  </SheetRow>

                  <SheetRow label="Số tiền thanh toán" unit="VND">
                    <SheetText>{fmt(preview.amountVnd)}</SheetText>
                  </SheetRow>

                  <SheetRow
                    label={
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span>Chi phí & điều chỉnh BILL</span>
                        <Button
                          size="small"
                          type="link"
                          onClick={() => setShowCostRows((value) => !value)}
                        >
                          {showCostRows ? "Ẩn" : "Mở chi tiết"}
                        </Button>
                      </div>
                    }
                    unit="VND"
                    strong
                  >
                    <SheetText>
                      {fmt(preview.billTotal - preview.amountVnd)}
                    </SheetText>
                  </SheetRow>

                  {showCostRows ? (
                    <>
                      <SheetRow label="Phí giám định" unit="VND">
                        <Form.Item name="inspectionFeeVnd" noStyle>
                          <InputNumber min={0} style={{ width: "100%" }} />
                        </Form.Item>
                      </SheetRow>

                      <SheetRow label="Cước vận chuyển" unit="VND">
                        <Form.Item name="transportFeeVnd" noStyle>
                          <InputNumber min={0} style={{ width: "100%" }} />
                        </Form.Item>
                      </SheetRow>

                      <SheetRow label="Phí thuê kho" unit="VND">
                        <Form.Item name="storageFeeVnd" noStyle>
                          <InputNumber min={0} style={{ width: "100%" }} />
                        </Form.Item>
                      </SheetRow>

                      <SheetRow
                        label="Hao hụt vận chuyển trừ thẳng vào lượng"
                        unit="VND"
                      >
                        <Form.Item name="transportLossAmountVnd" noStyle>
                          <InputNumber min={0} style={{ width: "100%" }} />
                        </Form.Item>
                      </SheetRow>

                      <SheetRow label="Trừ cước/chi quỹ" unit="VND">
                        <Form.Item name="transportDeductionVnd" noStyle>
                          <InputNumber min={0} style={{ width: "100%" }} />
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
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <span>Phí bảo vệ môi trường</span>
                        <Button
                          size="small"
                          loading={fetchingEnvTax}
                          onClick={fetchEnvironmentTax}
                        >
                          Lấy BVMT
                        </Button>
                      </div>
                    }
                    unit="VND/lít"
                  >
                    <Form.Item name="envTaxVndPerLiter" noStyle>
                      <InputNumber min={0} style={{ width: "100%" }} />
                    </Form.Item>
                  </SheetRow>

                  <SheetRow
                    label="Chi phí khác"
                    unit="VND/lít"
                    note="Thành tiền = đơn giá × số lượng nhập"
                  >
                    <div className="term-sheet-extra-cost">
                      <Form.Item name="extraCostUnitVnd" noStyle>
                        <InputNumber
                          size="small"
                          min={0}
                          precision={3}
                          style={{ width: "100%" }}
                          parser={(value) => parseFloat((value ?? "").replace(/\./g, "").replace(/,/g, "."))}
                          formatter={(value, { userTyping, input }) =>
                            userTyping ? input : value == null || String(value) === "" ? "" : fmt(Number(value), 6)
                          }
                        />
                      </Form.Item>
                      <div style={{ textAlign: "right", fontWeight: 700, overflowWrap: "anywhere" }}>
                        {fmt(preview.extraCostAmount)}
                      </div>
                    </div>
                  </SheetRow>

                  <SheetRow
                    label={
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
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
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "minmax(0, 1fr) 120px",
                        gap: 6,
                        alignItems: "center",
                      }}
                    >
                      <Form.Item name="fundAdjustmentVndPerLiter" noStyle>
                        <InputNumber min={0} style={{ width: "100%" }} />
                      </Form.Item>
                      <div style={{ textAlign: "right", fontWeight: 700 }}>
                        {fmt(preview.fundAdjustmentAmount)}
                      </div>
                    </div>
                  </SheetRow>

                  <SheetRow label="Đơn giá trước VAT" unit="VND" strong>
                    <SheetText>{fmt(preview.unitBeforeVat, 3)}</SheetText>
                  </SheetRow>

                  <SheetRow label="Thành tiền trước thuế VAT" unit="VND" strong>
                    <SheetText>{fmt(preview.amountBeforeVat)}</SheetText>
                  </SheetRow>

                  <SheetRow label="Số lượng nhập" unit="Lít" strong>
                    <Form.Item
                      name="tankQtyLiter"
                      rules={[
                        { required: true, message: "Nhập số lượng nhập" },
                      ]}
                      noStyle
                    >
                      <InputNumber
                        min={0.001}
                        style={{ width: "100%" }}
                        placeholder={preview.qty ? fmt(preview.qty) : undefined}
                      />
                    </Form.Item>
                  </SheetRow>

                  <SheetRow
                    label={
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span>VAT</span>
                        <Form.Item name={["lines", 0, "taxRate"]} noStyle>
                          <InputNumber
                            min={0}
                            max={100}
                            style={{ width: 84 }}
                            addonAfter="%"
                          />
                        </Form.Item>
                      </div>
                    }
                    unit="VND"
                  >
                    <SheetText>{fmt(preview.vatAmount)}</SheetText>
                  </SheetRow>

                  <SheetRow
                    label="Tổng tiền thanh toán tạm tính"
                    unit="VND"
                    strong
                  >
                    <SheetText>{fmt(preview.totalAmount)}</SheetText>
                  </SheetRow>

                  <SheetRow
                    label={
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span>Giá trị thanh toán theo đơn hàng</span>
                        <Form.Item name="contractPaymentRate" noStyle>
                          <InputNumber
                            min={0}
                            max={200}
                            style={{ width: 84 }}
                            precision={3}
                            addonAfter="%"
                          />
                        </Form.Item>
                      </div>
                    }
                    unit="VND"
                    strong
                  >
                    <SheetText>{fmt(preview.contractPaymentAmount)}</SheetText>
                  </SheetRow>

                  <SheetRow
                    label={
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span>Phí bảo lãnh ngân hàng</span>
                        <Form.Item name="bankGuaranteeRate" noStyle>
                          <InputNumber
                            min={0}
                            style={{ width: 84 }}
                            precision={3}
                            addonAfter="%"
                          />
                        </Form.Item>
                      </div>
                    }
                    unit="VND"
                    strong
                  >
                    <SheetText>{fmt(preview.bankGuaranteeFee)}</SheetText>
                  </SheetRow>
                  </>
                  )}
                </tbody>
              </table>

              <div style={{ marginTop: 8, display: haiLinh ? "none" : undefined }}>
                <Form.Item
                  name="pricingNote"
                  label="Ghi chú bảng giá"
                  style={{ marginBottom: 0 }}
                >
                  <Input.TextArea rows={2} />
                </Form.Item>
              </div>
            </Card>

            <div className="term-side">
              <Button
                className="term-side-toggle"
                shape="circle"
                size="small"
                icon={sideOpen ? <RightOutlined /> : <LeftOutlined />}
                onClick={toggleSide}
                title={sideOpen ? "Thu gọn cột tóm tắt" : "Mở cột tóm tắt"}
              />
            <Space
              direction="vertical"
              size={8}
              // Ẩn bằng CSS (không gỡ) để giữ giá trị các ô ghi chú trong form.
              style={{ width: "100%", display: sideOpen ? undefined : "none" }}
            >
              <Card
                size="small"
                style={{ borderRadius: 8 }}
                styles={{ body: { padding: 10 } }}
              >
                <div style={{ fontWeight: 900, marginBottom: 8 }}>Tóm tắt</div>
                {haiLinh ? (
                  <>
                    <div className="term-summary-row">
                      <span>Số hồ sơ sẽ tạo</span>
                      <b>{hlOrderCount}</b>
                    </div>
                    <div className="term-summary-row">
                      <span>Tổng số lượng</span>
                      <b>{fmt(hlQty)} L</b>
                    </div>
                    <div className="term-summary-row total">
                      <span>Tổng thành tiền</span>
                      <b>{fmt(hlAmount)}</b>
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <Tag color="blue">TERM</Tag>
                      <Tag color="purple">Hải Linh · đặt hàng trực tiếp</Tag>
                    </div>
                  </>
                ) : (
                <>
                <div className="term-summary-row">
                  <span>Số lượng nhập</span>
                  <b>{fmt(preview.qty)} L</b>
                </div>
                <div className="term-summary-row">
                  <span>MOPS bình quân</span>
                  <b>{fmt(preview.mops, 3)}</b>
                </div>
                <div className="term-summary-row">
                  <span>FOB</span>
                  <b>{fmt(preview.fobUsdPerBbl, 3)}</b>
                </div>
                <div className="term-summary-row">
                  <span>Đơn giá</span>
                  <b>{fmt(preview.unitBeforeVat, 3)}</b>
                </div>
                <div className="term-summary-row total">
                  <span>Tạm thanh toán</span>
                  <b>{fmt(preview.totalAmount)}</b>
                </div>
                <div style={{ marginTop: 10 }}>
                  <Tag color="blue">TERM</Tag>
                  <Tag color="gold">Bảng giá tạm tính</Tag>
                </div>
                </>
                )}
              </Card>

              {supplierCustomerId ? (
                <Alert
                  type={
                    contractValidation?.valid
                      ? "success"
                      : contractInvalid
                      ? "error"
                      : "info"
                  }
                  showIcon
                  message={
                    contractValidation?.valid
                      ? `Hợp đồng áp dụng: ${contractValidation.contract.code}`
                      : contractInvalid
                      ? contractValidation.message
                      : "Đang kiểm tra hợp đồng mua hàng TERM"
                  }
                  description={
                    contractValidation?.valid
                      ? `Hiệu lực: ${dayjs(
                          contractValidation.contract.startDate,
                        ).format("DD/MM/YYYY")} - ${dayjs(
                          contractValidation.contract.endDate,
                        ).format("DD/MM/YYYY")}`
                      : undefined
                  }
                />
              ) : null}

              <Card
                size="small"
                style={{ borderRadius: 8 }}
                styles={{ body: { padding: 10 } }}
              >
                <Form.Item name="paymentNote" label="Điều khoản thanh toán">
                  <Input.TextArea rows={2} />
                </Form.Item>
                <Form.Item
                  name="note"
                  label="Ghi chú nội bộ"
                  style={{ marginBottom: 0 }}
                >
                  <Input.TextArea rows={2} />
                </Form.Item>
              </Card>
            </Space>
            </div>
          </div>
        </Form>
      </div>

      <style>
        {`
          .term-sheet-title {
            text-align: center;
            font-weight: 900;
            font-size: 18px;
            padding: 4px 0 10px;
            letter-spacing: 0;
          }
          .term-sheet {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            background: #fff;
          }
          .term-sheet th,
          .term-sheet td {
            border: 1px solid #1f2937;
            padding: 2px 6px;
            vertical-align: middle;
            height: 31px;
          }
          .term-sheet th {
            text-align: center;
            font-weight: 900;
            background: #f8fafc;
          }
          .term-sheet-label {
            font-weight: 700;
          }
          .term-sheet-label.strong,
          .term-sheet-value.strong {
            font-weight: 900;
          }
          .term-sheet-unit {
            text-align: center;
            color: #334155;
          }
          .term-sheet-value {
            text-align: right;
          }
          .term-sheet-extra-cost {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 120px;
            gap: 6px;
            align-items: center;
          }
          @media (max-width: 767px) {
            .term-sheet-extra-cost {
              grid-template-columns: minmax(0, 1fr);
            }
          }
          .term-sheet-note {
            color: #475569;
          }
          .term-sheet .ant-form-item {
            margin-bottom: 0;
          }
          .term-sheet .ant-picker,
          .term-sheet .ant-select-selector,
          .term-sheet .ant-input,
          .term-sheet .ant-input-number,
          .term-sheet .ant-input-number-input {
            border-radius: 0;
          }
          .term-sheet.hl-lines { border-style: hidden; }
          .term-sheet.hl-lines th { font-weight: 700; font-size: 12px; }
          .term-side {
            position: sticky;
            top: 8px;
            min-width: 0;
          }
          .term-side-toggle {
            position: absolute;
            left: -13px;
            top: 10px;
            z-index: 3;
            width: 22px !important;
            min-width: 22px !important;
            height: 22px !important;
            font-size: 10px;
            box-shadow: 0 1px 4px rgba(15, 23, 42, 0.18);
          }
          .term-summary-row {
            display: flex;
            justify-content: space-between;
            gap: 8px;
            padding: 6px 0;
            border-bottom: 1px solid #eef2f7;
          }
          .term-summary-row span {
            color: #64748b;
          }
          .term-summary-row.total {
            border-bottom: none;
            font-size: 15px;
          }
        `}
      </style>
    </div>
  );
}
