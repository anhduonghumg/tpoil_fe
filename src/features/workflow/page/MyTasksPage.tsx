import React, { useEffect, useMemo, useState } from "react";
import { Button, Empty, Input, Segmented, Select, Skeleton, Typography } from "antd";
import { LeftOutlined, RightOutlined, SearchOutlined } from "@ant-design/icons";
import { useQueryClient } from "@tanstack/react-query";
import { Navigate, useLocation } from "react-router-dom";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { useMyTasks, workflowKeys } from "../hooks";
import { CURRENT_WORD, NEXT_WORD, PREV_WORD, WORKSPACE_DEPARTMENT, deptLabel, isCurrentPeriod, periodLabel, shiftAnchor, todayKey } from "../lib";
import { useDepartmentWorkspaceContext } from "../../workspaces/context";
import type { PeriodKind, WorkflowSection, WorkflowTaskRow } from "../types";
import { CaseDrawer } from "../ui/CaseDrawer";
import { PerformancePanel } from "../ui/PerformancePanel";
import { TASK_PAGE, TaskSectionTable } from "../ui/TaskSectionTable";
import "../../sales/sales.css";
import "../workflow.css";

const PERIOD_OPTIONS = [
  { label: "Ngày", value: "day" },
  { label: "Tuần", value: "week" },
  { label: "Tháng", value: "month" },
];

type Focus = "late" | "carried" | "projected";

/**
 * Việc của tôi: việc tự sinh từ các luồng nghiệp vụ, chia theo phòng.
 * Phòng mình ở trên, sau đó là việc ở phòng khác mà phòng mình đang chờ; hiệu suất ở cuối.
 * Việc chưa xong tự chuyển sang kỳ sau.
 */
export default function MyTasksPage() {
  const qc = useQueryClient();
  /* Vừa đăng nhập được đưa vào đây: tài khoản không thuộc phòng nào có việc theo luồng thì sang Tổng quan. */
  const landing = Boolean((useLocation().state as { landing?: boolean } | null)?.landing);
  const [period, setPeriod] = useState<PeriodKind>("week");
  const [date, setDate] = useState(todayKey());
  const [search, setSearch] = useState("");
  const [flow, setFlow] = useState<string>();
  /** Bấm chip tóm tắt để chỉ xem một nhóm việc (trễ / từ kỳ trước / dự kiến). */
  const [focus, setFocus] = useState<Focus>();
  /** Số dòng đang xem của từng khối (mã phòng → số dòng); không có thì 20. Máy chủ cắt trang theo đây. */
  const [limitState, setLimitState] = useState<{ key: string; map: Record<string, number> }>({ key: "", map: {} });
  /** Các khối đang bật hiện việc đã xong. */
  const [withDone, setWithDone] = useState<string[]>([]);
  const [openCase, setOpenCase] = useState<{ flowCode: string; caseId: string }>();
  // Đang ở khu Mua hàng thì phòng của bạn là Mua hàng, dù tài khoản thuộc nhiều phòng.
  const workspace = useDepartmentWorkspaceContext();
  const department = WORKSPACE_DEPARTMENT[workspace?.currentWorkspace.key ?? ""];
  // Gõ tìm kiếm thì đợi ngừng gõ một chút mới hỏi máy chủ.
  const [kw, setKw] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setKw(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  // Đổi bộ lọc / kỳ thì mỗi khối quay về 20 dòng đầu (số dòng đã xin gắn với bộ lọc lúc xin, không cần gọi lại máy chủ).
  const viewKey = [period, date, department, kw, flow, focus].join("|");
  const limits = limitState.key === viewKey ? limitState.map : {};
  const setLimits = (update: (v: Record<string, number>) => Record<string, number>) =>
    setLimitState({ key: viewKey, map: update(limits) });
  const q = useMyTasks({
    period,
    date,
    departments: department,
    limits: Object.entries(limits).map(([dep, n]) => `${dep}:${n}`).join(",") || undefined,
    withDone: withDone.join(",") || undefined,
    flow,
    focus,
    q: kw || undefined,
  });
  const data = q.data;

  /* Vừa đăng nhập mà khu vực đang chọn (lưu từ lần trước / mặc định khu đầu tiên) không phải phòng của mình
     thì chuyển sang khu của phòng mình, để tiêu đề và menu đúng việc đang làm. */
  const setWorkspaceKey = workspace?.setWorkspaceKey;
  const workspaceKeys = (workspace?.workspaces ?? []).map((item) => item.key).join(",");
  useEffect(() => {
    if (!landing || !setWorkspaceKey || !data?.departments.length) return;
    if (department && data.departments.includes(department)) return;
    const available = workspaceKeys.split(",");
    const target = available.find((key) => WORKSPACE_DEPARTMENT[key] && data.departments.includes(WORKSPACE_DEPARTMENT[key]));
    if (target) setWorkspaceKey(target, { stay: true });
  }, [landing, setWorkspaceKey, data?.departments, department, workspaceKeys]);

  /** Các luồng có việc trong kỳ (máy chủ trả về), để lọc khi danh sách dài. */
  const flowOptions = useMemo(() => (data?.flows ?? []).map((f) => ({ value: f.code, label: f.label })), [data]);
  const sections = data?.sections ?? [];
  const sectionProps = (sec: WorkflowSection) => ({
    section: sec,
    period,
    onOpenCase: (row: WorkflowTaskRow) => setOpenCase({ flowCode: row.flowCode, caseId: row.caseId }),
    limit: limits[sec.departmentKey] ?? TASK_PAGE,
    onLimit: (n: number) => setLimits((v) => ({ ...v, [sec.departmentKey]: n })),
    showDone: withDone.includes(sec.departmentKey),
    onToggleDone: () =>
      setWithDone((v) => (v.includes(sec.departmentKey) ? v.filter((d) => d !== sec.departmentKey) : [...v, sec.departmentKey])),
    loading: q.isFetching && q.isPlaceholderData,
  });
  const focusChip = (key: Focus, label: React.ReactNode, tone = "") => (
    <button
      type="button"
      className={`wf-chip wf-chip-btn ${tone} ${focus === key ? "is-active" : ""}`}
      title={focus === key ? "Bấm để bỏ lọc" : "Bấm để chỉ xem nhóm này"}
      onClick={() => setFocus((v) => (v === key ? undefined : key))}
    >
      {label}
    </button>
  );
  // Phòng chưa có việc nào trong kỳ (ví dụ chưa có luồng) thì ẩn, trừ khi chỉ có một phòng.
  const ownAll = sections.filter((s) => s.own);
  const hasAny = (sec: WorkflowSection) => sec.total + sec.counts.done > 0;
  const own = ownAll.length > 1 ? ownAll.filter(hasAny) : ownAll;
  const related = sections.filter((s) => !s.own && hasAny(s));
  const isCur = data ? isCurrentPeriod(data.period.start, data.period.end) : true;
  const s = data?.summary;

  return (
    <div className="sales-orders-page" style={{ padding: 10 }}>
      <div
        className="sales-orders-page-header"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 12, flexWrap: "wrap" }}
      >
        <Typography.Title level={4} style={{ margin: 0 }}>
          {department ? deptLabel(department) : "Công việc"} <span className="sales-orders-page-separator">/</span> Việc của tôi
        </Typography.Title>
        <div className="wf-toolbar">
          <Segmented
            size="small"
            value={period}
            options={PERIOD_OPTIONS}
            onChange={(v) => {
              setPeriod(v as PeriodKind);
              setDate(todayKey());
            }}
          />
          <span className="wf-period-nav">
            <Button size="small" icon={<LeftOutlined />} aria-label="Kỳ trước" onClick={() => setDate(shiftAnchor(date, period, -1))} />
            <strong>
              {data ? periodLabel(period, data.period.start, data.period.end) : "…"}
              {isCur && <span className="wf-current">{CURRENT_WORD[period]}</span>}
            </strong>
            <Button size="small" icon={<RightOutlined />} aria-label="Kỳ sau" onClick={() => setDate(shiftAnchor(date, period, 1))} />
          </span>
          {!isCur && (
            <Button size="small" onClick={() => setDate(todayKey())}>
              Về {CURRENT_WORD[period].toLowerCase()}
            </Button>
          )}
          {flowOptions.length > 1 && (
            <Select
              allowClear
              size="small"
              style={{ width: 150 }}
              placeholder="Tất cả luồng"
              value={flow}
              options={flowOptions}
              onChange={setFlow}
            />
          )}
          <Input
            allowClear
            size="small"
            style={{ width: 220 }}
            prefix={<SearchOutlined />}
            placeholder="Tìm việc, mã hồ sơ"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <RefreshButton loading={q.isFetching} onClick={() => qc.invalidateQueries({ queryKey: workflowKeys.all })} />
        </div>
      </div>

      {s && (
        <div className="wf-summary">
          <span className="wf-chip wf-chip-blue">{s.open} đang mở</span>
          {(s.late > 0 || focus === "late") && focusChip("late", `${s.late} trễ dự kiến`, "wf-chip-warn")}
          {(s.carriedIn > 0 || focus === "carried") && focusChip("carried", `${s.carriedIn} từ ${PREV_WORD[period]}`, "wf-chip-warn")}
          {(s.projected > 0 || focus === "projected") && focusChip("projected", `${s.projected} dự kiến tới lượt`)}
          <span className="wf-chip wf-chip-ok">{s.done} đã xong</span>
          {s.related > 0 && <span className="wf-chip">{s.related} việc phòng khác liên quan</span>}
          <span className="wf-summary-rule">↪ Việc chưa xong tự chuyển sang {NEXT_WORD[period]}</span>
        </div>
      )}

      {q.isLoading ? (
        <Skeleton active />
      ) : !data?.departments.length && landing ? (
        <Navigate to="/dashboard" replace />
      ) : !data?.departments.length ? (
        <Empty description="Tài khoản chưa thuộc phòng nào có việc theo luồng. Nhờ quản trị gắn bạn vào phòng ban." />
      ) : (
        <>
          {own.map((section) => (
            <TaskSectionTable key={section.departmentKey} {...sectionProps(section)} />
          ))}

          {related.length > 0 && <div className="wf-related-label">Việc ở bộ phận khác mà phòng bạn đang chờ</div>}
          {related.map((section) => (
            <TaskSectionTable key={section.departmentKey} {...sectionProps(section)} />
          ))}

          <PerformancePanel period={period} date={date} departments={department} />
        </>
      )}

      <CaseDrawer
        flowCode={openCase?.flowCode}
        caseId={openCase?.caseId}
        myDepartments={data?.departments ?? []}
        onClose={() => setOpenCase(undefined)}
      />
    </div>
  );
}
