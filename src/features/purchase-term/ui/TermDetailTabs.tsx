import React, { useMemo, useState } from "react";
import { PaymentPlanTag, type PaymentPlanSummary } from "../../banking/ui/PaymentPlanTag";
import { Button, Empty, Tag } from "antd";
import { EditOutlined, PrinterOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { PurchasesApi } from "../../purchases/api";
import { useWarehouseLossRates } from "../../supplierLocations/hooks";
import {
  bossSheetQuantitiesFromReceipts,
  buildBossSheetRows,
  calculateBossSheet,
  fuelProductGroup,
  type BossSheetInputs,
  type BossSheetQuantities,
} from "../lib/bossSheet";
import type { TermPricingStage, TermPurchaseOrderDetail } from "../types";
import type { TermFacts } from "./TermDetailLayout";
import { autoInspectionInsurance, receiptBillDateOf } from "./TermBossSheetModal";
import { TermPurchaseOrdersApi } from "../api";
import { useHaiLinhSheet } from "../haiLinh";
import { REQUEST_STATUS, SettlementPanel } from "./TermSettlementPanel";

const fmt = (v?: number | null, digits = 0) =>
  v === null || v === undefined || Number.isNaN(Number(v))
    ? "—"
    : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: digits }).format(Number(v));
const date = (v?: string | null) => (v ? dayjs(v).format("DD/MM/YYYY") : "—");
const money = (v?: number | null) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  if (Math.abs(n) >= 1e9) return `${fmt(n / 1e9, 2)} tỷ`;
  if (Math.abs(n) >= 1e6) return `${fmt(n / 1e6, 1)} tr`;
  return fmt(n);
};

/** Ô số liệu lớn dùng chung cho đầu mỗi tab. */
export function StatTiles({ items }: { items: Array<{ label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "up" | "down" }> }) {
  return (
    <div className="term-tiles">
      {items.map((item) => (
        <div key={item.label} className="term-tile">
          <span className="term-tile-label">{item.label}</span>
          <b className={item.tone ? `term-${item.tone}` : undefined}>{item.value}</b>
          {item.sub ? <span className="term-tile-sub">{item.sub}</span> : null}
        </div>
      ))}
    </div>
  );
}

function Facts({ rows }: { rows: Array<[string, React.ReactNode]> }) {
  return (
    <dl className="term-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

const CHARTER_STATUS: Record<string, { text: string; color: string }> = {
  DRAFT: { color: "default", text: "Nháp" },
  WAITING_CONFIRMATION: { color: "gold", text: "Chờ xác nhận" },
  CONFIRMED: { color: "blue", text: "Đã xác nhận" },
  APPENDIX_CREATED: { color: "cyan", text: "Đã có phụ lục" },
  IN_PROGRESS: { color: "processing", text: "Đang chạy" },
  COMPLETED: { color: "green", text: "Hoàn tất" },
  CANCELLED: { color: "default", text: "Đã hủy" },
};

/* ===================== Tàu & giao nhận: phần đầu ===================== */

export function ShipOverview({
  data,
  facts,
  onOpenCharter,
}: {
  data: TermPurchaseOrderDetail;
  facts: TermFacts;
  onOpenCharter: (id: string) => void;
}) {
  const voyage = data.charter?.voyages?.[0];
  const shipment = data.shipments?.[0];
  const lossRate = facts.billQty ? (facts.lossQty / facts.billQty) * 100 : 0;
  const allowedLoss = voyage?.lossRatePercent;
  const status = voyage ? CHARTER_STATUS[voyage.status] ?? { text: voyage.status, color: "default" } : null;
  const hasShip = Boolean(voyage || shipment || data.charterVessel);
  const firstBill = facts.confirmed.find((r) => r.billDate)?.billDate ?? null;
  const firstTank = facts.confirmed.find((r) => r.tankDate)?.tankDate ?? null;
  return (
    <>
      <StatTiles
        items={[
          { label: "Đặt", value: `${fmt(facts.orderedQty)} L` },
          { label: "Bill nhà máy", value: `${fmt(facts.billQty)} L`, sub: firstBill ? `ngày bill ${date(firstBill)}` : "chưa có bill" },
          { label: "Nhập bồn", value: `${fmt(facts.tankQty)} L`, sub: `đã vào tồn ${fmt(facts.stockedQty)} L` },
          {
            label: "Hao hụt bill → bồn",
            value: `${fmt(facts.lossQty)} L · ${fmt(lossRate, 2)}%`,
            sub: allowedLoss != null ? `định mức thuê tàu ${fmt(allowedLoss, 3)}%` : "chưa có định mức",
            tone: allowedLoss != null && lossRate > Number(allowedLoss) ? "up" : undefined,
          },
        ]}
      />
      {hasShip ? (
        <div className="term-grid-2">
          <div className="term-card">
            <div className="term-card-head">
              <span>Tàu</span>
              {voyage ? (
                <Button size="small" type="link" onClick={() => onOpenCharter(voyage.id)}>
                  Mở lệnh thuê tàu
                </Button>
              ) : null}
            </div>
            <Facts
              rows={[
                ["Tàu", voyage?.vesselName || shipment?.vesselName || <span className="term-muted">Chưa chọn tàu</span>],
                ["Chủ tàu", voyage?.ownerName],
                ["Lệnh thuê tàu", voyage ? <>{voyage.charterOrderNo} {status ? <Tag color={status.color}>{status.text}</Tag> : null}</> : <span className="term-muted">Chưa có</span>],
                ["Cước", voyage?.freightRateVndPerLiter ? `${fmt(voyage.freightRateVndPerLiter, 2)} đ/L (${voyage.qtyBasis || "V15"})` : null],
                ["Định mức hao hụt", allowedLoss != null ? `${fmt(allowedLoss, 3)}%` : null],
              ]}
            />
          </div>
          <div className="term-card">
            <div className="term-card-head">
              <span>Hành trình & giám định</span>
            </div>
            <Facts
              rows={[
                ["Laycan", voyage?.laycanFrom || voyage?.laycanTo ? `${date(voyage?.laycanFrom)} – ${date(voyage?.laycanTo)}` : null],
                ["Cảng xếp → dỡ", shipment?.loadingPort || shipment?.dischargePort ? `${shipment?.loadingPort || "—"} → ${shipment?.dischargePort || "—"}` : null],
                ["ETD · ETA", shipment?.etd || shipment?.eta ? `${date(shipment?.etd)} · ${date(shipment?.eta)}` : null],
                ["Ngày bill · nhập bồn", `${date(firstBill)} · ${date(firstTank)}`],
                [
                  "Bảo hiểm",
                  data.charter?.insuranceCount ? <><Tag color="green">Có</Tag>{fmt(data.charter.insuranceVnd)} đ</> : <Tag>Chưa đăng ký</Tag>,
                ],
                [
                  "Giám định",
                  data.charter?.inspectionCount ? <><Tag color="green">Có</Tag>{fmt(data.charter.inspectionVnd)} đ</> : <Tag color="red">Chưa đăng ký</Tag>,
                ],
              ]}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}

/* ===================== Thanh toán & quyết toán ===================== */

const ITEM_STATUS: Record<string, { text: string; color: string }> = {
  PENDING: { text: "Chờ gửi ngân hàng", color: "cyan" },
  SENT: { text: "Đã gửi, chưa chi", color: "blue" },
  PARTIALLY_PAID: { text: "Đã chi một phần", color: "gold" },
  PAID: { text: "Đã chi", color: "green" },
  FAILED: { text: "Lỗi", color: "red" },
  CANCELLED: { text: "Đã hủy", color: "default" },
};

export function PaymentOverview({
  data,
  facts,
  onCreateRequest,
  returnedNode,
}: {
  data: TermPurchaseOrderDetail;
  facts: TermFacts;
  onCreateRequest: () => void;
  returnedNode?: React.ReactNode;
}) {
  type Row = { key: string; date?: string | null; text: React.ReactNode; status: React.ReactNode; out: number; in: number };
  const rows: Row[] = [];
  for (const request of facts.requests) {
    const items = (request.batchItems || []).filter((item) => item.status !== "CANCELLED");
    const reqStatus = REQUEST_STATUS[request.status] ?? { text: request.status, color: "default" };
    if (!items.length) {
      rows.push({
        key: request.id,
        date: request.requestDate,
        text: (
          <>
            Đề nghị {request.requestNo}
            {request.id === facts.settlement?.paymentRequestId ? <Tag color="orange" style={{ marginLeft: 6 }}>Trả thêm theo quyết toán</Tag> : null}
          </>
        ),
        status: (
          <>
            <Tag color={reqStatus.color}>{reqStatus.text}</Tag>
            <PaymentPlanTag plan={request.plan} requestStatus={request.status} />
          </>
        ),
        out: 0,
        in: 0,
      });
      continue;
    }
    for (const item of items) {
      const st = ITEM_STATUS[item.status] ?? { text: item.status, color: "default" };
      rows.push({
        key: item.id,
        date: item.updatedAt,
        text: (
          <>
            Chi theo đề nghị {request.requestNo}
            {request.id === facts.settlement?.paymentRequestId ? <Tag color="orange" style={{ marginLeft: 6 }}>Trả thêm theo quyết toán</Tag> : null}
            {item.batchNo ? <span className="term-muted"> · bảng kê {item.batchNo}</span> : null}
          </>
        ),
        status: (
          <>
            <Tag color={st.color}>{st.text}</Tag>
            {item.bankTransactionId ? <Tag color="green">Đã khớp sao kê</Tag> : null}
          </>
        ),
        out: Number(item.paidAmountVnd ?? (item.status === "PAID" ? item.amountVnd : 0) ?? 0),
        in: 0,
      });
    }
  }
  for (const adjustment of facts.adjustments) {
    if (adjustment.adjustmentType !== "REFUND" || adjustment.status !== "CONFIRMED") continue;
    const received = !!adjustment.receivedAt;
    rows.push({
      key: adjustment.id,
      date: adjustment.receivedAt ?? adjustment.confirmedAt ?? adjustment.createdAt,
      text: <>NCC hoàn tiền thừa <span className="term-muted">· {adjustment.documentNo}</span></>,
      status: <Tag color={received ? "green" : "gold"}>{received ? "Đã nhận" : "Chờ NCC chuyển"}</Tag>,
      out: 0,
      in: received ? Number(adjustment.receivedAmountVnd ?? 0) : 0,
    });
  }
  rows.sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? "")));
  let cumulative = 0;

  const final = facts.final;
  const remaining = facts.remaining;
  return (
    <>
      <StatTiles
        items={[
          { label: "Phải trả NCC", value: fmt(facts.payable), sub: facts.latestLabel },
          { label: "Đã đề nghị", value: fmt(facts.requested), sub: `${facts.requests.length} đề nghị` },
          { label: "Ngân hàng đã chi", value: fmt(facts.paid), sub: facts.refunded ? `NCC đã hoàn ${fmt(facts.refunded)}` : undefined },
          {
            label: remaining !== null && remaining < 0 ? "NCC phải hoàn" : "Còn phải trả",
            value: remaining === null ? "—" : fmt(Math.abs(remaining)),
            sub: final ? "theo bảng chính thức" : "tạm tính — chốt khi có giá chính thức",
            tone: remaining !== null && remaining < 0 ? "down" : remaining ? "up" : undefined,
          },
        ]}
      />

      <div className="term-section">
        <div className="term-section-head">
          <div>
            <span className="term-section-title">Dòng tiền với NCC</span>
            <span className="term-section-sub">Tiền thật đã chi / đã nhận, theo bảng kê ngân hàng</span>
          </div>
          <div className="term-section-extra">
            <Button size="small" type="primary" onClick={onCreateRequest}>
              + Đề nghị thanh toán
            </Button>
          </div>
        </div>
        {rows.length ? (
          <div className="term-table-wrap">
            <table className="term-table">
              <thead>
                <tr>
                  <th>Ngày</th>
                  <th>Nội dung</th>
                  <th>Trạng thái</th>
                  <th className="r">Chi ra</th>
                  <th className="r">Nhận về</th>
                  <th className="r">Lũy kế đã trả</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  cumulative += row.out - row.in;
                  return (
                    <tr key={row.key}>
                      <td className="num">{date(row.date)}</td>
                      <td>{row.text}</td>
                      <td>{row.status}</td>
                      <td className="r num">{row.out ? fmt(row.out) : "—"}</td>
                      <td className="r num term-down">{row.in ? fmt(row.in) : "—"}</td>
                      <td className="r num">{fmt(cumulative)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có đề nghị thanh toán" />
        )}
        {returnedNode}
      </div>

      <SettlementPanel data={data} facts={facts} />
    </>
  );
}

/* ===================== Bảng sếp ===================== */

const RETAIL_REGION = "VUNG_I";
const LITERS_PER_BARREL = 158.987;

function stageOf(data: TermPurchaseOrderDetail, type: string): TermPricingStage | undefined {
  return data.pricingRuns?.flatMap((run) => run.stages || []).find((item) => item.stageType === type);
}

/** Đầu vào bảng sếp đã lưu (inputSnapshot). */
function savedInputs(stage: TermPricingStage, data: TermPurchaseOrderDetail): BossSheetInputs {
  const s = (stage.inputSnapshot ?? {}) as Record<string, any>;
  const n = (v: unknown) => Number(v ?? 0) || 0;
  const o = (v: unknown) => (v === undefined || v === null ? null : Number(v));
  return {
    priceDays: ((s.priceDays ?? stage.priceDays ?? []) as Array<{ quoteDate: string; priceUsdPerBbl: number }>)
      .map((d) => ({ quoteDate: String(d.quoteDate).slice(0, 10), priceUsdPerBbl: Number(d.priceUsdPerBbl) }))
      .sort((a, b) => a.quoteDate.localeCompare(b.quoteDate)),
    premiumUsdPerBbl: n(s.premiumUsdPerBbl ?? stage.premiumUsdPerBbl),
    specialConsumptionTaxUsdPerBbl: n(s.specialConsumptionTaxUsdPerBbl ?? stage.specialConsumptionTaxUsdPerBbl),
    fxRate: n(s.fxRate ?? stage.fxRate),
    envFeeVnd: n(s.envFeeVnd),
    inspectionInsuranceVnd: autoInspectionInsurance(data, s.inspectionInsuranceVnd),
    fundVndPerLiter: n(s.fundVndPerLiter),
    marginFeeVndPerLiter: n(s.marginFeeVndPerLiter),
    vatRate: n(s.vatRate),
    transportFeeVndPerLiter: n(s.transportFeeVndPerLiter),
    storageFeeVndPerLiter: n(s.storageFeeVndPerLiter),
    withdrawLossRatePercent: n(s.withdrawLossRatePercent),
    retailPriceVndPerLiter: o(s.retailPriceVndPerLiter ?? stage.retailPriceVndPerLiter),
    retailPrice2VndPerLiter: o(s.retailPrice2VndPerLiter),
    retailPriceV15VndPerLiter: o(s.retailPriceV15VndPerLiter),
  };
}

export function BossTab({
  data,
  facts,
  onEdit,
  onPrint,
}: {
  data: TermPurchaseOrderDetail;
  facts: TermFacts;
  onEdit: () => void;
  onPrint: (title: string, rows: ReturnType<typeof buildBossSheetRows>) => void;
}) {
  const saved = facts.boss;
  const [showPlatts, setShowPlatts] = useState(false);
  const reference = facts.final ?? facts.bill ?? facts.estimate;
  // Hải Linh không có bảng tạm tính: xem trước bảng sếp theo thông số phụ lục Hải Linh.
  const haiLinh = data.pricingMethod === "HAI_LINH";
  const hlSheet = useHaiLinhSheet(data.id, haiLinh && !saved && !reference).data;
  const productId = data.lines?.[0]?.productId;
  const billDate = facts.confirmed.find((r) => r.billDate)?.billDate ?? data.orderDate;
  const lossRates = useWarehouseLossRates(!saved);
  const retail = useQuery({
    queryKey: ["termBossRetail", productId, billDate],
    queryFn: () => PurchasesApi.quotePrice({ productId: productId!, regionCode: RETAIL_REGION, onDate: dayjs(billDate).format("YYYY-MM-DD") }),
    enabled: !saved && Boolean(productId),
    staleTime: 5 * 60_000,
  });
  // Xem trước: Platts T±5 quanh ngày bill phiếu giao nhận (bảng tạm dùng 11 ngày tới T-1 nên không lấy lại của bảng tạm).
  const receiptBill = receiptBillDateOf(data);
  const plattsAround = useQuery({
    queryKey: ["termBossPlatts", productId, receiptBill],
    queryFn: () => TermPurchaseOrdersApi.getPlattsAverage({ productId: productId!, baseDate: receiptBill!, limit: 11, after: 5 }),
    enabled: !saved && Boolean(productId && receiptBill),
    staleTime: 5 * 60_000,
  });

  // Hải Linh chưa có tỷ giá chuyến tàu: lấy tạm tỷ giá VCB bán ra ngày bill.
  const hlFxDate = hlSheet?.cargo.fxDate ?? receiptBill ?? billDate;
  const hlFx = useQuery({
    queryKey: ["termBossVcb", hlFxDate],
    queryFn: () => TermPurchaseOrdersApi.getVcbFxRate({ date: dayjs(hlFxDate).format("YYYY-MM-DD"), currencyCode: "USD" }),
    enabled: haiLinh && !saved && !reference && !!hlSheet && !hlSheet.cargo.fxRate && !!hlFxDate,
    staleTime: 30 * 60_000,
  });

  // Số lượng: theo bill khi đã giao nhận, chưa có thì theo số đặt (tạm).
  const receiptQty = useMemo(() => bossSheetQuantitiesFromReceipts(data.receipts, data.pricingMethod === "HAI_LINH"), [data.receipts, data.pricingMethod]);
  const byOrder = receiptQty.barrels <= 0 || receiptQty.billQty <= 0;
  const qty: BossSheetQuantities = byOrder
    ? { barrels: facts.orderedQty / LITERS_PER_BARREL, billQty: facts.orderedQty, billQtyV15: null, tankQty: facts.orderedQty, tankQtyV15: null }
    : receiptQty;

  // Chưa lưu bảng sếp: xem trước tự động từ bảng giá mới nhất, phí BVMT, chi phí tàu, giá bán lẻ, hao hụt kho.
  const preview = useMemo<BossSheetInputs | null>(() => {
    if (saved) return null;
    if (!reference && haiLinh && hlSheet) {
      const p = hlSheet.params;
      const around = ((plattsAround.data as { items?: Array<{ quoteDate: string; priceUsdPerBbl: number }> } | undefined)?.items ?? []);
      const days = around.map((d) => ({ quoteDate: String(d.quoteDate).slice(0, 10), priceUsdPerBbl: Number(d.priceUsdPerBbl) }));
      const mops = days.length ? days.reduce((t, d) => t + d.priceUsdPerBbl, 0) / days.length : Number(hlSheet.cargo.mopsUsdPerBbl ?? 0);
      const premium = Number(p.premiumUsdPerBbl ?? 0);
      const raw = hlFx.data as any;
      const vcb = Number(raw?.sellRate ?? raw?.sell ?? raw?.rate ?? raw?.data?.sellRate ?? raw?.data?.sell ?? raw?.data?.rate ?? 0) || 0;
      const retailPrice = (retail.data as { price?: number | null } | undefined)?.price ?? hlSheet.retailPriceVndPerLiter;
      return {
        priceDays: days,
        premiumUsdPerBbl: premium,
        // TTĐB của xăng E10 tính theo % trên (MOPS + premium).
        specialConsumptionTaxUsdPerBbl: Number(p.specialTaxRate ?? 0) * (mops + premium),
        fxRate: Number(hlSheet.cargo.fxRate ?? 0) || vcb,
        envFeeVnd: Number(p.envTaxVndPerLiter ?? 0) * qty.billQty,
        inspectionInsuranceVnd: autoInspectionInsurance(data),
        fundVndPerLiter: 0,
        marginFeeVndPerLiter: Number(p.marginVndPerLiter ?? 0),
        vatRate: Number(p.vatRate ?? 0) * 100,
        transportFeeVndPerLiter: Number(p.freightVndPerV15 ?? 0),
        storageFeeVndPerLiter: Number(p.storageFeeVndPerLiter ?? 0),
        withdrawLossRatePercent: Number(p.lossRate ?? 0) * 100,
        retailPriceVndPerLiter: retailPrice == null ? null : Number(retailPrice),
        retailPrice2VndPerLiter: null,
        retailPriceV15VndPerLiter: null,
      };
    }
    if (!reference) return null;
    const group = fuelProductGroup(data.lines?.[0]?.productName);
    const warehouseId = facts.confirmed[0]?.supplierLocationId ?? data.lines?.[0]?.supplierLocationId;
    const rate = lossRates.data?.find((row) => row.warehouseId === warehouseId);
    const lossRate = group === "GASOLINE" ? rate?.gasolineLossRatePercent : group === "DIESEL" ? rate?.dieselLossRatePercent : null;
    const retailPrice = (retail.data as { price?: number | null } | undefined)?.price;
    const around = ((plattsAround.data as { items?: Array<{ quoteDate: string; priceUsdPerBbl: number }> } | undefined)?.items ?? []);
    const days = receiptBill && around.length ? around : (reference.priceDays ?? []);
    return {
      priceDays: days.map((d) => ({ quoteDate: String(d.quoteDate).slice(0, 10), priceUsdPerBbl: Number(d.priceUsdPerBbl) })),
      premiumUsdPerBbl: Number(reference.premiumUsdPerBbl ?? data.termPremiumUsdPerBbl ?? 0),
      specialConsumptionTaxUsdPerBbl: Number(reference.specialConsumptionTaxUsdPerBbl ?? 0),
      fxRate: Number(reference.fxRate ?? 0),
      envFeeVnd: Number(reference.envTaxVndPerLiter ?? 0) * qty.billQty,
      inspectionInsuranceVnd: autoInspectionInsurance(data),
      fundVndPerLiter: Number(reference.fundAdjustmentVndPerLiter ?? 0),
      marginFeeVndPerLiter: Number(reference.extraCostVndPerLiter ?? 0),
      vatRate: Number(reference.vatRate ?? data.lines?.[0]?.taxRate ?? 8),
      transportFeeVndPerLiter: Number(data.charter?.voyages?.[0]?.freightRateVndPerLiter ?? 0),
      storageFeeVndPerLiter: 0,
      withdrawLossRatePercent: Number(lossRate ?? 0),
      retailPriceVndPerLiter: retailPrice == null ? null : Number(retailPrice),
      retailPrice2VndPerLiter: null,
      retailPriceV15VndPerLiter: null,
    };
  }, [saved, reference, data, facts.confirmed, qty.billQty, lossRates.data, retail.data, plattsAround.data, receiptBill, haiLinh, hlSheet, hlFx.data]);

  const inputs = saved ? savedInputs(saved, data) : preview;
  if (!inputs) {
    return (
      <div className="term-section">
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={haiLinh ? "Đang tải thông số phụ lục Hải Linh…" : "Chưa có bảng giá nào để ước tính. Lập tạm tính lần 1 trước."}
        />
      </div>
    );
  }
  const result = calculateBossSheet(qty, inputs);
  const rows = buildBossSheetRows(qty, inputs, result);
  const margin = result.discountVndPerLiter;
  const profit = margin == null ? null : margin * result.sellQty;
  const anchor = saved?.inputSnapshot?.billDate ?? receiptBill;
  const source = [
    saved
      ? `Đã lưu${saved.updatedAt ? ` · ${dayjs(saved.updatedAt).format("DD/MM/YYYY HH:mm")}` : ""}`
      : !reference && haiLinh
        ? `Xem trước theo thông số phụ lục Hải Linh${hlSheet?.cargo.fxRate ? "" : " · tỷ giá VCB ngày bill"} — chưa lưu`
        : `Xem trước tự động theo ${reference === facts.final ? "bảng chính thức" : reference === facts.bill ? "tạm tính lần 2" : "tạm tính lần 1"} — chưa lưu`,
    anchor ? `Mốc Platts ${dayjs(anchor).format("DD/MM/YYYY")} (ngày bill) · T±5` : "Chưa có ngày bill: Platts tạm theo bảng giá",
  ].join(" · ");
  const title = `Bảng sếp ${data.orderNo}`;

  return (
    <>
      <StatTiles
        items={[
          { label: "Giá vốn bán", value: `${fmt(result.payPriceVndPerLiter, 0)} đ/L`, sub: `tổng lô ${money(result.lotTotalVnd)}` },
          { label: "Giá bán lẻ Vùng I", value: inputs.retailPriceVndPerLiter == null ? "—" : `${fmt(inputs.retailPriceVndPerLiter)} đ/L`, sub: retail.isFetching ? "đang lấy…" : undefined },
          {
            label: "Lãi / lít",
            value: margin == null ? "—" : `${fmt(margin, 0)} đ/L`,
            tone: margin == null ? undefined : margin >= 0 ? "down" : "up",
            sub: "giá bán lẻ − giá vốn bán",
          },
          {
            label: "Lãi dự kiến",
            value: profit == null ? "—" : money(profit),
            tone: profit == null ? undefined : profit >= 0 ? "down" : "up",
            sub: `${fmt(result.sellQty)} L bán được`,
          },
        ]}
      />
      <div className="term-section">
        <div className="term-section-head">
          <div>
            <span className="term-section-title">Bảng sếp</span>
            <span className="term-section-sub">{source}</span>
          </div>
          <div className="term-section-extra">
            <Button size="small" icon={<PrinterOutlined />} onClick={() => onPrint(title, rows)}>
              In
            </Button>
            <Button size="small" type="primary" icon={<EditOutlined />} onClick={onEdit}>
              {saved ? "Sửa bảng sếp" : "Lưu bảng sếp"}
            </Button>
          </div>
        </div>
        {byOrder ? <div className="term-note term-up">Chưa có bill nhà máy: đang tính theo số lượng đặt ({fmt(facts.orderedQty)} L).</div> : null}
        <div className="term-table-wrap">
          <table className="term-table term-boss">
            <thead>
              <tr>
                <th style={{ width: 40 }}>STT</th>
                <th>Chỉ tiêu</th>
                <th className="r">Giá trị</th>
                <th>Đơn vị</th>
                <th className="r">L15</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                // Giá Platts từng ngày gom vào dòng giá bình quân, bấm mới mở.
                const isDay = row.code.startsWith("PRICE_DAY_");
                if (isDay && !showPlatts) return null;
                const dayCount = rows.filter((r) => r.code.startsWith("PRICE_DAY_") && r.value != null).length;
                return (
                <tr key={row.code} className={[row.isBold ? "is-strong" : "", row.isHighlighted ? "is-hl" : "", isDay ? "is-sub" : ""].join(" ")}>
                  <td className="term-muted">{row.stt}</td>
                  <td>
                    {isDay && row.label ? dayjs(row.label).isValid() ? dayjs(row.label).format("DD/MM/YYYY") : row.label : row.label}
                    {row.code === "PLATTS_AVG" ? (
                      <Button type="link" size="small" className="term-th-link" style={{ marginLeft: 8 }} onClick={() => setShowPlatts((v) => !v)}>
                        {showPlatts ? "Ẩn giá từng ngày" : `Xem ${dayCount} ngày Platts`}
                      </Button>
                    ) : null}
                  </td>
                  <td className="r num">
                    {row.value == null ? "—" : fmt(row.value, Math.abs(row.value) < 1000 ? 3 : 0)}
                    {row.value2 != null ? <span className="term-muted"> · {fmt(row.value2, 0)}</span> : null}
                  </td>
                  <td className="term-muted">{row.unit}</td>
                  <td className="r num">{row.valueV15 == null ? "" : fmt(row.valueV15, 0)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
