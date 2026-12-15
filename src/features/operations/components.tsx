import React from "react";
import {
  Space,
  Tag,
  Typography,
  Upload,
  Button,
} from "antd";
import { UploadOutlined } from "@ant-design/icons";
import { uploadFile } from "../../shared/api/uploads";

const statusLabels: Record<string, string> = {
  DRAFT: "Nháp",
  WAITING_CONFIRMATION: "Chờ xác nhận",
  REGISTERED: "Đã đăng ký",
  CONFIRMED: "Đã xác nhận",
  ACTIVE: "Đang hiệu lực",
  IN_PROGRESS: "Đang thực hiện",
  IN_TRANSIT: "Đang vận chuyển",
  ASSIGNED: "Đã phân công",
  LOADING: "Đang bốc hàng",
  DELIVERED: "Đã giao",
  COMPLETED: "Hoàn tất",
  CLOSED: "Đã đóng",
  EXPIRED: "Hết hiệu lực",
  TERMINATED: "Đã chấm dứt",
  RELEASED: "Đã giải phóng",
  CONSUMED: "Đã sử dụng",
  CANCELLED: "Đã hủy",
  VOID: "Đã hủy",
  OPEN: "Đang mở",
  PARTIALLY_RECEIVED: "Nhận một phần",
  RECEIVED: "Đã nhận",
};

export const StatusBadge: React.FC<{ status?: string }> = ({ status }) => {
  const color =
    status === "COMPLETED" || status === "CLOSED" || status === "CONFIRMED"
      ? "green"
      : status === "CANCELLED" || status === "VOID"
      ? "red"
      : status === "IN_TRANSIT" || status === "IN_PROGRESS"
      ? "blue"
      : "gold";
  return <Tag color={color}>{status ? statusLabels[status] ?? status : "-"}</Tag>;
};

export const FileUploadField: React.FC<{
  value?: string;
  onChange?: (value?: string) => void;
  folder?: string;
  disabled?: boolean;
  compact?: boolean;
}> = ({ value, onChange, folder = "operations", disabled = false, compact = false }) => (
  <Space direction="vertical" size={compact ? 2 : 8}>
    <Upload
      disabled={disabled}
      maxCount={1}
      showUploadList={false}
      customRequest={async ({ file, onSuccess, onError }) => {
        try {
          const blob = file as File;
          const url = await uploadFile(blob, folder, blob.name);
          onChange?.(url);
          onSuccess?.({ url });
        } catch (error) {
          onError?.(error as Error);
        }
      }}
    >
      <Button size="small" disabled={disabled} icon={<UploadOutlined />} title={compact ? "Tải file chi tiết" : undefined} aria-label={compact ? "Tải file chi tiết" : undefined}>{compact ? null : "Tải file lên"}</Button>
    </Upload>
    {value ? (
      <Typography.Link href={value} target="_blank">
        Xem file đã tải
      </Typography.Link>
    ) : null}
  </Space>
);
