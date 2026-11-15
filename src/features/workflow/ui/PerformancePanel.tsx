import React, { useRef, useState } from "react";
import { Button, Table } from "antd";
import { useWorkflowPerformance } from "../hooks";
import { PREV_WORD, NEXT_WORD, isCurrentPeriod, deptColor } from "../lib";
import type { PeriodKind, PerformanceResult } from "../types";

const S1 = "#2a78d6"; // Đã xong
const S2 = "#eb6834"; // Việc mới đến

function Delta({ cur, prev, unit = "%", invert = false }: { cur: number | null; prev: number | null; unit?: "%" | "điểm" | "ngày"; invert?: boolean }) {
  if (cur === null || prev === null) return <span className="wf-delta wf-delta-flat">—</span>;
  const diff = unit === "%" ? (prev ? ((cur - prev) / prev) * 100 : cur ? 100 : 0) : cur - prev;
  if (Math.abs(diff) < (unit === "ngày" ? 0.05 : 0.5)) return <span className="wf-delta wf-delta-flat">=</span>;
  const good = invert ? diff < 0 : diff > 0;
  const value = unit === "ngày" ? Math.abs(diff).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) : Math.round(Math.abs(diff));
  return (
    <span className={`wf-delta ${good ? "wf-delta-up" : "wf-delta-down"}`}>
      {diff > 0 ? "▲" : "▼"} {value}
      {unit === "%" ? "%" : ` ${unit}`}
    </span>
  );
}

/** Biểu đồ cột nhóm: việc đã xong và việc mới đến theo ngày (hoặc theo tuần khi xem tháng). */
function BarChart({ data }: { data: PerformanceResult["chart"] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ i: number; x: number; y: number } | null>(null);
  const W = 600, H = 160, L = 26, R = 6, T = 8, B = 22;
  const rawMax = Math.max(1, ...data.map((b) => Math.max(b.done, b.arrived)));
  // Đỉnh trục chia hết cho 4 để vạch giữa luôn là số nguyên.
  const max = rawMax <= 4 ? 4 : Math.ceil(rawMax / 4) * 4;
  const band = (W - L - R) / Math.max(1, data.length);
  const bw = Math.min(18, (band - 14) / 2);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const bar = (x: number, v: number, color: string) => {
    if (!v) return null;
    const top = y(v), r = Math.min(3, H - B - top);
    return <path d={`M${x},${H - B} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${H - B} Z`} fill={color} />;
  };
  const now = Date.now();
  return (
    <div className="wf-chart" ref={wrap} onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Việc đã xong và việc mới đến">
        {[0, max / 2, max].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#eef0f3" />
            <text x={L - 5} y={y(t) + 3.5} textAnchor="end">{t}</text>
          </g>
        ))}
        {data.map((b, i) => {
          const cx = L + band * i + band / 2;
          const start = new Date(b.start).getTime();
          const today = start <= now && now < start + 24 * 3_600_000;
          return (
            <g key={b.start}>
              {today && <rect x={L + band * i + 2} y={T} width={band - 4} height={H - T - B} rx={4} fill="#eef4ff" />}
              {bar(cx - bw - 1, b.done, S1)}
              {bar(cx + 1, b.arrived, S2)}
              <text x={cx} y={H - 7} textAnchor="middle" style={today ? { fill: "#1677ff", fontWeight: 600 } : undefined}>{b.label}</text>
              <rect
                x={L + band * i}
                y={T}
                width={band}
                height={H - T}
                fill="transparent"
                onMouseEnter={() => {
                  const w = wrap.current?.clientWidth ?? W;
                  setTip({ i, x: 10 + ((cx / W) * (w - 20)), y: 6 + (y(Math.max(b.done, b.arrived)) / H) * 160 });
                }}
              />
            </g>
          );
        })}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="#e6e8ec" />
      </svg>
      {tip && data[tip.i] && (
        <div className="wf-tip" style={{ left: tip.x, top: tip.y }}>
          <div style={{ fontWeight: 600 }}>{data[tip.i].label}</div>
          <div><i style={{ background: S1 }} />Đã xong: {data[tip.i].done}</div>
          <div><i style={{ background: S2 }} />Việc mới đến: {data[tip.i].arrived}</div>
        </div>
      )}
    </div>
  );
}

/** Hiệu suất của phòng trong kỳ đang xem, so với kỳ trước. Nằm dưới danh sách việc. */
export function PerformancePanel({ period, date, departments }: { period: PeriodKind; date: string; departments?: string }) {
  const q = useWorkflowPerformance({ period, date, departments });
  const [showTable, setShowTable] = useState(false);
  const data = q.data;
  if (!data) return null;
  const { current: c, previous: p } = data;
  const prevWord = PREV_WORD[period];
  const isCur = isCurrentPeriod(data.period.start, data.period.end);
  const isPast = new Date(data.period.end).getTime() <= Date.now();

  return (
    <>
      <div className="wf-perf-title">
        <h5>Hiệu suất</h5>
        <span>so với {prevWord}</span>
      </div>
      <div className="wf-kpis">
        <div className="wf-kpi">
          <div className="wf-kpi-label">Việc trong kỳ</div>
          <div className="wf-kpi-value">{c.total}</div>
          <div className="wf-kpi-foot"><Delta cur={c.total} prev={p.total} /> so với {prevWord}</div>
        </div>
        <div className="wf-kpi">
          <div className="wf-kpi-label">Đã hoàn thành</div>
          <div className="wf-kpi-value">{c.done}<small> / {c.total}</small></div>
          <div className="wf-kpi-foot"><Delta cur={c.done} prev={p.done} /> so với {prevWord}</div>
        </div>
        <div className="wf-kpi">
          <div className="wf-kpi-label">Đúng dự kiến</div>
          <div className="wf-kpi-value">{c.onTimePct === null ? "—" : `${c.onTimePct}%`}</div>
          <div className="wf-kpi-foot"><Delta cur={c.onTimePct} prev={p.onTimePct} unit="điểm" /> so với {prevWord}</div>
        </div>
        <div className="wf-kpi">
          <div className="wf-kpi-label">{isPast ? `Chuyển sang ${NEXT_WORD[period]}` : `Chuyển từ ${prevWord}`}</div>
          <div className="wf-kpi-value">{isPast ? c.carriedOut : c.carriedIn}</div>
          <div className="wf-kpi-foot">{isCur ? `${c.late} việc đang trễ dự kiến` : isPast ? "việc không xong trong kỳ" : "dự kiến"}</div>
        </div>
        <div className="wf-kpi">
          <div className="wf-kpi-label">Thời gian xử lý TB</div>
          <div className="wf-kpi-value">{c.avgDays === null ? "—" : c.avgDays.toLocaleString("vi-VN")}<small> ngày</small></div>
          <div className="wf-kpi-foot"><Delta cur={c.avgDays} prev={p.avgDays} unit="ngày" invert /> so với {prevWord}</div>
        </div>
      </div>

      <div className="wf-perf-grid">
        <div className="wf-card">
          <div className="wf-card-head">
            <b>Đã xong và việc mới đến</b>
            <span className="wf-legend">
              <span><i style={{ background: S1 }} />Đã xong</span>
              <span><i style={{ background: S2 }} />Việc mới đến</span>
              <Button type="link" size="small" style={{ padding: 0, height: "auto" }} onClick={() => setShowTable((v) => !v)}>
                {showTable ? "Ẩn số" : "Xem số"}
              </Button>
            </span>
          </div>
          <BarChart data={data.chart} />
          {showTable && (
            <Table
              className="data-grid"
              size="small"
              pagination={false}
              rowKey="start"
              dataSource={data.chart}
              columns={[
                { title: period === "month" ? "Tuần" : "Ngày", dataIndex: "label" },
                { title: "Đã xong", dataIndex: "done", align: "right" },
                { title: "Việc mới đến", dataIndex: "arrived", align: "right" },
              ]}
            />
          )}
        </div>
        <div className="wf-card">
          <div className="wf-card-head"><b>Theo phòng</b><span>{data.byDepartment.length} phòng</span></div>
          <Table
            className="data-grid"
            size="small"
            pagination={false}
            rowKey="departmentKey"
            dataSource={data.byDepartment}
            columns={[
              {
                title: "Phòng",
                key: "dept",
                render: (_, r) => (
                  <span>
                    <span className="wf-dept-dot" style={{ background: deptColor(r.departmentKey) }} />
                    {r.label}
                  </span>
                ),
              },
              { title: "Đang mở", dataIndex: "open", width: 76, align: "right" },
              { title: "Xong", dataIndex: "done", width: 60, align: "right" },
              { title: "Đúng dự kiến", key: "ontime", width: 96, align: "right", render: (_, r) => (r.onTimePct === null ? "—" : `${r.onTimePct}%`) },
            ]}
          />
        </div>
      </div>
    </>
  );
}
