import React from "react";
import { Badge, Button, Popover, Tag, Tooltip, Typography } from "antd";
import { FilterOutlined, ReloadOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { PageHeader } from "../../shared/ui/PageHeader";
import { ProductsApi } from "../products/api";
import { SupplierLocationsApi } from "../supplierLocations/api";
import { operationsApi } from "./api";
import type {
  CharterOrderStatus,
  ContractStatus,
  FreightRateSource,
  FreightRateStatus,
  RegistrationStatus,
  ShipCharterContract,
} from "./ship-charter.types";

export const DATE_FIELDS = [
  "signedDate", "effectiveFrom", "effectiveTo", "appendixDate", "laycanFrom", "laycanTo",
  "policyDate", "registeredDate", "plannedInspectionDate",
];

export const dateLabel = (value?: string | null) => value ? dayjs(value).format("DD/MM/YYYY") : "-";
export const numberLabel = (value?: number | string | null) =>
  value === null || value === undefined || value === "" ? "-" : Number(value).toLocaleString("vi-VN");

export const ORDER_STATUS_LABELS: Record<CharterOrderStatus, string> = {
  DRAFT: "Nháp",
  WAITING_CONFIRMATION: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  APPENDIX_CREATED: "Đã sinh phụ lục",
  IN_PROGRESS: "Đang thực hiện",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
};

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  DRAFT: "Nháp", ACTIVE: "Đang hiệu lực", EXPIRED: "Hết hiệu lực", TERMINATED: "Đã chấm dứt",
};

export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  DRAFT: "Nháp", REGISTERED: "Đã đăng ký", CONFIRMED: "Đã xác nhận", CANCELLED: "Đã hủy",
};

export const FREIGHT_STATUS_LABELS: Record<FreightRateStatus, string> = {
  DRAFT: "Nháp", ACTIVE: "Đang áp dụng", INACTIVE: "Ngừng áp dụng",
};

export const SOURCE_LABELS: Record<FreightRateSource | "DIRECT" | "FROM_TERM", string> = {
  CONTRACT: "Hợp đồng", APPENDIX: "Phụ lục", MANUAL: "Nhập tay", DIRECT: "Tạo trực tiếp", FROM_TERM: "Từ đơn TERM",
};

const statusColor = (status?: string) => {
  if (["ACTIVE", "CONFIRMED", "COMPLETED", "REGISTERED"].includes(status || "")) return "green";
  if (["CANCELLED", "EXPIRED", "TERMINATED", "INACTIVE"].includes(status || "")) return "red";
  if (["WAITING_CONFIRMATION", "APPENDIX_CREATED"].includes(status || "")) return "gold";
  if (status === "IN_PROGRESS") return "blue";
  return "default";
};

export const WorkflowStatusTag: React.FC<{ status?: string; labels?: Record<string, string> }> = ({ status, labels }) => (
  <Tag color={statusColor(status)}>{status ? labels?.[status] ?? status : "-"}</Tag>
);

/** Đầu màn nhóm thuê tàu: dùng PageHeader chung (tiêu đề cấp 4, vạch xanh, một dòng mô tả). */
export const WorkflowPageHeader: React.FC<{
  title: string;
  subtitle?: React.ReactNode;
  badges?: React.ReactNode;
  action?: React.ReactNode;
}> = ({ title, subtitle, badges, action }) => (
  <PageHeader title={title} subtitle={subtitle} badges={badges} actions={action ? <div className="charter-page-actions">{action}</div> : undefined} />
);

export type MetaItem = { label: string; value: React.ReactNode; tone?: "danger" | "warning" | "success" } | null | false | undefined;

/** Dải thông tin chỉ đọc ngay dưới tiêu đề màn chi tiết (cùng kiểu .road-meta-strip của nhóm xe). */
export const MetaStrip: React.FC<{ items: MetaItem[] }> = ({ items }) => (
  <div className="charter-meta-strip">
    {items.filter(Boolean).map((item) => {
      const meta = item as Exclude<MetaItem, null | false | undefined>;
      return (
        <div key={meta.label} className={meta.tone ? `is-${meta.tone}` : undefined}>
          <span>{meta.label}</span>
          <strong title={typeof meta.value === "string" ? meta.value : undefined}>{meta.value ?? "-"}</strong>
        </div>
      );
    })}
  </div>
);

export type InfoItem = { label: string; value: React.ReactNode; span?: "all" | 2; numeric?: boolean } | null | false | undefined;

/** Lưới nhãn/giá trị thay cho Descriptions có viền. */
export const InfoGrid: React.FC<{ items: InfoItem[] }> = ({ items }) => (
  <div className="charter-info-grid">
    {items.filter(Boolean).map((item) => {
      const info = item as Exclude<InfoItem, null | false | undefined>;
      return (
        <div key={info.label} className={info.span ? `span-${info.span}` : undefined}>
          <span>{info.label}</span>
          <strong className={info.numeric ? "num" : undefined}>{info.value === "" || info.value == null ? "-" : info.value}</strong>
        </div>
      );
    })}
  </div>
);

/** Khối trắng có đầu xanh: tiêu đề + mô tả ngắn bên trái, thao tác bên phải. */
export const DetailSection: React.FC<{
  title: React.ReactNode;
  hint?: React.ReactNode;
  extra?: React.ReactNode;
  id?: string;
  children: React.ReactNode;
}> = ({ title, hint, extra, id, children }) => (
  <section id={id} className="charter-detail-section">
    <div className="charter-detail-heading">
      <div>
        <Typography.Title level={5}>{title}</Typography.Title>
        {hint ? <Typography.Text type="secondary">{hint}</Typography.Text> : null}
      </div>
      {extra ? <div className="charter-detail-heading-actions">{extra}</div> : null}
    </div>
    {children}
  </section>
);

/**
 * Đọc số người dùng gõ: chấp nhận cả kiểu Việt (21.753.238 / 3,5) lẫn kiểu Anh (21,753,238 / 3.5).
 * Dấu xuất hiện nhiều lần là dấu nghìn; một dấu duy nhất đứng trước đúng 3 chữ số cũng là dấu nghìn
 * (ô tiền VND hầu như không có phần lẻ), còn lại là dấu thập phân.
 */
export function parseFlexibleNumber(input?: string): number {
  if (!input) return NaN;
  let text = input.replace(/[^\d,.-]/g, "");
  const dots = (text.match(/\./g) ?? []).length;
  const commas = (text.match(/,/g) ?? []).length;
  if (dots && commas) {
    const decimal = text.lastIndexOf(".") > text.lastIndexOf(",") ? "." : ",";
    text = text.split(decimal === "." ? "," : ".").join("").replace(",", ".");
  } else if (dots > 1 || commas > 1) {
    text = text.replace(/[.,]/g, "");
  } else if (dots === 1 || commas === 1) {
    const [whole, fraction] = text.split(/[.,]/);
    text = fraction.length === 3 ? `${whole}${fraction}` : `${whole}.${fraction}`;
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
}

/** Ô tiền VND: hiển thị kiểu Việt (21.753.238) như các màn TERM; đang gõ thì để nguyên chữ người dùng gõ. */
export const moneyInputProps = {
  min: 0,
  style: { width: "100%" },
  controls: false,
  formatter: (value: string | number | undefined, info?: { userTyping: boolean; input: string }) => {
    if (info?.userTyping) return info.input;
    if (value === undefined || value === null || value === "") return "";
    const num = Number(value);
    return Number.isFinite(num) ? num.toLocaleString("vi-VN", { maximumFractionDigits: 3 }) : "";
  },
  parser: (value?: string) => parseFlexibleNumber(value) as number,
};

export const FilterButton: React.FC<{
  count: number;
  open: boolean;
  onOpenChange: (value: boolean) => void;
  content: React.ReactNode;
}> = ({ count, open, onOpenChange, content }) => (
  <Popover trigger="click" placement="bottomRight" open={open} onOpenChange={onOpenChange} content={content}>
    <Badge dot={count > 0} offset={[-2, 2]}>
      <Button size="small" icon={<FilterOutlined />}>Bộ lọc</Button>
    </Badge>
  </Popover>
);

export const RefreshButton: React.FC<{ loading?: boolean; onClick: () => void }> = ({ loading, onClick }) => (
  <Tooltip title="Làm mới"><Button size="small" aria-label="Làm mới" icon={<ReloadOutlined spin={loading} />} onClick={onClick} /></Tooltip>
);

export function useCharterOptions(ownerCustomerId?: string) {
  const owners = useQuery({
    queryKey: ["operations", "ship-owner-options"],
    queryFn: () => operationsApi.shipOwnerSelect(),
    staleTime: 5 * 60_000,
  });
  const vessels = useQuery({
    queryKey: ["operations", "vessel-options", ownerCustomerId],
    queryFn: () => operationsApi.vesselSelect({ ownerCustomerId, isActive: true }),
    enabled: Boolean(ownerCustomerId),
    staleTime: 60_000,
  });
  const contracts = useQuery({
    queryKey: ["operations", "contract-options", ownerCustomerId],
    queryFn: () => operationsApi.charterContracts({ page: 1, pageSize: 200 }),
    select: (data) => ((data?.items ?? []) as ShipCharterContract[]).filter((item) => !ownerCustomerId || item.ownerCustomerId === ownerCustomerId),
    staleTime: 60_000,
  });
  const products = useQuery({
    queryKey: ["products", "select", "charter"],
    queryFn: () => ProductsApi.select(""),
    staleTime: 5 * 60_000,
  });
  const warehouses = useQuery({
    queryKey: ["supplierLocations", "charter-options"],
    queryFn: () => SupplierLocationsApi.list({ page: 1, pageSize: 200, isActive: true }),
    select: (data) => data?.items ?? [],
    staleTime: 5 * 60_000,
  });
  return { owners, vessels, contracts, products, warehouses };
}

export function normalizeFormValues(values: Record<string, any>) {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      DATE_FIELDS.includes(key) && dayjs.isDayjs(value) ? value.format("YYYY-MM-DD") : value,
    ]),
  );
}

export function toFormValues(row?: Record<string, any>) {
  if (!row) return {};
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      DATE_FIELDS.includes(key) && value ? dayjs(value as string) : value,
    ]),
  );
}
