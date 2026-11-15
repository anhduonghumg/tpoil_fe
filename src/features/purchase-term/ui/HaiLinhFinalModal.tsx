import React from "react";
import { Alert, Button, Checkbox, DatePicker, Form, Input, InputNumber, Modal, Select, Space, Tag } from "antd";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import dayjs, { Dayjs } from "dayjs";
import { TermPurchaseOrdersApi } from "../api";
import { HaiLinhApi, useSaveHaiLinhFinal, type HaiLinhFinalPayload, type HaiLinhFinalPreview } from "../haiLinh";
import type { TermPurchaseOrderDetail } from "../types";
import { notify } from "../../../shared/lib/notification";
import "./term-price-sheet.css";

/**
 * Bảng chính thức (mục 12) của hồ sơ Hải Linh — cùng khung với bảng giá chuẩn (Nội dung · Đơn vị tính · Giá trị · Ghi chú),
 * chỉ khác công thức: tiền cả tàu chia lít lên bồn của NCC, cộng thuê kho, lợi nhuận biên, cước, thuế, quỹ; nhân lít 15 thực nhận.
 * Ô nhập ở cột Giá trị, thông số phụ lục nhập ở cột Ghi chú; số tính lại ngay khi gõ.
 */

type FormValues = {
  cargoBillDate?: Dayjs | null;
  cargoVesselName?: string | null;
  product?: "DO" | "E10";
  priceOption?: "OFFICIAL" | "DISCOUNT";
  mops?: number | null;
  premium?: number | null;
  specialTaxPct?: number | null;
  billBbl?: number | null;
  fx?: number | null;
  fxDate?: Dayjs | null;
  tankActual?: number | null;
  tankV15?: number | null;
  priceBasis?: "ACTUAL" | "V15";
  qtyActual?: number | null;
  lossPct?: number | null;
  ethanolPct?: number | null;
  ethanolPrice?: number | null;
  stab?: number | null;
  envTax?: number | null;
  storageFee?: number | null;
  margin?: number | null;
  freight?: number | null;
  freightLossPct?: number | null;
  freightOnBaseOnly?: boolean;
  bnQty?: number | null;
  bnFreight?: number | null;
  blendFee?: number | null;
  receivedV15?: number | null;
  vatPct?: number | null;
};

const pct = (v?: number | null) => (v === null || v === undefined ? undefined : Math.round(v * 1e8) / 1e6);
const frac = (v?: number | null) => (v === null || v === undefined ? undefined : Number(v) / 100);
const orNull = (v?: number | null) => (v === undefined ? null : v);

function nf(value?: number | null, digits = 0) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "";
  return Number(value).toLocaleString("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
function valueText(unit: string, v: number | null | undefined) {
  if (v === null || v === undefined) return "—";
  if (unit.startsWith("USD") || unit === "Thùng") return nf(v, 3);
  if (unit.startsWith("đ/")) return nf(v, 2);
  return nf(Math.round(v));
}

function toForm(p: HaiLinhFinalPreview): FormValues {
  const x = p.params;
  return {
    cargoBillDate: p.cargo.billDate ? dayjs(p.cargo.billDate) : null,
    cargoVesselName: p.cargo.vesselName,
    product: x.product,
    priceOption: p.priceOption,
    mops: p.cargo.mopsUsdPerBbl,
    premium: x.premiumUsdPerBbl,
    specialTaxPct: pct(x.specialTaxRate),
    billBbl: p.cargo.billBbl,
    fx: p.cargo.fxRate,
    fxDate: p.cargo.fxDate ? dayjs(p.cargo.fxDate) : null,
    tankActual: p.cargo.tankActualLiter,
    tankV15: p.cargo.tankV15Liter,
    priceBasis: x.priceBasis,
    qtyActual: p.lot.qtyActual,
    lossPct: pct(x.lossRate),
    ethanolPct: pct(x.ethanolRatio),
    ethanolPrice: p.lot.ethanolVndPerV15,
    stab: p.lot.stabilizationVndPerLiter,
    envTax: x.envTaxVndPerLiter,
    storageFee: x.storageFeeVndPerLiter,
    margin: x.marginVndPerLiter,
    freight: x.freightVndPerV15,
    freightLossPct: pct(x.freightLossRate),
    freightOnBaseOnly: x.freightOnBaseOnly,
    bnQty: p.lot.bnQtyActual,
    bnFreight: x.bnFreightVndPerLiter,
    blendFee: x.blendFeeVndPerLiter,
    receivedV15: p.lot.receivedV15,
    vatPct: pct(x.vatRate),
  };
}

function toPayload(v: FormValues): HaiLinhFinalPayload {
  const params = Object.fromEntries(
    Object.entries({
      product: v.product,
      premiumUsdPerBbl: v.premium,
      specialTaxRate: frac(v.specialTaxPct),
      priceBasis: v.priceBasis,
      lossRate: frac(v.lossPct),
      ethanolRatio: frac(v.ethanolPct),
      freightVndPerV15: v.freight,
      freightLossRate: frac(v.freightLossPct),
      freightOnBaseOnly: v.freightOnBaseOnly,
      storageFeeVndPerLiter: v.storageFee,
      marginVndPerLiter: v.margin,
      blendFeeVndPerLiter: v.blendFee,
      bnFreightVndPerLiter: v.bnFreight,
      envTaxVndPerLiter: v.envTax,
      vatRate: frac(v.vatPct),
    }).filter(([, x]) => x !== undefined && x !== null),
  );
  return {
    params,
    cargoVesselName: v.cargoVesselName?.trim() || null,
    cargoBillDate: v.cargoBillDate ? v.cargoBillDate.format("YYYY-MM-DD") : null,
    cargoMopsUsdPerBbl: orNull(v.mops),
    cargoFxRate: orNull(v.fx),
    cargoFxDate: v.fxDate ? v.fxDate.format("YYYY-MM-DD") : null,
    cargoBillBbl: orNull(v.billBbl),
    cargoTankActualLiter: orNull(v.tankActual),
    cargoTankV15Liter: orNull(v.tankV15),
    qtyActual: orNull(v.qtyActual),
    receivedV15: orNull(v.receivedV15),
    bnQtyActual: orNull(v.bnQty),
    stabilizationVndPerLiter: orNull(v.stab),
    ethanolVndPerV15: orNull(v.ethanolPrice),
    priceOption: v.priceOption,
  };
}

function SheetRow({ label, unit, note, children, strong }: { label: React.ReactNode; unit?: React.ReactNode; note?: React.ReactNode; children: React.ReactNode; strong?: boolean }) {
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

const num = (name: keyof FormValues, props: Record<string, unknown> = {}) => (
  <Form.Item name={name} noStyle>
    <InputNumber style={{ width: "100%" }} controls={false} decimalSeparator="," {...props} />
  </Form.Item>
);
/** Ô thông số nhỏ ở cột Ghi chú (như ô "Trích/chi quỹ" của bảng giá chuẩn). */
const rate = (name: keyof FormValues, suffix: string, width = 120) => (
  <Form.Item name={name} noStyle>
    <InputNumber size="small" style={{ width }} controls={false} decimalSeparator="," addonAfter={suffix} />
  </Form.Item>
);

export function HaiLinhFinalModal({ open, data, hasSaved, onCancel }: { open: boolean; data: TermPurchaseOrderDetail; hasSaved: boolean; onCancel: () => void }) {
  const [form] = Form.useForm<FormValues>();
  const values = Form.useWatch([], form) as FormValues | undefined;
  const [payload, setPayload] = React.useState<HaiLinhFinalPayload | null>(null);
  const [fetching, setFetching] = React.useState<null | "platts" | "fx">(null);
  const save = useSaveHaiLinhFinal(data.id);

  // Số đã lưu / mặc định để điền sẵn.
  const initial = useQuery({
    queryKey: ["purchase-terms", "hai-linh-final", data.id, "initial"],
    queryFn: () => HaiLinhApi.previewFinal(data.id, {}),
    enabled: open,
    staleTime: 0,
    gcTime: 0,
  });
  React.useEffect(() => {
    if (open && initial.data) form.setFieldsValue(toForm(initial.data));
  }, [open, initial.data, form]);

  // Như bảng chính thức chuẩn: mở lần đầu, chưa có MOPS thì tự lấy Platts 5 + 1 + 5 quanh ngày bill của phiếu giao nhận.
  const autoPlatts = React.useRef(false);
  React.useEffect(() => {
    if (!open) {
      autoPlatts.current = false;
      return;
    }
    if (autoPlatts.current || !initial.data) return;
    autoPlatts.current = true;
    if (initial.data.cargo.mopsUsdPerBbl == null && initial.data.cargo.billDate) void fetchPlatts(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial.data]);

  // Tính lại theo số đang nhập (chờ ngừng gõ một chút).
  React.useEffect(() => {
    if (!values || !initial.data) return;
    const t = setTimeout(() => setPayload(toPayload(values)), 350);
    return () => clearTimeout(t);
  }, [values, initial.data]);
  const preview = useQuery({
    queryKey: ["purchase-terms", "hai-linh-final", data.id, "preview", payload],
    queryFn: () => HaiLinhApi.previewFinal(data.id, payload!),
    enabled: open && !!payload,
    placeholderData: keepPreviousData,
  });
  const view = preview.data ?? initial.data;

  // Đổi loại hàng: xóa các ô thông số để máy chủ trả mặc định của loại đó, rồi điền lại các ô trống.
  const onValuesChange = (changed: Partial<FormValues>) => {
    if (!("product" in changed) || !initial.data) return;
    form.setFieldsValue(Object.fromEntries(PARAM_FIELDS.map((k) => [k, undefined])) as Partial<FormValues>);
  };
  React.useEffect(() => {
    if (!preview.data) return;
    const fresh = toForm(preview.data);
    const blanks = PARAM_FIELDS.filter((k) => form.getFieldValue(k) === undefined);
    if (blanks.length) form.setFieldsValue(Object.fromEntries(blanks.map((k) => [k, fresh[k]])) as Partial<FormValues>);
  }, [preview.data, form]);

  const productId = data.lines?.[0]?.productId;
  const fetchPlatts = async (silent = false) => {
    const base = form.getFieldValue("cargoBillDate") as Dayjs | null;
    if (!productId || !base) return silent ? undefined : notify.warning("Chọn ngày bill trước khi lấy giá Platts.");
    setFetching("platts");
    try {
      const res: any = await TermPurchaseOrdersApi.getPlattsAverage({ productId, baseDate: base.format("YYYY-MM-DD"), limit: 11, after: 5 });
      const items: Array<{ priceUsdPerBbl: number }> = res?.items ?? res?.data?.items ?? [];
      if (!items.length) return silent ? undefined : notify.warning("Không có giá Platts quanh ngày bill.");
      const avg = items.reduce((t, x) => t + Number(x.priceUsdPerBbl), 0) / items.length;
      form.setFieldValue("mops", Math.round(avg * 1000) / 1000);
      if (!silent) notify.success(`Đã lấy ${items.length} ngày Platts (5 + 1 + 5).`);
    } finally {
      setFetching(null);
    }
  };
  const fetchFx = async () => {
    const d = (form.getFieldValue("fxDate") as Dayjs | null) ?? (form.getFieldValue("cargoBillDate") as Dayjs | null);
    if (!d) return notify.warning("Chọn ngày tỷ giá.");
    setFetching("fx");
    try {
      const res: any = await TermPurchaseOrdersApi.getVcbFxRate({ date: d.format("YYYY-MM-DD"), currencyCode: "USD" });
      const rate = Number(res?.sellRate ?? res?.sell ?? res?.rate ?? res?.data?.sellRate ?? res?.data?.sell ?? res?.data?.rate ?? 0);
      if (!rate) return notify.warning("Không có tỷ giá VCB cho ngày đã chọn.");
      form.setFieldsValue({ fx: rate, fxDate: d });
    } finally {
      setFetching(null);
    }
  };

  const isE10 = (values?.product ?? view?.params.product) === "E10";
  const keepDiscount = values?.priceOption === "DISCOUNT";
  const missing = view?.missing ?? [];
  const canSave = !!view && (keepDiscount ? view.provisionalBeforeVat != null : !missing.length);
  const rowOf = (code: string) => view?.rows.find((r) => r.code === code);

  /** Ô nhập / thông số đặt vào từng dòng của bảng tính (theo mã dòng). */
  const INPUT: Record<string, React.ReactNode> = {
    mops: num("mops", { min: 0 }),
    premium: num("premium"),
    billBbl: num("billBbl", { min: 0 }),
    fx: num("fx", { min: 0 }),
    tankActual: num("tankActual", { min: 0 }),
    tankV15: num("tankV15", { min: 0 }),
    ethanolPrice: num("ethanolPrice", { min: 0 }),
    receivedV15: num("receivedV15", { min: 0 }),
  };
  const NOTE: Record<string, React.ReactNode> = {
    mops: "TB 11 ngày Platts (5 + 1 + 5)",
    specialTax: rate("specialTaxPct", "%", 100),
    fx: (
      <Space.Compact>
        <Form.Item name="fxDate" noStyle>
          <DatePicker size="small" format="DD/MM/YYYY" style={{ width: 118 }} placeholder="Ngày" />
        </Form.Item>
        <Button size="small" loading={fetching === "fx"} onClick={() => void fetchFx()}>
          VCB
        </Button>
      </Space.Compact>
    ),
    unitPerActual: (
      <Form.Item name="priceBasis" noStyle>
        <Select size="small" style={{ width: 150 }} options={[{ value: "ACTUAL", label: "Chia lít TT lên bồn" }, { value: "V15", label: "Chia lít 15 lên bồn" }]} />
      </Form.Item>
    ),
    purchaseActual: rate("lossPct", "% HH", 110),
    baseV15: rate("ethanolPct", "% cồn", 110),
    stabilization: rate("stab", "đ/l"),
    envTax: rate("envTax", "đ/l"),
    storageFee: rate("storageFee", "đ/l"),
    margin: rate("margin", "đ/l"),
    freight: (
      <Space size={4} wrap>
        {rate("freight", "đ/L15", 110)}
        {rate("freightLossPct", "% HH", 100)}
        {isE10 ? (
          <Form.Item name="freightOnBaseOnly" valuePropName="checked" noStyle>
            <Checkbox>chỉ xăng nền</Checkbox>
          </Form.Item>
        ) : null}
      </Space>
    ),
    bnFreight: rate("bnFreight", "đ/l (đã VAT)", 150),
    blendFee: rate("blendFee", "đ/l"),
    vat: rate("vatPct", "%", 90),
  };
  NOTE.unitPerV15 = NOTE.unitPerActual;
  // Ô đang lấy từ phiếu giao nhận (phần của mình, cùng tỷ lệ với cả tàu nên ra cùng đơn giá); ghi đè số cả tàu nếu muốn.
  const fromReceipt = new Set(view?.fromReceipt ?? []);
  for (const code of ["billBbl", "tankActual", "tankV15"]) {
    if (fromReceipt.has(code)) NOTE[code] = "Theo phiếu giao nhận (phần của TP)";
  }

  const moneyNote = (code: string) => {
    const r = rowOf(code);
    if (!r || r.provisional == null) return null;
    const d = r.value == null ? null : r.value - r.provisional;
    return (
      <span>
        Tạm tính {valueText(r.unit, r.provisional)}
        {d == null ? "" : <span className={d > 0 ? "term-up" : "term-down"}> · đ/c {d > 0 ? "+" : ""}{valueText(r.unit, d)}</span>}
      </span>
    );
  };

  return (
    <Modal
      open={open}
      title="Bảng chính thức"
      width="min(1180px, calc(100vw - 32px))"
      onCancel={onCancel}
      okText={hasSaved ? "Lưu thay đổi" : "Tạo bảng giá"}
      cancelText="Hủy"
      okButtonProps={{ disabled: !canSave }}
      confirmLoading={save.isPending}
      onOk={() => {
        if (!values) return;
        save.mutate(toPayload(values), { onSuccess: onCancel });
      }}
      destroyOnHidden
      centered
      styles={{ body: { paddingTop: 8, maxHeight: "calc(100vh - 220px)", overflowY: "auto", overflowX: "hidden" } }}
    >
      <Form<FormValues> form={form} layout="vertical" size="small" onValuesChange={onValuesChange}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8, alignItems: "center" }}>
          <Tag color="blue">{data.orderNo}</Tag>
          <Tag>{data.supplierName || "--"}</Tag>
          <Tag color="green">Bảng chính thức</Tag>
          <Tag color="purple">Công thức Hải Linh</Tag>
        </div>
        {missing.length && !keepDiscount ? <Alert type="warning" showIcon style={{ marginBottom: 8 }} message={`Còn thiếu: ${missing.join(", ")}`} /> : null}

        <table className="term-price-sheet">
          <colgroup>
            <col style={{ width: "40%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "22%" }} />
            <col style={{ width: "27%" }} />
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
              label="Ngày bill (mốc Platts)"
              note={
                <Button size="small" loading={fetching === "platts"} onClick={() => void fetchPlatts()}>
                  Lấy 5 + 1 + 5
                </Button>
              }
            >
              <Form.Item name="cargoBillDate" noStyle>
                <DatePicker style={{ width: "100%" }} format="DD/MM/YYYY" placeholder="Theo phiếu giao nhận" />
              </Form.Item>
            </SheetRow>
            <SheetRow label="Tàu vận chuyển">
              <Form.Item name="cargoVesselName" noStyle>
                <Input placeholder="VD Hải Linh 02" />
              </Form.Item>
            </SheetRow>
            <SheetRow
              label="Sản phẩm"
              note={
                <Form.Item name="product" noStyle>
                  <Select size="small" style={{ width: 180 }} options={[{ value: "DO", label: "Công thức dầu DO" }, { value: "E10", label: "Công thức xăng E10" }]} />
                </Form.Item>
              }
            >
              <SheetText>{data.lines?.[0]?.productName || data.productSummary || "--"}</SheetText>
            </SheetRow>
            <SheetRow label="Phương án giá" note="Phụ lục cho chọn sau khi có giá chính thức">
              <Form.Item name="priceOption" noStyle>
                <Select style={{ width: "100%" }} options={[{ value: "OFFICIAL", label: "Theo giá chính thức" }, { value: "DISCOUNT", label: "Giữ giá chiết khấu tạm tính" }]} />
              </Form.Item>
            </SheetRow>

            {(view?.rows ?? []).map((r) => (
              <React.Fragment key={r.code}>
                {r.code === "purchaseActual" ? (
                  <SheetRow label="Số lít thực tế mua (theo hóa đơn L1)" unit="Lít TT" note="Theo SL được rút tạm tính">
                    {num("qtyActual", { min: 0 })}
                  </SheetRow>
                ) : null}
                {r.code === "bnFreight" ? (
                  <SheetRow label="Số lít giao về Bắc Ninh" unit="Lít TT" note="Theo kho của phiếu giao nhận">
                    {num("bnQty", { min: 0 })}
                  </SheetRow>
                ) : null}
                <SheetRow
                  label={r.code === "vat" ? "Thuế GTGT" : r.label}
                  unit={r.unit}
                  strong={!!r.strong}
                  note={NOTE[r.code] ?? moneyNote(r.code) ?? (r.code === "receivedV15" ? "Theo lên bồn L15 của phiếu giao nhận" : null)}
                >
                  {INPUT[r.code] ?? <SheetText>{valueText(r.unit, r.value)}</SheetText>}
                </SheetRow>
              </React.Fragment>
            ))}
          </tbody>
        </table>
        {keepDiscount ? (
          <Alert
            style={{ marginTop: 8 }}
            type="info"
            showIcon
            message={`Giữ giá chiết khấu: bảng chính thức = giá đặt hàng (${nf(view?.provisionalBeforeVat)} đ trước VAT), không điều chỉnh hóa đơn.`}
          />
        ) : null}
      </Form>
    </Modal>
  );
}

/** Các ô thông số phụ lục (đổi loại hàng thì lấy lại mặc định). */
const PARAM_FIELDS: Array<keyof FormValues> = [
  "specialTaxPct", "priceBasis", "lossPct", "ethanolPct", "freight", "freightLossPct", "freightOnBaseOnly",
  "storageFee", "margin", "blendFee", "bnFreight", "envTax", "vatPct",
];
