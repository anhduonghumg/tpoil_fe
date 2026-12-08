import React, { useState } from "react";
import { Button, Table, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useNavigate } from "react-router-dom";
import { useUpdateTaskStatus } from "../hooks";
import { deptColor, deptLabel, fmtDate, fmtDateTime, NEXT_WORD, PREV_WORD, priorityOf, relativeDue } from "../lib";
import type { PeriodKind, WorkflowSection, WorkflowTaskRow } from "../types";

type Props = {
  section: WorkflowSection;
  period: PeriodKind;
  onOpenCase: (row: WorkflowTaskRow) => void;
  /** Số dòng đang xin máy chủ cho khối này. */
  limit: number;
  onLimit: (limit: number) => void;
  showDone: boolean;
  onToggleDone: () => void;
  /** Đang tải thêm dòng. */
  loading?: boolean;
};

/** Mỗi khối hiện trước chừng này dòng, bấm "Hiện thêm" để xin máy chủ thêm (việc tới hạn sớm nhất đã xếp lên đầu). */
export const TASK_PAGE = 20;

/**
 * Một khối việc của một phòng. Việc đang mở trước, việc dự kiến sau, việc đã xong ẩn sau nút.
 * Máy chủ chỉ trả các dòng đầu; số đếm và tổng lấy từ máy chủ.
 */
export function TaskSectionTable({ section, period, onOpenCase, limit, onLimit, showDone, onToggleDone, loading }: Props) {
  const navigate = useNavigate();
  const updateStatus = useUpdateTaskStatus();
  const [closed, setClosed] = useState(false);

  const now = Date.now();
  const { late, carried, projected, done: doneCount, open: openCount } = section.counts;
  const rows = section.tasks;
  const hidden = section.total - rows.length;
  /** Còn ẩn bớt bao nhiêu thì "Hiện tất cả" (giới hạn máy chủ 500 dòng mỗi khối). */
  const showAll = () => onLimit(Math.min(section.total, 500));

  const columns: ColumnsType<WorkflowTaskRow> = [
      {
        // Không đặt độ rộng: cột này nhận phần còn lại của bảng, các cột khác cố định.
        title: "Công việc",
        key: "title",
        render: (_, row) => {
          const tags = [
            row.carried && row.kind !== "done" ? <span key="c" className="wf-tag wf-tag-carry">↪ Từ {PREV_WORD[period]}</span> : null,
            row.carriedOut ? (
              <span key="o" className="wf-tag wf-tag-out">
                {row.kind === "done" ? `Chuyển ${NEXT_WORD[period]}, xong ${fmtDate(row.doneAt)}` : `Chưa xong → ${NEXT_WORD[period]}`}
              </span>
            ) : null,
            row.note ? <span key="n" className="wf-tag wf-tag-note">{row.note}</span> : null,
          ].filter(Boolean);
          const sub = [row.caseCode, row.detail].filter(Boolean).join(" · ");
          return (
            <Tooltip title={[row.title, sub, row.note].filter(Boolean).join("\n")} mouseEnterDelay={0.6}>
              <div className="wf-stack">
                <div style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                  <b>{row.title}</b>
                </div>
                <div className="wf-sub">
                  {tags}
                  {sub}
                </div>
              </div>
            </Tooltip>
          );
        },
      },
      {
        title: "Luồng",
        key: "flow",
        width: 84,
        render: (_, row) => <span className="wf-flow">{row.flowLabel}</span>,
      },
      {
        // Bảng xếp việc mới nhận lên đầu; cột này cho thấy thứ tự đó.
        title: "Nhận lúc",
        key: "availableAt",
        width: 96,
        render: (_, row) =>
          row.kind === "projected" ? <span className="sales-grid-empty">—</span> : <span>{fmtDateTime(row.availableAt)}</span>,
      },
      {
        title: "Ưu tiên",
        key: "priority",
        width: 78,
        render: (_, row) => {
          const p = priorityOf(row, now);
          return p ? <span className={`wf-pill wf-pill-${p.key}`}>{p.label}</span> : <span className="sales-grid-empty">—</span>;
        },
      },
      {
        title: "Dự kiến xong",
        key: "due",
        width: 116,
        render: (_, row) => {
          if (row.kind === "done") {
            const onTime = row.doneAt && row.doneAt <= row.expectedAt;
            return (
              <div className="wf-due">
                <div>{fmtDateTime(row.expectedAt)}</div>
                <div className="wf-sub">{onTime ? "đúng dự kiến" : "xong muộn"}</div>
              </div>
            );
          }
          const r = relativeDue(row.expectedAt, now);
          return (
            <div className="wf-due">
              <div>{fmtDateTime(row.expectedAt)}</div>
              <div className={r.tone === "late" ? "wf-due-late" : r.tone === "soon" ? "wf-due-soon" : "wf-sub"} style={{ fontSize: 11 }}>
                {row.kind === "projected" ? "dự kiến · " : ""}
                {r.text}
              </div>
            </div>
          );
        },
      },
      {
        title: "Trạng thái",
        key: "status",
        width: 150,
        render: (_, row) => {
          if (row.kind === "done") return <span className="wf-pill wf-pill-done">Xong {fmtDate(row.doneAt)}</span>;
          if (row.kind === "projected") {
            const by = [...new Set(row.waitingOn.map((w) => deptLabel(w.departmentKey)))].join(", ");
            return (
              <Tooltip title={row.waitingOn.map((w) => `${deptLabel(w.departmentKey)}: ${w.label}`).join("\n")}>
                <span className="wf-pill wf-pill-wait">Chờ {by || "bước trước"}</span>
              </Tooltip>
            );
          }
          const doing = row.status === "IN_PROGRESS";
          if (!section.own || !row.id) return <span className={`wf-pill ${doing ? "wf-pill-doing" : "wf-pill-todo"}`}>{doing ? "Đang làm" : "Chưa làm"}</span>;
          return (
            <Tooltip title={doing ? "Bấm để chuyển về Chưa làm" : "Bấm để đánh dấu Đang làm"}>
              <button
                type="button"
                className={`wf-pill ${doing ? "wf-pill-doing" : "wf-pill-todo"}`}
                onClick={(e) => {
                  e.stopPropagation();
                  updateStatus.mutate({ id: row.id!, status: doing ? "OPEN" : "IN_PROGRESS" });
                }}
              >
                {doing ? "Đang làm" : "Chưa làm"} ▾
              </button>
            </Tooltip>
          );
        },
      },
      {
        title: "",
        key: "action",
        width: 140,
        align: "right",
        render: (_, row) => {
          if (row.kind !== "open") return null;
          if (section.own && row.action) {
            return (
              <Button
                size="small"
                type="primary"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(row.action!.path);
                }}
              >
                {row.action.label} →
              </Button>
            );
          }
          return (
            <Button
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                onOpenCase(row);
              }}
            >
              Xem hồ sơ
            </Button>
          );
        },
      },
  ];
  /** Bề ngang tối thiểu: cột Công việc tối thiểu 340px + các cột cố định. */
  const gridWidth = 340 + columns.reduce((sum, c) => sum + (Number(c.width) || 0), 0);

  return (
    <section className={`wf-section ${closed ? "is-closed" : ""}`}>
      <button type="button" className="wf-section-head" onClick={() => setClosed((v) => !v)} aria-expanded={!closed}>
        <span className="wf-section-caret">▼</span>
        <span className="wf-section-swatch" style={{ background: deptColor(section.departmentKey) }} />
        <span>
          <span className="wf-section-name">{section.label}</span>{" "}
          <span className="wf-section-sub">{section.own ? "· việc của phòng bạn" : "· phòng bạn đang chờ việc này"}</span>
        </span>
        <span className="wf-section-count">{openCount}</span>
        <span className="wf-section-chips">
          {late ? <span className="wf-chip wf-chip-warn">{late} trễ dự kiến</span> : null}
          {carried ? <span className="wf-chip wf-chip-warn">{carried} từ {PREV_WORD[period]}</span> : null}
          {projected ? <span className="wf-chip">{projected} dự kiến tới lượt</span> : null}
          <span className="wf-chip wf-chip-ok">{doneCount} đã xong</span>
        </span>
      </button>
      <div className="wf-section-body">
        <Table<WorkflowTaskRow>
          className="data-grid wf-grid"
          size="small"
          rowKey={(row) => row.id ?? `${row.caseId}:${row.stepKey}`}
          columns={columns}
          dataSource={rows}
          pagination={false}
          tableLayout="fixed"
          scroll={{ x: gridWidth }}
          rowClassName={(row) => (row.kind === "done" ? "wf-row-done" : row.kind === "projected" ? "wf-row-projected" : "")}
          onRow={(row) => ({ onClick: () => onOpenCase(row), style: { cursor: "pointer" } })}
          locale={{ emptyText: "Không có việc trong kỳ này" }}
        />
        {(hidden > 0 || limit > TASK_PAGE || doneCount > 0) && (
          <div className="wf-done-toggle">
            {hidden > 0 && (
              <>
                <span className="wf-sub">
                  Đang hiện {rows.length}/{section.total}
                </span>
                <Button type="link" size="small" loading={loading} onClick={() => onLimit(limit + TASK_PAGE)}>
                  Hiện thêm {Math.min(TASK_PAGE, hidden)}
                </Button>
                {hidden > TASK_PAGE && (
                  <Button type="link" size="small" style={{ padding: 0 }} disabled={loading} onClick={showAll}>
                    Hiện tất cả
                  </Button>
                )}
              </>
            )}
            {hidden === 0 && limit > TASK_PAGE && section.total > TASK_PAGE && (
              <Button type="link" size="small" style={{ padding: 0 }} onClick={() => onLimit(TASK_PAGE)}>
                ▴ Thu gọn
              </Button>
            )}
            {doneCount > 0 && (
              <Button
                type="link"
                size="small"
                style={{ padding: 0, marginLeft: "auto" }}
                onClick={() => {
                  // Bật việc đã xong thì xin đủ dòng để thấy ngay, không bị phần "hiện thêm" che mất.
                  if (!showDone) onLimit(Math.max(limit, openCount + projected + TASK_PAGE));
                  onToggleDone();
                }}
              >
                {showDone ? "▾ Ẩn" : "▸ Hiện"} {doneCount} việc đã xong trong kỳ
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
