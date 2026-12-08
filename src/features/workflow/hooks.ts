import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notifyApiError } from "../../shared/lib/notification";
import { WorkflowApi, type MyTasksQuery, type PeriodQuery } from "./api";

export const workflowKeys = {
  all: ["workflow"] as const,
  myTasks: (q: MyTasksQuery) => ["workflow", "my-tasks", q] as const,
  performance: (q: PeriodQuery) => ["workflow", "performance", q] as const,
  badges: ["workflow", "badges"] as const,
  overview: (department?: string) => ["workflow", "overview", department ?? ""] as const,
  caseDetail: (flowCode: string, caseId: string) => ["workflow", "case", flowCode, caseId] as const,
};

export function useMyTasks(q: MyTasksQuery) {
  return useQuery({
    queryKey: workflowKeys.myTasks(q),
    queryFn: () => WorkflowApi.myTasks(q),
    placeholderData: (prev) => prev,
    refetchInterval: 60_000,
  });
}

export function useWorkflowPerformance(q: PeriodQuery) {
  return useQuery({
    queryKey: workflowKeys.performance(q),
    queryFn: () => WorkflowApi.performance(q),
    placeholderData: (prev) => prev,
  });
}

/** Số việc đang mở của các phòng mình, hiện cạnh mục "Việc của tôi" trên menu. */
export function useWorkflowBadges({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: workflowKeys.badges,
    queryFn: WorkflowApi.badges,
    enabled,
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
}

export function useWorkflowCase(flowCode?: string, caseId?: string) {
  return useQuery({
    queryKey: workflowKeys.caseDetail(flowCode ?? "", caseId ?? ""),
    queryFn: () => WorkflowApi.caseDetail(flowCode!, caseId!),
    enabled: !!flowCode && !!caseId,
  });
}

export function useUpdateTaskStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: "OPEN" | "IN_PROGRESS" }) => WorkflowApi.updateStatus(id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: workflowKeys.all }),
    onError: (e) => notifyApiError(e, "Không đổi được trạng thái việc"),
  });
}

/** Tổng quan một phòng: số liệu, luồng theo trạm, hồ sơ đang chạy, việc sắp tới. */
export function useWorkflowOverview(department?: string) {
  return useQuery({
    queryKey: workflowKeys.overview(department),
    queryFn: () => WorkflowApi.overview(department),
    placeholderData: (prev) => prev,
    refetchInterval: 60_000,
  });
}
