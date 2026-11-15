export type WorkflowDepartmentKey = "PURCHASE" | "BANKING" | "OPERATIONS" | "WAREHOUSE" | "ACCOUNTING" | "EXECUTIVE";
export type PeriodKind = "day" | "week" | "month";
export type WorkflowTaskStatus = "OPEN" | "IN_PROGRESS" | "DONE" | "CANCELLED" | "PROJECTED";

export type WorkflowTaskRow = {
  id: string | null;
  kind: "open" | "done" | "projected";
  flowCode: string;
  flowLabel: string;
  caseId: string;
  caseCode: string;
  stepKey: string;
  track: string;
  departmentKey: WorkflowDepartmentKey;
  title: string;
  detail: string | null;
  note: string | null;
  status: WorkflowTaskStatus;
  availableAt: string;
  expectedAt: string;
  doneAt: string | null;
  /** Chưa xong từ kỳ trước chuyển sang. */
  carried: boolean;
  /** Kỳ đã qua: không xong trong kỳ, đã chuyển sang kỳ sau. */
  carriedOut: boolean;
  action: { label: string; path: string } | null;
  waitingOn: { stepKey: string; departmentKey: WorkflowDepartmentKey; label: string }[];
};

export type WorkflowSection = {
  departmentKey: WorkflowDepartmentKey;
  label: string;
  /** true: phòng của mình; false: phòng khác mà phòng mình đang chờ. */
  own: boolean;
  tasks: WorkflowTaskRow[];
};

export type MyTasksResult = {
  period: { kind: PeriodKind; start: string; end: string };
  departments: WorkflowDepartmentKey[];
  summary: { open: number; late: number; carriedIn: number; done: number; projected: number; related: number };
  sections: WorkflowSection[];
};

export type PeriodStats = {
  total: number;
  done: number;
  onTimePct: number | null;
  avgDays: number | null;
  carriedIn: number;
  carriedOut: number;
  late: number;
};

export type PerformanceResult = {
  period: { kind: PeriodKind; start: string; end: string };
  current: PeriodStats;
  previous: PeriodStats;
  trend: { start: string; done: number; onTimePct: number | null }[];
  chart: { label: string; start: string; done: number; arrived: number }[];
  byDepartment: { departmentKey: WorkflowDepartmentKey; label: string; open: number; done: number; onTimePct: number | null }[];
};

export type CaseStep = {
  stepKey: string;
  label: string;
  title: string;
  departmentKey: WorkflowDepartmentKey;
  state: "DONE" | "OPEN" | "BLOCKED";
  taskId: string | null;
  status: WorkflowTaskStatus | null;
  availableAt: string | null;
  expectedAt: string | null;
  doneAt: string | null;
  note: string | null;
  action: { label: string; path: string } | null;
  waitingOn: string[];
};

export type CaseDetail = {
  flowCode: string;
  flowLabel: string;
  caseId: string;
  caseCode: string;
  title: string | null;
  detail: string | null;
  openedAt: string;
  completedAt: string | null;
  cancelledAt: string | null;
  projectedEndAt: string | null;
  ageDays: number;
  tracks: { track: "DOC" | "MONEY" | "SHIP" | "GOODS"; steps: CaseStep[] }[];
  log: { at: string; type: string; stepKey: string; title: string; departmentKey: WorkflowDepartmentKey; note: string | null }[];
};

export type WorkflowBadges = { total: number; byDepartment: Partial<Record<WorkflowDepartmentKey, number>> };

export type OverviewResult = {
  department: WorkflowDepartmentKey;
  label: string;
  kpis: {
    open: number;
    late: number;
    newToday: number;
    doneToday: number;
    doneWeek: number;
    onTimeWeekPct: number | null;
    openCases: number;
    longOpenCases: number;
  };
  stations: { key: string; label: string; departments: WorkflowDepartmentKey[]; open: number; late: number; maxWaitDays: number; mine: boolean }[];
  cases: {
    flowCode: string;
    caseId: string;
    caseCode: string;
    detail: string | null;
    openedAt: string;
    ageDays: number;
    projectedEndAt: string | null;
    steps: { done: number; total: number };
    current: { stepKey: string; title: string; departmentKey: WorkflowDepartmentKey; expectedAt: string; late: boolean }[];
    hasMine: boolean;
  }[];
  todo: WorkflowTaskRow[];
  upcoming: { flowCode: string; caseId: string; caseCode: string; title: string; availableAt: string; waitingOn: { label: string; departmentKey: WorkflowDepartmentKey }[] }[];
  activity: { at: string; type: string; title: string; departmentKey: WorkflowDepartmentKey; caseId: string; flowCode: string; caseCode: string }[];
  trend: { start: string; done: number; arrived: number }[];
  breakdown: { ok: number; soon: number; late: number };
  byStep: { stepKey: string; title: string; open: number; late: number }[];
  durations: { stepKey: string; title: string; count: number; avgDays: number; expectedDays: number | null }[];
};
