import { apiCall } from "../../shared/lib/api";
import type { ApiResponse } from "../../shared/lib/types";
import type { CaseDetail, MyTasksResult, OverviewResult, PerformanceResult, PeriodKind, WorkflowBadges } from "./types";

/** Phản hồi API có thể bọc trong { data } hoặc trả thẳng. */
const unwrap = <T,>(r: { data?: ApiResponse<T> | T }) => ((r.data as ApiResponse<T>)?.data ?? r.data) as T;

/** departments: chỉ xem các phòng này (theo khu vực làm việc đang chọn). */
export type PeriodQuery = { period: PeriodKind; date: string; departments?: string };

export const WorkflowApi = {
  myTasks: (query: PeriodQuery) =>
    apiCall<ApiResponse<MyTasksResult>>("workflow.myTasks", { query }).then(unwrap<MyTasksResult>),
  performance: (query: PeriodQuery) =>
    apiCall<ApiResponse<PerformanceResult>>("workflow.performance", { query }).then(unwrap<PerformanceResult>),
  overview: (department?: string) =>
    apiCall<ApiResponse<OverviewResult>>("workflow.overview", { query: { department } }).then(unwrap<OverviewResult>),
  badges: () => apiCall<ApiResponse<WorkflowBadges>>("workflow.badges").then(unwrap<WorkflowBadges>),
  caseDetail: (flowCode: string, caseId: string) =>
    apiCall<ApiResponse<CaseDetail>>("workflow.caseDetail", { params: { flowCode, caseId } }).then(unwrap<CaseDetail>),
  updateStatus: (id: string, status: "OPEN" | "IN_PROGRESS") =>
    apiCall<ApiResponse<unknown>>("workflow.updateStatus", { params: { id }, data: { status } }).then(unwrap<unknown>),
};
