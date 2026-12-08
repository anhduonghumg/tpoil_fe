import React from "react";
import { PaymentPlanTag, type PaymentPlanSummary } from "../../banking/ui/PaymentPlanTag";
import { Button, Descriptions, Dropdown, Empty, Tag, Tooltip, Typography } from "antd";
import type { MenuProps } from "antd";
import {
  ArrowLeftOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  EllipsisOutlined,
  ExclamationCircleFilled,
  MinusCircleOutlined,
  PaperClipOutlined,
  PrinterOutlined,
  RightOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import type { TermPricingStage, TermPurchaseOrderDetail } from "../types";
import { TERM_TRANSPORT_LABELS } from "../types";
import "./term-detail.css";
import { DossierItemDrawer, type DossierLinkedFile } from "./TermDossierDrawer";

const { Text } = Typography;

export type TermDetailTab = "overview" | "contract" | "pricing" | "ship" | "payment" | "boss" | "dossier";

const fmt = (v?: number | null, digits = 0) =>
  v === null || v === undefined || Number.isNaN(Number(v))
    ? "—"
    : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: digits }).format(Number(v));
const date = (v?: string | null) => (v ? dayjs(v).format("DD/MM/YYYY") : "—");
/** Số tiền lớn rút gọn theo tỷ / triệu cho phần số liệu đầu trang. */
const money = (v?: number | null) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  if (Math.abs(n) >= 1e9) return `${fmt(n / 1e9, 2)} tỷ`;
  if (Math.abs(n) >= 1e6) return `${fmt(n / 1e6, 1)} tr`;
  return fmt(n);
};

function stageOf(data: TermPurchaseOrderDetail, type: string): TermPricingStage | undefined {
  return data.pricingRuns?.flatMap((run) => run.stages || []).find((item) => item.stageType === type);
}

/* ===================== Số liệu dùng chung ===================== */

export type TermFacts = ReturnType<typeof termFacts>;

export function termFacts(data: TermPurchaseOrderDetail) {
  const estimate = stageOf(data, "ESTIMATE");
  const bill = stageOf(data, "BILL_NORMALIZE");
  const final = stageOf(data, "FINAL");
  const boss = stageOf(data, "BOSS_SHEET");
  const latest = final ?? bill ?? estimate;
  // Hải Linh không có bảng giá tạm tính: trước khi chốt giá chính thức thì phải trả theo đơn đặt hàng (chiết khấu tạm tính).
  const orderDoc = data.pricingMethod === "HAI_LINH" && !latest ? (data.termOrderDocuments || []).find((doc) => doc.status === "ACTIVE") ?? null : null;
  const latestLabel = final ? "Theo bảng chính thức" : bill ? "Theo tạm tính lần 2" : estimate ? "Theo tạm tính lần 1" : orderDoc ? "Theo đơn đặt hàng" : "Chưa có bảng giá";

  const receipts = (data.receipts || []).filter((item) => item.status !== "VOID");
  const confirmed = receipts.filter((item) => item.status === "CONFIRMED");
  const sum = (rows: typeof receipts, pick: (r: (typeof receipts)[number]) => number | null | undefined) =>
    rows.reduce((total, row) => total + Number(pick(row) ?? 0), 0);
  const billQty = sum(confirmed, (r) => r.billQty ?? r.qty);
  const tankQty = sum(confirmed, (r) => r.tankQty ?? r.qty);
  const stockedQty = sum(confirmed.filter((r) => r.stockPostedAt), (r) => r.tankQty ?? r.qty);

  // Tiền đã trả NCC: phần ngân hàng đã chi trên bảng kê; NCC hoàn lại trừ ra.
  const requests = (data.termPaymentRequests || []).filter((item) => item.status !== "CANCELLED");
  const batchPaid = requests
    .flatMap((request) => request.batchItems || [])
    .filter((item) => item.status !== "CANCELLED" && item.status !== "FAILED")
    .reduce((total, item) => total + Number(item.paidAmountVnd ?? (item.status === "PAID" ? item.amountVnd : 0) ?? 0), 0);
  const instructionPaid = (data.termBankInstructions || [])
    .filter((item) => item.status === "MATCHED")
    .reduce((total, item) => total + Number(item.amountVnd ?? 0), 0);
  const paid = Math.max(batchPaid, instructionPaid);
  // Trả thêm sau quyết toán đi qua bảng kê nên đã nằm trong "paid"; chỉ trừ phần NCC đã hoàn thật.
  const adjustments = (data.termSettlementAdjustments || []).filter((item) => item.status !== "CANCELLED");
  const refunded = adjustments
    .filter((item) => item.adjustmentType === "REFUND" && item.status === "CONFIRMED")
    .reduce((total, item) => total + Number(item.receivedAmountVnd ?? 0), 0);
  const netPaid = paid - refunded;

  // Phiếu quyết toán đang dùng (mỗi hồ sơ một phiếu) và đã xong tiền chốt chưa.
  const settlement =
    [...adjustments].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] ?? null;
  const settlementRequest = settlement?.paymentRequestId
    ? requests.find((request) => request.id === settlement.paymentRequestId) ?? null
    : null;
  const settlementPaidOut = (settlementRequest?.batchItems || [])
    .filter((item) => item.status !== "CANCELLED" && item.status !== "FAILED")
    .reduce((total, item) => total + Number(item.paidAmountVnd || (item.status === "PAID" ? item.amountVnd : 0) || 0), 0);
  const settlementDone =
    !!settlement &&
    settlement.status === "CONFIRMED" &&
    (settlement.adjustmentType === "NO_ADJUSTMENT" ||
      (settlement.adjustmentType === "REFUND" && !!settlement.receivedAt) ||
      (settlement.adjustmentType === "ADDITIONAL_PAYMENT" && settlementPaidOut >= Number(settlement.amountVnd ?? 0) - 1));
  const payable = latest?.totalAmountVnd ?? orderDoc?.totalAmountVnd ?? null;
  const requested = requests.reduce((total, item) => total + Number(item.amountVnd ?? 0), 0);

  return {
    estimate,
    bill,
    final,
    boss,
    latest,
    latestLabel,
    orderedQty: Number(data.totalQty ?? 0),
    billQty,
    tankQty,
    lossQty: billQty && tankQty ? billQty - tankQty : 0,
    stockedQty,
    receipts,
    confirmed,
    requests,
    requested,
    paid,
    refunded,
    netPaid,
    payable,
    remaining: payable === null ? null : payable - netPaid,
    unitCost: latest?.unitVndPerLiter ?? (orderDoc ? Number(orderDoc.unitPriceVndPerLiter) / (1 + Number(orderDoc.vatRate || 0) / 100) : null),
    adjustments,
    settlement,
    settlementRequest,
    settlementPaidOut,
    settlementDone,
  };
}

/* ===================== Phần đầu trang ===================== */

export function TermDetailHeader({
  data,
  facts,
  mobile,
  statusTag,
  primary,
  moreItems,
  onBack,
  onPrint,
  tabs,
}: {
  data: TermPurchaseOrderDetail;
  facts: TermFacts;
  mobile?: boolean;
  statusTag: React.ReactNode;
  /** Việc tiếp theo; null = không có việc (hồ sơ chỉ xem). */
  primary: { label: string; disabled?: boolean; loading?: boolean; onClick: () => void } | null;
  moreItems: MenuProps["items"];
  onBack: () => void;
  onPrint: () => void;
  tabs: React.ReactNode;
}) {
  const transport = data.charterVessel ? "Thuê tàu" : data.transportMode ? TERM_TRANSPORT_LABELS[data.transportMode] ?? data.transportMode : null;
  const lossRate = facts.billQty ? (facts.lossQty / facts.billQty) * 100 : 0;
  return (
    <div className="term-detail-head">
      <div className="term-detail-titlebar">
        <div className="term-detail-title">
          <Button size="small" type="text" icon={<ArrowLeftOutlined />} aria-label="Về danh sách mua kỳ hạn" onClick={onBack} />
          <div style={{ minWidth: 0 }}>
            <div className="term-detail-name">
              <span>{data.orderNo}</span>
              <Text type="secondary" className="term-detail-supplier">{data.supplierName || "—"}</Text>
            </div>
            <div className="term-detail-tags">
              {statusTag}
              {data.contractNo ? <Tag>HĐ {data.contractNo}</Tag> : <Tag color="red">Chưa có hợp đồng</Tag>}
              {transport ? <Tag>{transport}</Tag> : null}
              {data.productSummary ? <Tag>{data.productSummary}</Tag> : null}
            </div>
          </div>
        </div>
        <div className="term-detail-actions">
          {mobile ? null : (
            <Button size="small" icon={<PrinterOutlined />} onClick={onPrint}>
              In chứng từ
            </Button>
          )}
          <Dropdown menu={{ items: moreItems }} trigger={["click"]} placement="bottomRight">
            <Button size="small" icon={<EllipsisOutlined />} aria-label="Thao tác khác" />
          </Dropdown>
          {primary ? (
            <Button size="small" type="primary" disabled={primary.disabled} loading={primary.loading} onClick={primary.onClick}>
              {primary.label}
            </Button>
          ) : null}
        </div>
      </div>

      {/* Một dòng số liệu: hàng, phải trả, đã trả, giá vốn. */}
      <div className="term-detail-kpis">
        <div className="term-kpi">
          <span className="term-kpi-label">Hàng</span>
          <span className="term-kpi-value">
            {facts.billQty ? `${fmt(facts.billQty)} L bill` : `${fmt(facts.orderedQty)} L đặt`}
          </span>
          <Tooltip title={facts.billQty ? `Đặt ${fmt(facts.orderedQty)} L · nhập bồn ${fmt(facts.tankQty)} L · hao hụt ${fmt(facts.lossQty)} L (${fmt(lossRate, 2)}%)` : undefined}>
            <span className="term-kpi-sub">
              {facts.billQty ? (
                <>
                  bồn {fmt(facts.tankQty)}
                  {facts.lossQty > 0 ? <span className="term-up"> · −{fmt(lossRate, 2)}%</span> : null}
                </>
              ) : (
                "chưa giao nhận"
              )}
            </span>
          </Tooltip>
        </div>
        <div className="term-kpi">
          <span className="term-kpi-label">Phải trả NCC</span>
          <span className="term-kpi-value">{money(facts.payable)}</span>
          <span className="term-kpi-sub">{facts.latestLabel}</span>
        </div>
        <div className="term-kpi">
          <span className="term-kpi-label">Đã trả</span>
          <span className="term-kpi-value">{money(facts.netPaid)}</span>
          <span className="term-kpi-sub">
            {facts.remaining === null || Math.abs(facts.remaining) < 1
              ? facts.requested ? `đề nghị ${money(facts.requested)}` : "chưa đề nghị"
              : facts.remaining > 0
                ? <span className="term-up">còn trả {money(facts.remaining)}</span>
                : <span className="term-down">NCC hoàn {money(-facts.remaining)}</span>}
          </span>
        </div>
        <div className="term-kpi">
          <span className="term-kpi-label">Giá vốn</span>
          <span className="term-kpi-value">{facts.unitCost ? `${fmt(facts.unitCost, 2)} đ/L` : "—"}</span>
          <span className="term-kpi-sub">trước VAT</span>
        </div>
      </div>
      {tabs}
    </div>
  );
}

/* ===================== Cần chú ý ===================== */

export type AttentionItem = { key: string; text: string; tab: TermDetailTab; tone?: "warn" | "danger" };

export function buildAttention(data: TermPurchaseOrderDetail, facts: TermFacts): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (!data.contractNo) items.push({ key: "contract", text: "Chưa gắn hợp đồng mua", tab: "contract", tone: "danger" });
  const notRequested = facts.confirmed.filter((r) => !r.stockPostedAt && !r.stockInRequestedAt).length;
  if (notRequested) items.push({ key: "stock-in", text: `${notRequested} phiếu giao nhận chưa yêu cầu nhập kho`, tab: "ship" });
  const waiting = facts.confirmed.filter((r) => !r.stockPostedAt && r.stockInRequestedAt).length;
  if (waiting) items.push({ key: "stock-wait", text: `${waiting} phiếu chờ kho nhập`, tab: "ship" });
  const held = facts.confirmed.filter((r) => r.stockPostedAt && r.issueHeld).length;
  if (held) items.push({ key: "issue-held", text: `${held} phiếu nhập kho chờ mở xuất`, tab: "ship" });
  const returned = facts.requests.filter((r) => r.status === "BANK_RETURNED").length;
  if (returned) items.push({ key: "returned", text: "Đề nghị thanh toán bị trả lại", tab: "payment", tone: "danger" });
  if (facts.confirmed.length && !facts.bill && data.pricingMethod !== "HAI_LINH") items.push({ key: "bill", text: "Đã có giao nhận, chưa lập tạm tính lần 2", tab: "pricing" });
  if (facts.final && facts.remaining !== null && Math.abs(facts.remaining) >= 1 && !facts.adjustments.length) {
    items.push({
      key: "settle",
      text: facts.remaining > 0 ? `Còn phải trả NCC ${money(facts.remaining)} — lập điều chỉnh` : `NCC phải hoàn ${money(-facts.remaining)} — lập điều chỉnh`,
      tab: "payment",
    });
  }
  return items;
}

export function AttentionList({ items, onGo }: { items: AttentionItem[]; onGo: (tab: TermDetailTab) => void }) {
  if (!items.length) {
    return (
      <div className="term-attention-empty">
        <CheckCircleFilled /> Không có việc nào đang chờ
      </div>
    );
  }
  return (
    <div className="term-attention">
      {items.map((item) => (
        <button key={item.key} type="button" className={`term-chip ${item.tone === "danger" ? "is-danger" : ""}`} onClick={() => onGo(item.tab)}>
          {item.text} <RightOutlined />
        </button>
      ))}
    </div>
  );
}

/* ===================== Khối nội dung ===================== */

export function Section({ title, extra, children, sub }: { title: React.ReactNode; extra?: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="term-section">
      <div className="term-section-head">
        <div>
          <span className="term-section-title">{title}</span>
          {sub ? <span className="term-section-sub">{sub}</span> : null}
        </div>
        {extra ? <div className="term-section-extra">{extra}</div> : null}
      </div>
      {children}
    </section>
  );
}

/* ===================== So sánh bảng giá (gọn) ===================== */

const PRICE_COLUMNS: Array<{ kind: "ESTIMATE" | "BILL_NORMALIZE" | "FINAL"; title: string; ref: string }> = [
  { kind: "ESTIMATE", title: "Tạm tính lần 1", ref: "mục 2" },
  { kind: "BILL_NORMALIZE", title: "Tạm tính lần 2", ref: "mục 7" },
  { kind: "FINAL", title: "Chính thức", ref: "mục 12" },
];

export function PricingCompare({
  facts,
  onOpen,
  onCreate,
  canCreate,
  orderColumn,
}: {
  facts: TermFacts;
  onOpen: (kind: "ESTIMATE" | "BILL_NORMALIZE" | "FINAL") => void;
  onCreate: (kind: "ESTIMATE" | "BILL_NORMALIZE" | "FINAL") => void;
  canCreate: (kind: "ESTIMATE" | "BILL_NORMALIZE" | "FINAL") => { ok: boolean; reason?: string };
  /** Hải Linh: không có tạm tính lần 1/2 — cột tạm là đơn đặt hàng (giá bán lẻ − CK), chênh = chính thức − đặt hàng. */
  orderColumn?: TermPricingStage | null;
}) {
  const stages: Record<string, TermPricingStage | null | undefined> = { ESTIMATE: facts.estimate, BILL_NORMALIZE: facts.bill, FINAL: facts.final, ORDER: orderColumn };
  const columns: Array<{ kind: "ESTIMATE" | "BILL_NORMALIZE" | "FINAL" | "ORDER"; title: string; ref: string }> = orderColumn !== undefined
    ? [{ kind: "ORDER", title: "Đơn đặt hàng", ref: "mục 4 · bán lẻ − CK" }, PRICE_COLUMNS[2]]
    : PRICE_COLUMNS;
  const baseKind = orderColumn !== undefined ? "ORDER" : "BILL_NORMALIZE";
  const rows: Array<{ label: string; pick: (s: TermPricingStage) => React.ReactNode; strong?: boolean; diff?: (s: TermPricingStage) => number | null | undefined; unit?: boolean }> = [
    { label: "Ngày tỷ giá", pick: (s) => date(s.fxRateDate ?? null) },
    { label: "MOPS (USD/thùng)", pick: (s) => fmt(s.mopsAvgUsdPerBbl, 3) },
    { label: "Tỷ giá", pick: (s) => fmt(s.fxRate) },
    { label: "Số lượng (lít)", pick: (s) => fmt(s.tankQtyLiter) },
    { label: "Đơn giá trước VAT (đ/L)", pick: (s) => fmt(s.unitVndPerLiter, 2), diff: (s) => s.unitVndPerLiter, unit: true },
    { label: "Tổng sau VAT", pick: (s) => fmt(s.totalAmountVnd), strong: true, diff: (s) => s.totalAmountVnd },
    {
      label: "Giá trị thanh toán theo ĐH",
      pick: (s) => (
        <>
          {fmt(s.contractPaymentAmountVnd)}
          {s.contractPaymentRate && Number(s.contractPaymentRate) !== 100 ? <span className="term-muted"> · {fmt(s.contractPaymentRate, 2)}%</span> : null}
        </>
      ),
      strong: true,
      diff: (s) => s.contractPaymentAmountVnd,
    },
  ];
  const diffOf = (row: (typeof rows)[number]) => {
    const base = stages[baseKind];
    if (!row.diff || !stages.FINAL || !base) return null;
    const a = row.diff(stages.FINAL);
    const b = row.diff(base);
    if (a == null || b == null) return null;
    const d = Number(a) - Number(b);
    return <span className={d > 0 ? "term-up" : "term-down"}>{d > 0 ? "+" : ""}{fmt(d, row.unit ? 2 : 0)}</span>;
  };
  return (
    <div className="term-table-wrap">
      <table className="term-table">
        <thead>
          <tr>
            <th />
            {columns.map((col) => {
              const s = stages[col.kind];
              if (col.kind === "ORDER") {
                return (
                  <th key={col.kind} className="r">
                    <span style={{ fontWeight: 600 }}>{col.title}</span>
                    <div className="term-muted">{col.ref}</div>
                  </th>
                );
              }
              const kind = col.kind;
              const allowed = canCreate(kind);
              return (
                <th key={col.kind} className="r">
                  {s ? (
                    <Button type="link" size="small" className="term-th-link" onClick={() => onOpen(kind)}>
                      {col.title} <RightOutlined />
                    </Button>
                  ) : (
                    <Tooltip title={allowed.ok ? undefined : allowed.reason}>
                      <Button size="small" type="dashed" disabled={!allowed.ok} onClick={() => onCreate(kind)}>
                        + {col.title}
                      </Button>
                    </Tooltip>
                  )}
                  <div className="term-muted">{col.ref}</div>
                </th>
              );
            })}
            <th className="r">
              Chênh
              <div className="term-muted">{orderColumn !== undefined ? "chính thức − đặt hàng" : "chính thức − lần 2"}</div>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className={row.strong ? "is-strong" : undefined}>
              <td>{row.label}</td>
              {columns.map((col) => {
                const s = stages[col.kind];
                return (
                  <td key={col.kind} className="r num">
                    {s ? row.pick(s) : <span className="term-muted">—</span>}
                  </td>
                );
              })}
              <td className="r num">{diffOf(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ===================== Dòng tiền với NCC ===================== */

const REQUEST_STATUS: Record<string, { text: string; color: string }> = {
  DRAFT: { text: "Nháp", color: "default" },
  PENDING_BANK_PLAN: { text: "Chờ ngân hàng lập kế hoạch", color: "purple" },
  PENDING_DIRECTOR_APPROVAL: { text: "Chờ giám đốc duyệt", color: "gold" },
  APPROVED: { text: "Chờ chi", color: "blue" },
  DIRECTOR_REJECTED: { text: "Giám đốc từ chối", color: "red" },
  SUBMITTED: { text: "Đã gửi", color: "blue" },
  BANK_VERIFIED: { text: "Ngân hàng đã kiểm", color: "cyan" },
  BANK_RETURNED: { text: "Ngân hàng trả lại", color: "red" },
  IN_BATCH: { text: "Trong bảng kê", color: "cyan" },
  SENT_TO_BANK: { text: "Đã gửi ngân hàng", color: "blue" },
  PARTIALLY_PAID: { text: "Đã chi một phần", color: "gold" },
  PAID: { text: "Đã chi", color: "green" },
  CANCELLED: { text: "Đã hủy", color: "default" },
};

export function MoneyFlow({ data, facts, compact }: { data: TermPurchaseOrderDetail; facts: TermFacts; compact?: boolean }) {
  type Row = { key: string; date?: string | null; text: React.ReactNode; status?: React.ReactNode; amount: number };
  const rows: Row[] = [];
  for (const request of facts.requests) {
    const status = REQUEST_STATUS[request.status] ?? { text: request.status, color: "default" };
    const paid = (request.batchItems || [])
      .filter((item) => item.status !== "CANCELLED" && item.status !== "FAILED")
      .reduce((total, item) => total + Number(item.paidAmountVnd ?? (item.status === "PAID" ? item.amountVnd : 0) ?? 0), 0);
    rows.push({
      key: request.id,
      date: request.requestDate,
      text: (
        <>
          Đề nghị {request.requestNo}
          {paid ? <span className="term-muted"> · đã chi {fmt(paid)}</span> : null}
        </>
      ),
      status: <Tag color={status.color}>{status.text}</Tag>,
      amount: -Number(request.amountVnd ?? 0),
    });
  }
  for (const adjustment of facts.adjustments) {
    const refund = adjustment.adjustmentType === "REFUND";
    if (adjustment.adjustmentType === "NO_ADJUSTMENT") continue;
    rows.push({
      key: adjustment.id,
      date: adjustment.createdAt,
      text: refund ? "NCC hoàn tiền thừa" : "Trả thêm cho NCC",
      status: <Tag color={adjustment.status === "CONFIRMED" ? "green" : "gold"}>{adjustment.status === "CONFIRMED" ? "Đã xác nhận" : "Chờ"}</Tag>,
      amount: refund ? Number(adjustment.amountVnd ?? 0) : -Number(adjustment.amountVnd ?? 0),
    });
  }
  rows.sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? "")));
  if (!rows.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có đề nghị thanh toán" />;
  const shown = compact ? rows.slice(-4) : rows;
  return (
    <div className="term-table-wrap">
      <table className="term-table">
        <thead>
          <tr>
            <th>Ngày</th>
            <th>Nội dung</th>
            {compact ? null : <th>Trạng thái</th>}
            <th className="r">Chuyển (−) / nhận (+)</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.key}>
              <td className="num">{date(row.date)}</td>
              <td>{row.text}</td>
              {compact ? null : <td>{row.status}</td>}
              <td className={`r num ${row.amount > 0 ? "term-down" : ""}`}>{row.amount > 0 ? "+" : ""}{fmt(row.amount)}</td>
            </tr>
          ))}
          <tr className="is-strong">
            <td colSpan={compact ? 2 : 3}>Phải trả {facts.latestLabel.toLowerCase()}</td>
            <td className="r num">{fmt(facts.payable)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function PaymentRequestTable({ data }: { data: TermPurchaseOrderDetail }) {
  const requests = data.termPaymentRequests || [];
  if (!requests.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có đề nghị thanh toán" />;
  return (
    <div className="term-table-wrap">
      <table className="term-table">
        <thead>
          <tr>
            <th>Số đề nghị</th>
            <th>Ngày</th>
            <th className="r">Số tiền</th>
            <th className="r">Ngân hàng đã chi</th>
            <th>Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {requests.map((request) => {
            const status = REQUEST_STATUS[request.status] ?? { text: request.status, color: "default" };
            const paid = (request.batchItems || [])
              .filter((item) => item.status !== "CANCELLED" && item.status !== "FAILED")
              .reduce((total, item) => total + Number(item.paidAmountVnd ?? 0), 0);
            return (
              <tr key={request.id}>
                <td>{request.requestNo}</td>
                <td className="num">{date(request.requestDate)}</td>
                <td className="r num">{fmt(request.amountVnd)}</td>
                <td className="r num">{paid ? fmt(paid) : "—"}</td>
                <td>
                  <Tag color={status.color}>{status.text}</Tag>
                  <PaymentPlanTag plan={request.plan} requestStatus={request.status} />
                  {(request.batchItems || []).map((item) => item.batchNo).filter(Boolean).length ? (
                    <span className="term-muted">
                      {" "}
                      bảng kê {(request.batchItems || []).map((item) => item.batchNo).filter(Boolean).join(", ")}
                    </span>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ===================== Hợp đồng & đặt hàng ===================== */

export function ContractInfo({ data }: { data: TermPurchaseOrderDetail }) {
  const flow = data.termFlowType === "DIRECT_ORDER" ? "Đặt hàng trực tiếp" : "Có bảng tạm tính trước";
  return (
    <Descriptions size="small" column={{ xs: 1, sm: 2, xl: 3 }} className="term-desc">
      <Descriptions.Item label="Nguồn gốc hàng hóa">
        {data.goodsOriginName ? (
          <span>
            {data.goodsOriginName}
            <div className="term-muted">{data.goodsOriginCode}</div>
          </span>
        ) : (
          "—"
        )}
      </Descriptions.Item>
      <Descriptions.Item label="Nhà cung cấp">
        <span>
          {data.supplierName || "—"}
          {data.supplierCode ? <div className="term-muted">{data.supplierCode}</div> : null}
        </span>
      </Descriptions.Item>
      <Descriptions.Item label="Hợp đồng">{data.contractNo || <span className="term-danger">Chưa gắn</span>}</Descriptions.Item>
      <Descriptions.Item label="Luồng">{flow}</Descriptions.Item>
      <Descriptions.Item label="Ngày đơn">{date(data.orderDate)}</Descriptions.Item>
      <Descriptions.Item label="Dự kiến nhận">{date(data.expectedDate)}</Descriptions.Item>
      <Descriptions.Item label="Kho nhận">{data.supplierLocationName || data.deliveryLocation || "—"}</Descriptions.Item>
      <Descriptions.Item label="Vận chuyển">
        {data.transportMode ? TERM_TRANSPORT_LABELS[data.transportMode] ?? data.transportMode : "—"}
        {data.charterVessel ? " · thuê tàu" : ""}
      </Descriptions.Item>
      <Descriptions.Item label="Premium">
        {data.termPremiumUsdPerBbl == null ? "—" : `${fmt(data.termPremiumUsdPerBbl, 4)} USD/thùng`}
      </Descriptions.Item>
      <Descriptions.Item label="Thanh toán">{data.paymentNote || "—"}</Descriptions.Item>
      {data.note ? <Descriptions.Item label="Ghi chú">{data.note}</Descriptions.Item> : null}
    </Descriptions>
  );
}

/* ===================== Danh sách hồ sơ (cột phải) ===================== */

type DossierState = "done" | "partial" | "missing" | "untracked" | "na";
type DossierItem = {
  no: number;
  name: string;
  state: DossierState;
  hint: string;
  tab: TermDetailTab;
  bold?: boolean;
  /** Điền sau khi dựng: file đính kèm + đánh dấu bản giấy. */
  fileCount?: number;
  hasPhoto?: boolean;
  hasOriginal?: boolean;
  needsBothSigned?: boolean;
  linked?: DossierLinkedFile[];
};

/** Giấy tờ hai bên cùng ký: chỉ xanh khi có bản scan và đã xác nhận đủ dấu 2 bên. */
const BOTH_SIGNED_ITEMS = new Set([1, 4, 11, 13, 15]);
/** Mục chỉ theo dõi bằng file đính kèm (phần mềm không tự biết). */
const FILE_ONLY_ITEMS = new Set([3, 8, 9, 11, 13, 14]);

const TAB_LABEL: Record<string, string> = {
  overview: "Tổng quan",
  contract: "Hợp đồng & đặt hàng",
  pricing: "Bảng giá",
  ship: "Tàu & giao nhận",
  payment: "Thanh toán & quyết toán",
  boss: "Bảng sếp",
};

const STATE_ICON: Record<DossierState, React.ReactNode> = {
  done: <CheckCircleFilled className="term-ok" />,
  partial: <ClockCircleOutlined className="term-up" />,
  missing: <ExclamationCircleFilled className="term-missing" />,
  untracked: <MinusCircleOutlined className="term-muted" />,
  na: <MinusCircleOutlined className="term-muted" />,
};

/**
 * 17 mục của tờ "Danh sách hồ sơ mua TERM", chia 4 giai đoạn. Trạng thái tự suy từ dữ liệu đã có
 * trên hệ thống; mục chưa có chỗ theo dõi (đính kèm bản scan) ghi "đính kèm" — làm ở bước sau.
 */
export function buildDossier(data: TermPurchaseOrderDetail, facts: TermFacts) {
  const hasOrderDoc = (data.termOrderDocuments || []).some((doc) => doc.status === "ACTIVE");
  const anyPaid = facts.paid > 0;
  const hasBillInfo = facts.confirmed.some((r) => r.billQty || r.billDate || r.factoryBarrelQty);
  const inspected = (data.charter?.inspectionCount ?? 0) > 0;
  const st = facts.settlement;
  const stConfirmed = st?.status === "CONFIRMED";
  const stMoney = stConfirmed && st?.adjustmentType !== "NO_ADJUSTMENT";
  // Hải Linh: không có bảng tạm tính lần 1/2 (đặt hàng theo giá bán lẻ − CK), nhận tại kho NCC nên không kiểm định
  // và phải có công văn chuyển quyền sở hữu. Các mục khác như nhà khác.
  const haiLinh = data.pricingMethod === "HAI_LINH";
  const stMoneyHint = !st
    ? ""
    : st.adjustmentType === "REFUND"
      ? `NCC hoàn ${money(st.amountVnd)}`
      : `Trả thêm ${money(st.amountVnd)}${facts.settlementRequest ? ` · ${facts.settlementRequest.requestNo}` : ""}`;
  const groups: Array<{ title: string; items: DossierItem[] }> = [
    {
      title: "Ký & đặt hàng",
      items: [
        { no: 1, name: "Phụ lục HĐ", state: data.contractNo ? "partial" : "missing", hint: data.contractNo ? `HĐ ${data.contractNo} · đính kèm phụ lục` : "Chưa gắn hợp đồng", tab: "contract" },
        { no: 2, name: "Bảng giá tạm tính – Lần 1", state: facts.estimate ? "done" : data.termFlowType === "DIRECT_ORDER" ? "na" : "missing", hint: facts.estimate ? `${fmt(facts.estimate.contractPaymentAmountVnd ?? facts.estimate.totalAmountVnd)} đ` : "Chưa lập", tab: "pricing" },
        { no: 3, name: "Bảo lãnh thanh toán (L/C)", state: "untracked", hint: "Nếu có · đính kèm", tab: "payment" },
        { no: 4, name: "Đơn đặt hàng tạm tính", state: hasOrderDoc ? "done" : "missing", hint: hasOrderDoc ? "Đã lập" : "Chưa lập", tab: "contract" },
      ],
    },
    {
      title: "Chuyển tiền",
      items: [
        { no: 5, name: "Chuyển tiền theo đơn đặt hàng – UNC", state: anyPaid ? "done" : facts.requests.length ? "partial" : "missing", hint: anyPaid ? `Đã chi ${money(facts.paid)}` : facts.requests.length ? "Đã đề nghị, chưa chi" : "Chưa đề nghị", tab: "payment", bold: true },
        { no: 8, name: "Hóa đơn L1 – theo bảng tạm tính", state: "untracked", hint: "Kế toán ghi sổ HĐ NCC", tab: "payment" },
      ],
    },
    {
      title: "Bill & giao nhận",
      items: [
        { no: 6, name: "BB bàn giao khi hàng lên tàu (bill)", state: hasBillInfo ? "partial" : "missing", hint: hasBillInfo ? `Bill ${fmt(facts.billQty)} L · đính kèm BB` : "Chưa có bill", tab: "ship" },
        { no: 7, name: "Bảng giá tạm tính – Lần 2", state: haiLinh ? "na" : facts.bill ? "done" : "missing", hint: facts.bill ? `${fmt(facts.bill.contractPaymentAmountVnd)} đ` : "Chưa lập", tab: "pricing" },
        { no: 9, name: "Kiểm định khi hàng về bồn", state: haiLinh ? "na" : inspected ? "done" : data.charterVessel ? "missing" : "untracked", hint: inspected ? "Đã đăng ký giám định" : "Đính kèm chứng thư", tab: "ship" },
        { no: 10, name: "Biên bản giao nhận tại kho (bill bồn)", state: facts.confirmed.length ? "done" : "missing", hint: facts.confirmed.length ? `${facts.confirmed.length} phiếu · ${fmt(facts.tankQty)} L` : "Chưa giao nhận", tab: "ship" },
        { no: 11, name: "BB giao nhận NCC → Thiên Phúc / CV chuyển sở hữu", state: haiLinh ? "missing" : "untracked", hint: haiLinh ? "Bắt buộc: đính kèm công văn chuyển quyền sở hữu" : "Đính kèm", tab: "ship" },
      ],
    },
    {
      title: "Chốt giá & quyết toán",
      items: [
        { no: 12, name: "Bảng giá chính thức (sau 20 ngày)", state: facts.final ? "done" : "missing", hint: facts.final ? `${fmt(facts.final.totalAmountVnd)} đ` : "Chưa lập", tab: "pricing" },
        { no: 13, name: "Biên bản điều chỉnh hóa đơn", state: "untracked", hint: "Đính kèm", tab: "payment" },
        { no: 14, name: "Hóa đơn điều chỉnh", state: "untracked", hint: "Kế toán ghi sổ HĐ NCC", tab: "payment" },
        {
          no: 15,
          name: "BB quyết toán TERM",
          state: stConfirmed ? "done" : st ? "partial" : facts.final ? "missing" : "untracked",
          hint: stConfirmed ? `Đã chốt ${st?.documentNo ?? ""}` : st ? "Nháp — chưa chốt" : facts.final ? "Chưa lập" : "Sau bảng chính thức",
          tab: "payment",
        },
        {
          no: 16,
          name: "Đề nghị NCC trả thừa / TT thêm",
          state: stMoney ? "done" : stConfirmed ? "na" : "untracked",
          hint: stMoney ? stMoneyHint : "Theo quyết toán",
          tab: "payment",
        },
        {
          no: 17,
          name: "Chuyển / nhận tiền chốt",
          state: facts.settlementDone && stMoney ? "done" : stMoney ? "partial" : stConfirmed ? "na" : "untracked",
          hint: facts.settlementDone ? "Đã xong" : stMoney ? (st?.adjustmentType === "REFUND" ? "Chờ NCC chuyển hoàn" : "Chờ ngân hàng chi") : "Theo quyết toán",
          tab: "payment",
          bold: true,
        },
      ],
    },
  ];
  // File đính kèm + bản giấy: mục ký 2 bên chỉ xanh khi có bản đủ dấu; mục chỉ theo dõi bằng file thì có file là xanh.
  const receiptFiles: DossierLinkedFile[] = (data.receipts || [])
    .filter((r) => r.status !== "VOID" && r.sourceFileUrl)
    .map((r) => ({ key: r.id, name: `Chứng từ ${r.receiptNo}`, url: r.sourceFileUrl!, source: "Phiếu giao nhận", receiptId: r.id }));
  for (const item of groups.flatMap((g) => g.items)) {
    const files = (data.dossierFiles || []).filter((f) => f.itemNo === item.no);
    const mark = (data.dossierItems || []).find((x) => x.itemNo === item.no);
    const linked = item.no === 6 || item.no === 10 ? receiptFiles : [];
    item.linked = linked;
    item.fileCount = files.length + linked.length;
    item.hasPhoto = !!mark?.hasPhoto;
    item.hasOriginal = !!mark?.hasOriginal;
    item.needsBothSigned = BOTH_SIGNED_ITEMS.has(item.no);
    if (item.state === "na") continue;
    if (item.needsBothSigned) {
      if (mark?.bothSigned && files.length) {
        item.state = "done";
        item.hint = `Đủ dấu 2 bên · ${files.length} file`;
      } else if (files.length) {
        item.state = "partial";
        item.hint = `${files.length} file · chưa xác nhận đủ dấu 2 bên`;
      } else if (item.state === "done" || item.state === "partial") {
        item.state = "partial";
        item.hint = `${item.hint} · chờ bản đủ dấu 2 bên`;
      }
    } else if (item.fileCount && FILE_ONLY_ITEMS.has(item.no)) {
      item.state = "done";
      item.hint = `${item.fileCount} file`;
    } else if (item.no === 6 && item.state === "partial" && item.fileCount) {
      item.state = "done";
    }
  }
  const items = groups.flatMap((g) => g.items).filter((item) => item.state !== "na");
  const done = items.filter((item) => item.state === "done").length;
  return { groups, done, total: items.length };
}

export function DossierPanel({
  data,
  facts,
  open,
  onToggle,
  onGo,
  embedded,
  summary,
}: {
  data: TermPurchaseOrderDetail;
  facts: TermFacts;
  open: boolean;
  onToggle: (open: boolean) => void;
  onGo: (tab: TermDetailTab) => void;
  /** Mobile: hiện như một tab, không thu gọn. */
  embedded?: boolean;
  summary: React.ReactNode;
}) {
  const dossier = buildDossier(data, facts);
  const [view, setView] = React.useState<"docs" | "summary">("docs");
  const [selectedNo, setSelectedNo] = React.useState<number | null>(null);
  const selected = selectedNo == null ? null : dossier.groups.flatMap((g) => g.items).find((x) => x.no === selectedNo) ?? null;
  if (!open && !embedded) {
    return (
      <button type="button" className="term-dossier-strip" onClick={() => onToggle(true)} aria-label="Mở danh sách hồ sơ">
        <span>Hồ sơ</span>
        <b>
          {dossier.done}/{dossier.total}
        </b>
      </button>
    );
  }
  return (
    <aside className={`term-dossier ${embedded ? "is-embedded" : ""}`} aria-label="Danh sách hồ sơ mua kỳ hạn">
      <div className="term-dossier-tabs">
        <button type="button" aria-pressed={view === "docs"} onClick={() => setView("docs")}>
          Danh sách hồ sơ
        </button>
        <button type="button" aria-pressed={view === "summary"} onClick={() => setView("summary")}>
          Tóm tắt
        </button>
        {embedded ? null : (
          <Tooltip title="Thu gọn">
            <Button size="small" type="text" icon={<RightOutlined />} onClick={() => onToggle(false)} />
          </Tooltip>
        )}
      </div>
      {view === "docs" ? (
        <>
          <div className="term-dossier-head">
            <div>
              Mã PO <b>{data.orderNo}</b>
            </div>
            <div>
              Ngày bill <b>{date(facts.confirmed.find((r) => r.billDate)?.billDate ?? null)}</b> · Có{" "}
              <b>
                {dossier.done}/{dossier.total}
              </b>
            </div>
            <div className="term-bar">
              <i style={{ width: `${dossier.total ? (dossier.done / dossier.total) * 100 : 0}%` }} />
            </div>
          </div>
          <div className="term-dossier-body">
            {dossier.groups.map((group) => (
              <div key={group.title}>
                <div className="term-dossier-group">{group.title}</div>
                {group.items.map((item) => (
                  <button
                    key={item.no}
                    type="button"
                    className={`term-dossier-item ${item.state === "na" ? "is-na" : ""} ${item.bold ? "is-bold" : ""}`}
                    onClick={() => setSelectedNo(item.no)}
                  >
                    <span className="term-dossier-no">{item.no}</span>
                    <span className="term-dossier-text">
                      <span className="term-dossier-name">{item.name}</span>
                      <span className="term-dossier-hint">
                        {item.fileCount ? (
                          <span className="term-dossier-badge">
                            <PaperClipOutlined /> {item.fileCount}
                          </span>
                        ) : null}
                        {item.hasPhoto ? <span className="term-dossier-badge">Photo</span> : null}
                        {item.hasOriginal ? <span className="term-dossier-badge is-strong">Gốc</span> : null}
                        {item.state === "na" ? "Không áp dụng" : item.hint}
                      </span>
                    </span>
                    <span className="term-dossier-state">{STATE_ICON[item.state]}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="term-dossier-foot">
            <CheckCircleFilled className="term-ok" /> có · <ClockCircleOutlined className="term-up" /> dở dang ·{" "}
            <ExclamationCircleFilled className="term-missing" /> thiếu · <MinusCircleOutlined className="term-muted" /> chưa đính kèm · bấm mục để thêm file
          </div>
          <DossierItemDrawer
            data={data}
            item={
              selected
                ? {
                    no: selected.no,
                    name: selected.name,
                    hint: selected.hint,
                    needsBothSigned: !!selected.needsBothSigned,
                    tabLabel: TAB_LABEL[selected.tab] ?? selected.tab,
                    linked: selected.linked ?? [],
                  }
                : null
            }
            onClose={() => setSelectedNo(null)}
            onGo={() => {
              const tab = selected?.tab;
              setSelectedNo(null);
              if (tab) onGo(tab);
            }}
          />
        </>
      ) : (
        <div className="term-dossier-body term-dossier-summary">{summary}</div>
      )}
    </aside>
  );
}
