import React from "react";
import { Button, Skeleton, Tooltip } from "antd";
import { RightOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useWorkflowCase } from "../../workflow/hooks";
import { WORKSPACE_DEPARTMENT, deptLabel, fmtDate, fmtDateTime, LONG_OPEN_DAYS, relativeDue } from "../../workflow/lib";
import { useDepartmentWorkspaceContext } from "../../workspaces/context";
import type { TermPurchaseOrderDetail } from "../types";
import { AttentionList, Section, type TermDetailTab, type TermFacts } from "./TermDetailLayout";
import "../../workflow/workflow.css";

type AttentionItem = React.ComponentProps<typeof AttentionList>["items"][number];

const TRACK_LABELS = { DOC: "Hồ sơ", MONEY: "Tiền", SHIP: "Tàu", GOODS: "Hàng" } as const;
const EVENT_LABELS: Record<string, string> = { DONE: "xong", CREATED: "tới lượt", REOPENED: "phải làm lại", STARTED: "bắt đầu làm" };

const fmt = (v?: number | null, digits = 0) =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? "—" : Number(v).toLocaleString("vi-VN", { maximumFractionDigits: digits });
const ty = (v?: number | null) => (v === null || v === undefined ? "—" : `${(Number(v) / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ`);

/** Một dòng con số trong thẻ đối chiếu. */
function Line({ label, value, tone, strong }: { label: string; value: React.ReactNode; tone?: "warn" | "ok"; strong?: boolean }) {
  return (
    <div className={`term-ov-line ${strong ? "is-strong" : ""}`}>
      <span>{label}</span>
      <b className={tone === "warn" ? "wf-due-late" : tone === "ok" ? "term-ov-ok" : undefined}>{value}</b>
    </div>
  );
}

/**
 * Tab Tổng quan của hồ sơ TERM: hồ sơ đang ở đâu, ai giữ, bước sau là gì (từ hộp việc),
 * vài con số chốt về hàng / tiền / giá, và nhật ký gần đây. Bảng chi tiết nằm ở các tab khác.
 */
export function TermOverviewPanel({
  data,
  facts,
  attention,
  onGoTab,
}: {
  data: TermPurchaseOrderDetail;
  facts: TermFacts;
  attention: AttentionItem[];
  onGoTab: (tab: TermDetailTab) => void;
}) {
  const navigate = useNavigate();
  const workspace = useDepartmentWorkspaceContext();
  const myDept = WORKSPACE_DEPARTMENT[workspace?.currentWorkspace.key ?? ""] ?? "PURCHASE";
  const wf = useWorkflowCase("TERM_PURCHASE", data.id);
  const c = wf.data;

  // Nút hành động: bước nằm ngay trên màn này thì chuyển tab, không tải lại trang.
  const go = (path: string) => {
    const prefix = `/purchase-terms/${data.id}`;
    if (path.startsWith(prefix)) {
      const tab = new URLSearchParams(path.split("?")[1] ?? "").get("tab") as TermDetailTab | null;
      onGoTab(tab ?? "overview");
    } else navigate(path);
  };

  // ===== Số liệu đối chiếu =====
  const lossPct = facts.billQty ? (facts.lossQty / facts.billQty) * 100 : null;
  const payable = facts.payable === null ? null : Number(facts.payable);
  const paidPct = payable ? Math.min(100, Math.round((facts.netPaid / payable) * 100)) : 0;
  const estUnit = facts.estimate?.unitVndPerLiter ?? null;
  const billUnit = facts.bill?.unitVndPerLiter ?? null;
  const finalUnit = facts.final?.unitVndPerLiter ?? null;
  const diffUnit = finalUnit !== null && estUnit !== null ? Number(finalUnit) - Number(estUnit) : null;

  return (
    <>
      <Section
        title="Tiến độ"
        extra={
          c ? (
            <span className="wf-case-meta">
              <span>Mở {c.ageDays} ngày</span>
              {!c.completedAt && c.ageDays > LONG_OPEN_DAYS && <span className="wf-late-tag">Quá 3 tuần</span>}
              {c.completedAt ? <span>· Hoàn tất {fmtDate(c.completedAt)}</span> : c.projectedEndAt ? <span>· Dự kiến xong {fmtDate(c.projectedEndAt)}</span> : null}
            </span>
          ) : null
        }
      >
        {!c ? (
          <Skeleton active paragraph={{ rows: 3 }} title={false} />
        ) : (
          <div className="term-ov-tracks">
            {c.tracks.map((track) => (
              <div className="term-ov-track" key={track.track}>
                <span className="term-ov-track-label">{TRACK_LABELS[track.track]}</span>
                <div className="term-ov-steps">
                  {track.steps.map((s, i) => {
                    const arrow = i > 0 ? <span className="term-ov-arrow">›</span> : null;
                    if (s.state === "DONE") {
                      return (
                        <React.Fragment key={s.stepKey}>
                          {arrow}
                          <Tooltip title={`${s.title} · xong ${fmtDateTime(s.doneAt)}`}>
                            <span className="term-ov-step is-done">✓ {s.label}</span>
                          </Tooltip>
                        </React.Fragment>
                      );
                    }
                    if (s.state === "OPEN") {
                      const due = s.expectedAt ? relativeDue(s.expectedAt) : null;
                      const mine = s.departmentKey === myDept;
                      return (
                        <React.Fragment key={s.stepKey}>
                          {arrow}
                          <span className={`term-ov-step is-open ${due?.tone === "late" ? "is-late" : ""}`}>
                            <span className="term-ov-step-main">
                              ● {s.label}
                              <small>
                                {deptLabel(s.departmentKey)}
                                {due ? ` · ${due.text}` : ""}
                                {s.note ? ` · ${s.note}` : ""}
                              </small>
                            </span>
                            {mine && s.action && (
                              <Button size="small" type="primary" onClick={() => go(s.action!.path)}>
                                {s.action.label}
                              </Button>
                            )}
                          </span>
                        </React.Fragment>
                      );
                    }
                    return (
                      <React.Fragment key={s.stepKey}>
                        {arrow}
                        <Tooltip title={`${s.title} · ${deptLabel(s.departmentKey)}${s.expectedAt ? ` · dự kiến ~${fmtDate(s.expectedAt)}` : ""}`}>
                          <span className="term-ov-step">{s.label}</span>
                        </Tooltip>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        {attention.length > 0 && (
          <div className="term-ov-notes">
            <span className="wf-sub">Lưu ý</span>
            <AttentionList items={attention} onGo={onGoTab} />
          </div>
        )}
      </Section>

      <div className="term-ov-cards">
        <div className="term-ov-card">
          <div className="term-ov-card-head">
            <b>Hàng</b>
            <Button type="link" size="small" onClick={() => onGoTab("ship")}>Giao nhận <RightOutlined /></Button>
          </div>
          <Line label="Đặt hàng" value={`${fmt(facts.orderedQty)} L`} />
          <Line label="Theo bill" value={facts.billQty ? `${fmt(facts.billQty)} L` : "chưa có"} />
          <Line label="Nhận tại bồn" value={facts.tankQty ? `${fmt(facts.tankQty)} L` : "chưa có"} />
          <Line
            label="Hao hụt"
            value={lossPct === null ? "—" : `${fmt(facts.lossQty)} L · ${lossPct.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`}
            tone={lossPct !== null && lossPct > 0.5 ? "warn" : undefined}
            strong
          />
          <Line label="Đã nhập kho" value={facts.stockedQty ? `${fmt(facts.stockedQty)} L` : "chưa nhập"} tone={facts.tankQty && facts.stockedQty < facts.tankQty ? "warn" : undefined} />
        </div>

        <div className="term-ov-card">
          <div className="term-ov-card-head">
            <b>Tiền với NCC</b>
            <Button type="link" size="small" onClick={() => onGoTab("payment")}>Thanh toán <RightOutlined /></Button>
          </div>
          <Line label={`Phải trả (${facts.latestLabel.replace("Theo ", "").toLowerCase()})`} value={ty(payable)} />
          <Line label="Đã đề nghị chi" value={ty(facts.requested)} />
          <Line label="Ngân hàng đã chi" value={ty(facts.netPaid)} tone={facts.netPaid > 0 ? "ok" : undefined} />
          <div className="term-ov-progress" title={`Đã trả ${paidPct}%`}>
            <i style={{ width: `${paidPct}%` }} />
          </div>
          <Line label="Còn phải trả" value={ty(facts.remaining)} tone={facts.remaining !== null && facts.remaining > 1 ? "warn" : undefined} strong />
        </div>

        <div className="term-ov-card">
          <div className="term-ov-card-head">
            <b>Giá</b>
            <Button type="link" size="small" onClick={() => onGoTab("pricing")}>Bảng giá <RightOutlined /></Button>
          </div>
          <Line label={data.pricingMethod === "HAI_LINH" ? "Tạm tính (bán lẻ − CK)" : "Tạm tính lần 1"} value={estUnit === null ? "chưa có" : `${fmt(estUnit, 2)} đ/L`} />
          {data.pricingMethod === "HAI_LINH" ? null : (
            <Line label="Tạm tính lần 2 (theo HĐ)" value={billUnit === null ? "chưa có" : `${fmt(billUnit, 2)} đ/L`} />
          )}
          <Line label="Chính thức" value={finalUnit === null ? "chưa tính" : `${fmt(finalUnit, 2)} đ/L`} />
          <Line
            label="Chênh chính thức – tạm tính"
            value={diffUnit === null ? "—" : `${diffUnit > 0 ? "+" : ""}${fmt(diffUnit, 2)} đ/L`}
            tone={diffUnit !== null && Math.abs(diffUnit) >= 1 ? "warn" : undefined}
          />
          <Line label="Giá vốn hiện tại" value={facts.unitCost === null ? "—" : `${fmt(facts.unitCost, 2)} đ/L`} strong />
        </div>
      </div>

      <Section title="Nhật ký gần đây">
        {!c ? (
          <Skeleton active paragraph={{ rows: 2 }} title={false} />
        ) : c.log.length === 0 ? (
          <div className="wf-empty">Chưa có hoạt động.</div>
        ) : (
          <ul className="wf-log">
            {c.log
              .filter((l) => EVENT_LABELS[l.type])
              .slice(0, 6)
              .map((l, i) => (
                <li key={i}>
                  <span style={{ color: "#667085" }}>{fmtDateTime(l.at)}</span>
                  <span>
                    {deptLabel(l.departmentKey)}: {l.title} {EVENT_LABELS[l.type]}
                  </span>
                </li>
              ))}
          </ul>
        )}
      </Section>
    </>
  );
}
