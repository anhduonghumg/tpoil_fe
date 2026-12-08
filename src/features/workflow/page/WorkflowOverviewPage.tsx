import React, { useState } from "react";
import { Button, Empty, Segmented, Skeleton, Tooltip, Typography } from "antd";
import { CheckSquareOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { useWorkflowOverview, workflowKeys } from "../hooks";
import { deptLabel, fmtDate, LONG_OPEN_DAYS } from "../lib";
import type { OverviewResult, WorkflowDepartmentKey } from "../types";
import { CaseDrawer } from "../ui/CaseDrawer";
import "../../sales/sales.css";
import "../workflow.css";

const WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const DAY = 24 * 3_600_000;
// Màu chuỗi (đã kiểm tra tương phản và mù màu) và màu tình trạng.
const C_DONE = "#2a78d6";
const C_NEW = "#eb6834";
const C_OK = "#12b76a";
const C_SOON = "#2a78d6";
const C_LATE = "#f79009";

type CaseRow = OverviewResult["cases"][number];

// ============ Biểu đồ ============

/** Thanh thời gian hồ sơ: đã chạy (đậm) tới hôm nay, dự kiến còn lại (nhạt); vạch hôm nay và mốc 3 tuần. */
function CaseTimeline({ cases, onOpen, longOpenDays }: { cases: CaseRow[]; onOpen: (c: CaseRow) => void; longOpenDays: number | null }) {
  if (!cases.length) return <div className="wf-empty">Không có hồ sơ đang chạy.</div>;
  const today = Date.now();
  const starts = cases.map((c) => new Date(c.openedAt).getTime());
  const ends = cases.map((c) => (c.projectedEndAt ? new Date(c.projectedEndAt).getTime() : today));
  const min = Math.min(...starts) - DAY;
  const max = Math.max(today + 7 * DAY, ...ends) + DAY;
  const pct = (t: number) => ((t - min) / (max - min)) * 100;
  // Vạch tháng/tuần trên trục: khoảng ~6 nhãn.
  const span = (max - min) / DAY;
  const stepDays = span > 120 ? 30 : span > 50 ? 14 : 7;
  const ticks: number[] = [];
  for (let t = dayjs(min).startOf("day").valueOf(); t <= max; t += stepDays * DAY) ticks.push(t);

  return (
    <div className="wf-tl">
      <div className="wf-tl-axis">
        <span />
        <div className="wf-tl-track">
          {ticks.map((t) => (
            <span key={t} className="wf-tl-tick" style={{ left: `${pct(t)}%` }}>{fmtDate(new Date(t).toISOString())}</span>
          ))}
        </div>
        <span />
      </div>
      {cases.map((c) => {
        const s = new Date(c.openedAt).getTime();
        const e = c.projectedEndAt ? new Date(c.projectedEndAt).getTime() : today;
        const late = longOpenDays !== null && c.ageDays > longOpenDays;
        const mark = longOpenDays === null ? Infinity : s + longOpenDays * DAY;
        const first = c.current[0];
        return (
          <Tooltip
            key={c.caseId}
            title={
              <div>
                <b>{c.caseCode}</b>
                <div>{c.detail}</div>
                <div>Mở {c.ageDays} ngày · dự kiến xong {fmtDate(c.projectedEndAt)} · {c.steps.done}/{c.steps.total} bước</div>
                {first && <div>Đang chờ: {deptLabel(first.departmentKey)} – {first.title}</div>}
              </div>
            }
          >
            <div className="wf-tl-row" onClick={() => onOpen(c)}>
              <span className="wf-tl-label">{c.caseCode}</span>
              <div className="wf-tl-track">
                {ticks.map((t) => <span key={t} className="wf-tl-grid" style={{ left: `${pct(t)}%` }} />)}
                {mark < max && <span className="wf-tl-mark" style={{ left: `${pct(mark)}%` }} title="Mốc 3 tuần" />}
                <span className={`wf-tl-bar ${late ? "late" : ""}`} style={{ left: `${pct(s)}%`, width: `${Math.max(0.5, pct(Math.min(today, e)) - pct(s))}%` }} />
                {e > today && <span className="wf-tl-rest" style={{ left: `${pct(today)}%`, width: `${pct(e) - pct(today)}%` }} />}
                <span className="wf-tl-today" style={{ left: `${pct(today)}%` }} />
              </div>
              <span className={`wf-tl-age ${late ? "wf-due-late" : ""}`}>{c.ageDays} ngày</span>
            </div>
          </Tooltip>
        );
      })}
      <div className="wf-tl-legend">
        <span><i style={{ background: C_DONE }} />Đã chạy</span>
        {longOpenDays !== null && <span><i style={{ background: C_LATE }} />Đã chạy, quá 3 tuần</span>}
        <span><i className="rest" />Dự kiến còn lại</span>
        <span><i className="today" />Hôm nay</span>
        {longOpenDays !== null && <span><i className="mark" />Mốc 3 tuần</span>}
      </div>
    </div>
  );
}

/** Biểu đồ vòng: việc đang mở theo tình trạng hạn. */
function StatusDonut({ b }: { b: OverviewResult["breakdown"] }) {
  const parts = [
    { key: "ok", label: "Còn hạn", value: b.ok, color: C_OK },
    { key: "soon", label: "Tới hạn trong 24 giờ", value: b.soon, color: C_SOON },
    { key: "late", label: "Trễ dự kiến", value: b.late, color: C_LATE },
  ];
  const total = parts.reduce((s, p) => s + p.value, 0);
  const R = 42, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="wf-donut">
      <svg viewBox="0 0 110 110" width={120} height={120} role="img" aria-label="Việc đang mở theo tình trạng">
        <circle cx={55} cy={55} r={R} fill="none" stroke="#f2f4f7" strokeWidth={14} />
        {total > 0 &&
          parts.map((p) => {
            const len = (p.value / total) * C;
            const el = (
              <circle
                key={p.key}
                cx={55}
                cy={55}
                r={R}
                fill="none"
                stroke={p.color}
                strokeWidth={14}
                strokeDasharray={`${Math.max(0, len - (p.value && total > p.value ? 2 : 0))} ${C}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 55 55)"
              />
            );
            offset += len;
            return el;
          })}
        <text x={55} y={53} textAnchor="middle" fontSize={22} fontWeight={700} fill="#101828">{total}</text>
        <text x={55} y={69} textAnchor="middle" fontSize={10} fill="#667085">việc đang mở</text>
      </svg>
      <ul className="wf-donut-legend">
        {parts.map((p) => (
          <li key={p.key}>
            <i style={{ background: p.color }} />
            <span>{p.label}</span>
            <b>{p.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Thanh ngang: số việc đang mở theo bước (phần trễ tô cam). */
function StepBars({ rows }: { rows: OverviewResult["byStep"] }) {
  if (!rows.length) return <div className="wf-empty">Phòng không còn việc đang mở.</div>;
  const max = Math.max(...rows.map((r) => r.open));
  return (
    <div className="wf-hbars">
      {rows.slice(0, 6).map((r) => (
        <div className="wf-hbar" key={r.stepKey}>
          <span className="wf-hbar-label" title={r.title}>{r.title}</span>
          <span className="wf-hbar-track">
            <i style={{ width: `${((r.open - r.late) / max) * 100}%`, background: C_SOON }} />
            <i style={{ width: `${(r.late / max) * 100}%`, background: C_LATE }} />
          </span>
          <b>{r.open}</b>
        </div>
      ))}
    </div>
  );
}

/** Cột nhóm 8 tuần: việc xong và việc mới đến. */
function TrendColumns({ data }: { data: OverviewResult["trend"] }) {
  const [hover, setHover] = useState<number>();
  const W = 520, H = 170, L = 26, R = 6, T = 10, B = 22;
  const raw = Math.max(1, ...data.map((d) => Math.max(d.done, d.arrived)));
  const max = raw <= 4 ? 4 : Math.ceil(raw / 4) * 4;
  const band = (W - L - R) / data.length;
  const bw = Math.min(18, (band - 12) / 2);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const col = (x: number, v: number, color: string) => {
    if (!v) return null;
    const top = y(v), r = Math.min(3, H - B - top);
    return <path d={`M${x},${H - B} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${H - B} Z`} fill={color} />;
  };
  return (
    <div className="wf-chart" style={{ padding: "6px 12px 4px" }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: 170 }} role="img" aria-label="Xu hướng 8 tuần">
        {[0, max / 2, max].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#eef0f3" />
            <text x={L - 5} y={y(t) + 3.5} textAnchor="end">{t}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = L + band * i + band / 2;
          const last = i === data.length - 1;
          return (
            <g key={d.start} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(undefined)}>
              {hover === i && <rect x={L + band * i + 2} y={T} width={band - 4} height={H - T - B} rx={4} fill="#f2f4f7" />}
              {col(cx - bw - 1, d.done, C_DONE)}
              {col(cx + 1, d.arrived, C_NEW)}
              <text x={cx} y={H - 7} textAnchor="middle" style={last ? { fill: "#1677ff", fontWeight: 600 } : undefined}>
                {last ? "Tuần này" : fmtDate(d.start)}
              </text>
              <rect x={L + band * i} y={T} width={band} height={H - T} fill="transparent" />
            </g>
          );
        })}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#e6e8ec" />
      </svg>
      {hover !== undefined && data[hover] && (
        <div className="wf-tip" style={{ left: `${((L + (hover + 0.5) * band) / W) * 100}%`, top: 12 }}>
          <div style={{ fontWeight: 600 }}>Tuần từ {fmtDate(data[hover].start)}</div>
          <div><i style={{ background: C_DONE }} />Đã xong: {data[hover].done}</div>
          <div><i style={{ background: C_NEW }} />Việc mới đến: {data[hover].arrived}</div>
        </div>
      )}
    </div>
  );
}

/** Thời gian xử lý trung bình theo bước, vạch đứng = thời gian dự kiến của bước. */
function DurationBars({ rows }: { rows: OverviewResult["durations"] }) {
  // Bỏ bước xong gần như tức thì (thường là dữ liệu cũ ghi bù) để biểu đồ chỉ còn bước đáng xem.
  rows = rows.filter((r) => r.avgDays >= 0.1);
  if (!rows.length) return <div className="wf-empty">Chưa có việc xong trong 8 tuần qua.</div>;
  const max = Math.max(...rows.map((r) => Math.max(r.avgDays, r.expectedDays ?? 0)), 0.5);
  return (
    <div className="wf-hbars">
      {rows.slice(0, 6).map((r) => {
        const slow = r.expectedDays !== null && r.avgDays > r.expectedDays;
        return (
          <Tooltip key={r.stepKey} title={`${r.title}: trung bình ${r.avgDays} ngày trên ${r.count} việc${r.expectedDays !== null ? `, dự kiến ${r.expectedDays} ngày` : ""}`}>
            <div className="wf-hbar">
              <span className="wf-hbar-label">{r.title}</span>
              <span className="wf-hbar-track">
                <i style={{ width: `${(r.avgDays / max) * 100}%`, background: slow ? C_LATE : C_OK }} />
                {r.expectedDays !== null && <span className="wf-hbar-mark" style={{ left: `${(r.expectedDays / max) * 100}%` }} />}
              </span>
              <b className={slow ? "wf-due-late" : undefined}>{r.avgDays.toLocaleString("vi-VN")} ng</b>
            </div>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Đường nhỏ cho thẻ số: số việc xong 8 tuần. */
function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values), w = 72, h = 24;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 3 - (v / max) * (h - 6)}`);
  const last = pts[pts.length - 1].split(",");
  return (
    <svg width={w} height={h} aria-hidden>
      <polyline points={pts.join(" ")} fill="none" stroke={C_DONE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={3} fill={C_DONE} />
    </svg>
  );
}

// ============ Trang ============

/**
 * Tổng quan một phòng: nhìn tình hình bằng biểu đồ (khác màn "Việc của tôi" là danh sách để làm).
 * 4 con số → tiến độ hồ sơ theo thời gian + việc đang mở theo tình trạng → xu hướng + tốc độ xử lý.
 */
export default function WorkflowOverviewPage({ department }: { department?: WorkflowDepartmentKey }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useWorkflowOverview(department);
  const data = q.data;
  const [scope, setScope] = useState<"mine" | "all">("all");
  const [openCase, setOpenCase] = useState<{ flowCode: string; caseId: string }>();

  if (q.isLoading) return <div className="sales-orders-page" style={{ padding: 10 }}><Skeleton active /></div>;
  if (!data) {
    return (
      <div className="sales-orders-page" style={{ padding: 10 }}>
        <Empty description="Tài khoản chưa thuộc phòng nào có việc theo luồng." />
      </div>
    );
  }

  const k = data.kpis;
  const caseLabel = data.caseFlow?.label ?? "Mua kỳ hạn";
  const longOpenDays = data.caseFlow ? data.caseFlow.longOpenDays : LONG_OPEN_DAYS;
  const now = dayjs();
  const cases = data.cases.filter((c) => scope === "all" || c.hasMine);
  const doneTrend = data.trend.map((t) => t.done);
  const lastWeek = data.trend[data.trend.length - 2]?.done ?? 0;

  return (
    <div className="sales-orders-page wf-ov" style={{ padding: 10 }}>
      <div className="wf-ov-head">
        <div>
          <Typography.Title level={4} style={{ margin: 0 }}>
            {data.label} <span className="sales-orders-page-separator">/</span> Tổng quan
          </Typography.Title>
          <span className="wf-sub">{WEEKDAYS[now.day()]}, {now.format("DD/MM/YYYY")}</span>
        </div>
        <div className="wf-toolbar">
          <RefreshButton loading={q.isFetching} onClick={() => qc.invalidateQueries({ queryKey: workflowKeys.all })} />
          <Button size="small" type="primary" icon={<CheckSquareOutlined />} onClick={() => navigate("/my-tasks")}>
            Việc của tôi ({k.open})
          </Button>
        </div>
      </div>

      <div className="wf-ov-kpis">
        <div className="wf-ov-kpi">
          <span>Việc đang mở</span>
          <strong>{k.open}</strong>
        </div>
        <div className={`wf-ov-kpi ${k.late ? "is-warn" : ""}`}>
          <span>Trễ dự kiến</span>
          <strong>{k.late}</strong>
        </div>
        <div className="wf-ov-kpi wf-ov-kpi-spark">
          <div>
            <span>Xong tuần này</span>
            <strong>
              {k.doneWeek}
              <small> · tuần trước {lastWeek}</small>
            </strong>
          </div>
          <Spark values={doneTrend} />
        </div>
        <div className={`wf-ov-kpi ${k.longOpenCases ? "is-warn" : ""}`}>
          <span>{caseLabel} đang mở</span>
          <strong>
            {k.openCases}
            {k.longOpenCases > 0 && <small> · {k.longOpenCases} quá 3 tuần</small>}
          </strong>
        </div>
      </div>

      <div className="wf-ov-main">
        <div className="wf-ov-card">
          <div className="wf-ov-card-head">
            <b>Tiến độ {caseLabel.toLowerCase()}</b>
            <Segmented
              size="small"
              value={scope}
              onChange={(v) => setScope(v as "mine" | "all")}
              options={[
                { label: "Tất cả", value: "all" },
                { label: `Có việc của ${data.label}`, value: "mine" },
              ]}
            />
          </div>
          <CaseTimeline cases={cases} longOpenDays={longOpenDays} onOpen={(c) => setOpenCase({ flowCode: c.flowCode, caseId: c.caseId })} />
        </div>

        <div className="wf-ov-card">
          <div className="wf-ov-card-head">
            <b>Việc đang mở của {data.label}</b>
          </div>
          <StatusDonut b={data.breakdown} />
          <div className="wf-ov-sub-title">Theo bước</div>
          <StepBars rows={data.byStep} />
        </div>
      </div>

      <div className="wf-ov-pair">
        <div className="wf-ov-card">
          <div className="wf-ov-card-head">
            <b>Xu hướng 8 tuần</b>
            <span className="wf-legend">
              <span><i style={{ background: C_DONE }} />Đã xong</span>
              <span><i style={{ background: C_NEW }} />Việc mới đến</span>
            </span>
          </div>
          <TrendColumns data={data.trend} />
        </div>
        <div className="wf-ov-card">
          <div className="wf-ov-card-head">
            <b>Thời gian xử lý trung bình</b>
            <span className="wf-legend">
              <span><i style={{ background: C_OK }} />Kịp dự kiến</span>
              <span><i style={{ background: C_LATE }} />Chậm hơn dự kiến</span>
              <span><i className="mark" />Dự kiến</span>
            </span>
          </div>
          <DurationBars rows={data.durations} />
        </div>
      </div>

      <CaseDrawer flowCode={openCase?.flowCode} caseId={openCase?.caseId} myDepartments={[data.department]} onClose={() => setOpenCase(undefined)} />
    </div>
  );
}
