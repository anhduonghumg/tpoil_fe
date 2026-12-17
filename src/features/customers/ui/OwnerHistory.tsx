import { Button, Input, Modal, Segmented, Table, Tag, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { http } from "../../../shared/lib/http";
import { extractApiError } from "../../../shared/lib/httpError";
import { notify } from "../../../shared/lib/notification";
import { useCan } from "../../../shared/authz/useCan";

export type OwnerRole = "SALES" | "ACCOUNTING" | "DOCUMENT" | "LEGAL" | "MANAGER";

type OwnerChange = {
  id: string;
  role: OwnerRole;
  employeeName: string | null;
  previousEmployeeName: string | null;
  effectiveFrom: string;
  source: "CREATE" | "EDIT" | "IMPORT" | "BACKFILL";
  changedBy: string | null;
  createdAt: string;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
};

const ROLE: Record<OwnerRole, string> = { SALES: "Kinh doanh", ACCOUNTING: "Kế toán", DOCUMENT: "Chứng từ", LEGAL: "Pháp chế", MANAGER: "Người quản lý" };
const SOURCE: Record<OwnerChange["source"], string> = { CREATE: "Tạo khách", EDIT: "Sửa hồ sơ", IMPORT: "Nhập Excel", BACKFILL: "Mốc ban đầu" };

/**
 * Popup lịch sử người phụ trách khách theo ngày áp dụng — mở từ biểu tượng cạnh từng ô phụ trách, xem đúng vai trò đó
 * (chuyển sang vai trò khác ngay trong popup). Các màn tính theo thời điểm (VD Theo dõi chứng từ) tra người phụ trách
 * của tháng cũ từ lịch sử này.
 */
export function OwnerHistoryModal({
  customerId,
  role,
  onRoleChange,
  onClose,
  customerLabel,
}: {
  customerId: string;
  /** VD mã khách — hiện trên tiêu đề khi mở từ danh sách. */
  customerLabel?: string;
  role: OwnerRole | null;
  onRoleChange: (role: OwnerRole) => void;
  onClose: () => void;
}) {
  const history = useQuery({
    queryKey: ["customers", customerId, "owner-history"],
    queryFn: () => http.get<{ data: OwnerChange[] }>(`/customers/${customerId}/owner-history`).then((r) => r.data.data),
    enabled: !!role,
  });
  const { can } = useCan();
  const client = useQueryClient();
  const cancel = useMutation({
    mutationFn: (payload: { changeId: string; reason: string }) =>
      http.post(`/customers/${customerId}/owner-history/${payload.changeId}/cancel`, { reason: payload.reason }),
    onSuccess: () => {
      notify.success("Đã hủy dòng nhập nhầm");
      // Người phụ trách hiện tại có thể vừa trả về người trước: tải lại hồ sơ khách + lịch sử.
      void client.invalidateQueries({ queryKey: ["customers"] });
    },
    onError: (error) => notify.error(extractApiError(error).message || "Không hủy được"),
  });
  const askCancel = (row: OwnerChange) => {
    let reason = "";
    Modal.confirm({
      title: "Hủy dòng nhập nhầm?",
      content: (
        <div>
          <Typography.Paragraph style={{ fontSize: 12, marginBottom: 6 }}>
            {ROLE[row.role]}: {row.previousEmployeeName ?? "—"} → {row.employeeName ?? "(bỏ trống)"}, áp dụng từ {dayjs(row.effectiveFrom).format("DD/MM/YYYY")}.
            Dòng vẫn giữ lại để tra cứu nhưng không còn được tính; nếu là dòng mới nhất, người phụ trách hiện tại trả về người trước đó.
          </Typography.Paragraph>
          <Input.TextArea rows={2} placeholder="Lý do (bắt buộc), VD: chọn nhầm người" onChange={(event) => (reason = event.target.value)} />
        </div>
      ),
      okText: "Hủy dòng",
      okButtonProps: { danger: true },
      cancelText: "Đóng",
      onOk: () => {
        if (!reason.trim()) {
          notify.error("Ghi lý do hủy");
          return Promise.reject();
        }
        return cancel.mutateAsync({ changeId: row.id, reason: reason.trim() });
      },
    });
  };
  const all = history.data ?? [];
  const rows = all.filter((row) => row.role === role);
  const columns: ColumnsType<OwnerChange> = [
    { title: "Áp dụng từ", width: 100, render: (_, row) => (row.source === "BACKFILL" ? "Trước đây" : dayjs(row.effectiveFrom).format("DD/MM/YYYY")) },
    {
      title: "Người phụ trách",
      render: (_, row) => (
        <span>
          {row.previousEmployeeName ? (
            <>
              <Typography.Text type="secondary" delete style={{ fontSize: 12 }}>
                {row.previousEmployeeName}
              </Typography.Text>
              {" → "}
            </>
          ) : null}
          {row.employeeName ?? <Typography.Text type="secondary">(bỏ trống)</Typography.Text>}
          {row.cancelledAt && (
            <Tooltip title={`${row.cancelledBy ?? ""} hủy ${dayjs(row.cancelledAt).format("DD/MM/YYYY HH:mm")}: ${row.cancelReason ?? ""}`}>
              <Tag color="red" style={{ marginInlineStart: 6 }}>Đã hủy</Tag>
            </Tooltip>
          )}
        </span>
      ),
    },
    {
      title: "Ghi nhận",
      width: 210,
      render: (_, row) => (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          <Tag style={{ marginInlineEnd: 4 }}>{SOURCE[row.source]}</Tag>
          {row.changedBy ? `${row.changedBy} · ` : ""}
          {dayjs(row.createdAt).format("DD/MM/YYYY HH:mm")}
        </Typography.Text>
      ),
    },
    ...(can("customers.update")
      ? [
          {
            title: "",
            width: 60,
            render: (_: unknown, row: OwnerChange) =>
              row.source !== "BACKFILL" && !row.cancelledAt ? (
                <Tooltip title="Hủy dòng nhập nhầm">
                  <Button size="small" type="link" danger style={{ padding: 0 }} onClick={() => askCancel(row)}>
                    Hủy
                  </Button>
                </Tooltip>
              ) : null,
          },
        ]
      : []),
  ];
  return (
    <Modal open={!!role} title={`Lịch sử người phụ trách${customerLabel ? ` · ${customerLabel}` : ""}`} width={620} footer={null} onCancel={onClose} destroyOnHidden>
      <Segmented
        size="small"
        style={{ marginBottom: 8 }}
        value={role ?? "SALES"}
        onChange={(value) => onRoleChange(value as OwnerRole)}
        options={(Object.keys(ROLE) as OwnerRole[]).map((value) => {
          const count = all.filter((row) => row.role === value).length;
          return { value, label: `${ROLE[value]}${count ? ` (${count})` : ""}` };
        })}
      />
      <Table<OwnerChange>
        size="small"
        rowKey="id"
        loading={history.isLoading}
        columns={columns}
        dataSource={rows}
        onRow={(row) => (row.cancelledAt ? { style: { opacity: 0.55 } } : {})}
        pagination={false}
        scroll={{ y: 320 }}
        locale={{ emptyText: "Chưa có lịch sử" }}
      />
      <Typography.Text type="secondary" style={{ fontSize: 12, display: "block", marginTop: 6 }}>
        Mới nhất ở trên. “Trước đây” là người phụ trách có sẵn từ trước khi hệ thống lưu lịch sử. Đổi nhầm thì bấm “Hủy” ở dòng đó
        (bắt buộc lý do) — dòng bị hủy giữ lại nhưng không còn được tính.
      </Typography.Text>
    </Modal>
  );
}
