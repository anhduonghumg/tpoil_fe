import React from "react";
import { Button, Drawer, Skeleton } from "antd";
import { useNavigate } from "react-router-dom";
import { useWorkflowCase } from "../hooks";
import { deptColor, deptLabel, fmtDate, fmtDateTime, longOpen, relativeDue } from "../lib";
import type { WorkflowDepartmentKey } from "../types";

const TRACK_LABELS = { DOC: "Hồ sơ", MONEY: "Tiền", SHIP: "Tàu", GOODS: "Hàng" } as const;
/** Màn đầy đủ của từng luồng. */
const CASE_PATHS: Record<string, (caseId: string) => string> = {
  TERM_PURCHASE: (caseId) => `/purchase-terms/${caseId}`,
  COMMERCIAL_LOT: (caseId) => `/commercial-purchases/lots/${caseId}`,
  COMMERCIAL_RETAIL: (caseId) => `/purchase-orders/${caseId}`,
  SALES_ORDER: (caseId) => `/sales/orders/${caseId}`,
  SALES_WITHDRAWAL: () => "/sales/withdrawals",
};
const EVENT_LABELS: Record<string, string> = {
  CREATED: "tới lượt",
  DONE: "xong",
  STARTED: "bắt đầu làm",
  PAUSED: "tạm dừng",
  REOPENED: "phải làm lại",
  CANCELLED: "hủy",
};

/** Ngăn kéo hồ sơ: 4 nhánh song song, việc đang mở (ai đang giữ), nhật ký. */
export function CaseDrawer({
  flowCode,
  caseId,
  myDepartments,
  onClose,
}: {
  flowCode?: string;
  caseId?: string;
  myDepartments: WorkflowDepartmentKey[];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const q = useWorkflowCase(flowCode, caseId);
  const c = q.data;
  const openSteps = c?.tracks.flatMap((t) => t.steps).filter((s) => s.state === "OPEN") ?? [];

  return (
    <Drawer
      open={!!caseId}
      onClose={onClose}
      width={560}
      title={c ? `${c.flowLabel} ${c.caseCode}` : "Hồ sơ"}
      extra={
        c && CASE_PATHS[c.flowCode] ? (
          <Button size="small" onClick={() => navigate(CASE_PATHS[c.flowCode](c.caseId))}>
            Mở hồ sơ đầy đủ
          </Button>
        ) : null
      }
      styles={{ body: { paddingTop: 10 } }}
    >
      {!c ? (
        <Skeleton active />
      ) : (
        <>
          <div style={{ fontSize: 12, marginBottom: 4 }}>{c.detail}</div>
          <div className="wf-case-meta">
            <span>Mở {c.ageDays} ngày</span>
            {!c.completedAt && longOpen(c.flowCode, c.ageDays) && <span className="wf-late-tag">Quá 3 tuần</span>}
            {c.completedAt ? <span>· Hoàn tất {fmtDate(c.completedAt)}</span> : c.projectedEndAt ? <span>· Dự kiến xong {fmtDate(c.projectedEndAt)}</span> : null}
            {c.cancelledAt && <span>· Đã hủy</span>}
          </div>

          <div className="wf-sec-title">Các nhánh song song</div>
          {c.tracks.map((track) => (
            <div className="wf-track" key={track.track}>
              <span className="wf-track-label">{TRACK_LABELS[track.track]}</span>
              <div className="wf-steps">
                {track.steps.map((s) => (
                  <span
                    key={s.stepKey}
                    className={`wf-step ${s.state === "DONE" ? "wf-step-done" : s.state === "OPEN" ? "wf-step-open" : ""}`}
                    title={s.title}
                  >
                    {s.state === "DONE" ? "✓" : s.state === "OPEN" ? "●" : "○"} {s.label}
                    <small>
                      {s.state === "DONE" ? fmtDate(s.doneAt) : `${deptLabel(s.departmentKey)}${s.expectedAt ? " · ~" + fmtDate(s.expectedAt) : ""}`}
                    </small>
                  </span>
                ))}
              </div>
            </div>
          ))}

          <div className="wf-sec-title">Việc đang mở ({openSteps.length})</div>
          {openSteps.length === 0 && <div style={{ fontSize: 12, color: "#667085" }}>Không còn việc nào đang mở.</div>}
          {openSteps.map((s) => {
            const mine = myDepartments.includes(s.departmentKey);
            const due = s.expectedAt ? relativeDue(s.expectedAt) : null;
            return (
              <div className="wf-task-line" key={s.stepKey}>
                <span className="wf-dept-dot" style={{ background: deptColor(s.departmentKey) }} />
                <div>
                  <div style={{ fontWeight: 600 }}>{s.title}</div>
                  <div className="wf-sub">
                    {deptLabel(s.departmentKey)}
                    {s.expectedAt ? ` · dự kiến ${fmtDateTime(s.expectedAt)}` : ""}
                    {due ? <span className={due.tone === "late" ? "wf-due-late" : undefined}> ({due.text})</span> : null}
                    {s.note ? ` · ${s.note}` : ""}
                  </div>
                </div>
                {mine && s.action ? (
                  <Button size="small" type="primary" onClick={() => navigate(s.action!.path)}>
                    {s.action.label} →
                  </Button>
                ) : (
                  <span style={{ fontSize: 11.5, color: "#667085" }}>Việc của {deptLabel(s.departmentKey)}</span>
                )}
              </div>
            );
          })}

          <div className="wf-sec-title">Nhật ký</div>
          <ul className="wf-log">
            {c.log.slice(0, 40).map((l, i) => (
              <li key={i}>
                <span style={{ color: "#667085" }}>{fmtDateTime(l.at)}</span>
                <span>
                  <span className="wf-dept-dot" style={{ background: deptColor(l.departmentKey) }} />
                  {deptLabel(l.departmentKey)}: {l.title} {EVENT_LABELS[l.type] ?? l.type.toLowerCase()}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Drawer>
  );
}
