import React, { memo } from "react";
import { Button, Empty, Select, Space, Spin, Tag } from "antd";
import { DeleteOutlined, EditOutlined, EnvironmentOutlined, EyeOutlined, HistoryOutlined, SettingOutlined } from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import { CommonTable, TextColumnFilter, type CommonColumnTool } from "../../../shared/ui/CommonTable";
import { CommonActionMenu, type ActionItem, type ActionKey } from "../../../shared/ui/CommonActionMenu";
import { MobileList, MobileListItem, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import type { Customer, CustomerListQuery } from "../types";

export interface CustomerTableProps {
  data: Customer[];
  loading?: boolean;
  error?: boolean;
  partyKind?: "CUSTOMER" | "SUPPLIER";
  filters?: CustomerListQuery;
  onFilterChange?: (next: Partial<CustomerListQuery>) => void;
  page: number;
  pageSize: number;
  total: number;
  selectedCustomerId?: string | null;
  onPageChange?: (page: number, pageSize: number) => void;
  onSelect?: (customerId: string) => void;
  onView?: (customerId: string) => void;
  onEdit?: (customerId: string) => void;
  onDelete?: (customerId: string, customer: Customer) => void;
  onOpenAddressHistory?: (customerId: string, customerName: string) => void;
  /** Lịch sử người phụ trách (kinh doanh, kế toán, chứng từ, pháp chế). */
  onOpenOwnerHistory?: (customerId: string, customerCode: string) => void;
  onSelectPurchaseDefaults?: (customerId: string, customerName: string) => void;
  /** Chọn nhiều dòng để sửa nhiều (chỉ trên máy tính); giữ lựa chọn khi chuyển trang. */
  checkedIds?: string[];
  onCheckedChange?: (rows: Customer[]) => void;
}

function statusTag(status: Customer["status"]) {
  if (status === "Active") return <Tag color="green">Đang hoạt động</Tag>;
  if (status === "Blacklisted") return <Tag color="red">Danh sách đen</Tag>;
  return <Tag>Ngừng hoạt động</Tag>;
}

const CustomerTableBase: React.FC<CustomerTableProps> = ({ data, loading, error, partyKind = "CUSTOMER", filters = {}, onFilterChange,
  page, pageSize, total, selectedCustomerId, onPageChange, onSelect, onView, onEdit, onDelete, onOpenAddressHistory, onOpenOwnerHistory, onSelectPurchaseDefaults, checkedIds, onCheckedChange }) => {
  const mobile = useIsMobile();
  const noun = partyKind === "SUPPLIER" ? "nhà cung cấp" : "khách hàng";
  const actionItems = (): ActionItem[] => [
    ...((onView || onSelect) ? [{ key: "view" as const, label: "Xem thông tin", icon: <EyeOutlined /> }] : []),
    ...(onEdit ? [{ key: "edit" as const, label: "Sửa thông tin", icon: <EditOutlined />, need: "customers.update" as const }] : []),
    ...(onOpenAddressHistory ? [{ key: "addressHistory" as const, label: "Lịch sử địa chỉ", icon: <EnvironmentOutlined /> }] : []),
    ...(onOpenOwnerHistory ? [{ key: "ownerHistory" as const, label: "Lịch sử người phụ trách", icon: <HistoryOutlined /> }] : []),
    ...(onSelectPurchaseDefaults ? [{ key: "purchaseDefaults" as const, label: "Cấu hình đơn mua hàng", icon: <SettingOutlined /> }] : []),
    ...(onDelete ? [{ key: "delete" as const, label: `Xóa ${noun}`, icon: <DeleteOutlined />, danger: true, need: "customers.delete" as const }] : []),
  ];
  const handleAction = (key: ActionKey, row: Customer) => {
    if (key === "view") (onView ?? onSelect)?.(row.id);
    if (key === "edit") onEdit?.(row.id);
    if (key === "delete") onDelete?.(row.id, row);
    if (key === "addressHistory") onOpenAddressHistory?.(row.id, row.name);
    if (key === "ownerHistory") onOpenOwnerHistory?.(row.id, row.code);
    if (key === "purchaseDefaults") onSelectPurchaseDefaults?.(row.id, row.name);
  };
  const items = actionItems();
  const columns: ColumnsType<Customer> = [
    { title: "Mã đối tác / MST", key: "customerInfo", width: 185, render: (_, row) => <div>
      <strong>{row.code}</strong><div className="customer-table-secondary">MST: {row.taxCode || "—"}</div>
    </div> },
    { title: `Tên ${noun}`, dataIndex: "name", key: "name", width: 250, ellipsis: true },
    { title: "Địa chỉ xuất hóa đơn", key: "address", width: 275, ellipsis: true, render: (_, row) => row.billingAddress || "—" },
    { title: "Phụ trách", key: "owners", width: 185, render: (_, row) => <div className="customer-table-secondary"><div>KD: {row.salesOwnerName || "—"}</div><div>KT: {row.accountingOwnerName || "—"}</div></div> },
    { title: "Trạng thái", key: "status", dataIndex: "status", width: 155, render: statusTag },
    // Đổi key: độ rộng cột "actions" cũ (140) có thể còn nhớ trong trình duyệt.
    { title: "", key: "rowActions", width: 44, align: "center", fixed: "right", render: (_, row) => <div className="customer-row-actions" onClick={event => event.stopPropagation()}>
      <CommonActionMenu compact items={items} onAction={key => handleAction(key, row)} ariaLabel={`Chức năng của ${row.code}`} />
    </div> },
  ];
  const textFilter = (field: "code" | "name" | "taxCode" | "billingAddress", label: string, close: () => void) => <TextColumnFilter value={filters[field]} label={label} close={close} onApply={value => onFilterChange?.({ [field]: value })} />;
  const columnTools: Record<string, CommonColumnTool> = onFilterChange ? {
    customerInfo: { label: "Lọc mã đối tác / mã số thuế", active: Boolean(filters.code || filters.taxCode), render: close => <Space direction="vertical" size={12}>{textFilter("code", "Mã đối tác", close)}{textFilter("taxCode", "Mã số thuế", close)}</Space> },
    name: { label: `Lọc tên ${noun}`, active: Boolean(filters.name), render: close => textFilter("name", `Tên ${noun}`, close) },
    address: { label: "Lọc địa chỉ xuất hóa đơn", active: Boolean(filters.billingAddress), render: close => textFilter("billingAddress", "Địa chỉ xuất hóa đơn", close) },
    status: { label: "Lọc trạng thái", active: Boolean(filters.status), render: close => <Select size="small" allowClear aria-label="Trạng thái đối tác" placeholder="Tất cả trạng thái" style={{ width: 205 }} value={filters.status}
      options={[{ value: "Active", label: "Đang hoạt động" }, { value: "Inactive", label: "Ngừng hoạt động" }, { value: "Blacklisted", label: "Danh sách đen" }]}
      onChange={value => { onFilterChange({ status: value }); close(); }} /> },
  } : {};

  if (mobile) return <Spin spinning={Boolean(loading)}><MobileList>{data.map(row => <MobileListItem key={row.id}
    title={<Button size="small" type="link" className="customer-mobile-name" onClick={() => (onView ?? onSelect)?.(row.id)}>{row.code} · {row.name}</Button>}
    status={statusTag(row.status)} description={<><span>MST: {row.taxCode || "—"}</span>{row.contactPhone && <span>{row.contactPhone}</span>}</>}
    closeDetailsOnAction moreLabel={`Thông tin và thao tác với ${row.code}`} detailsTitle={row.code} details={<>
      <dl><div><dt>Địa chỉ xuất hóa đơn</dt><dd>{row.billingAddress || "Chưa có"}</dd></div><div><dt>Email</dt><dd>{row.contactEmail || "Chưa có"}</dd></div><div><dt>Kinh doanh / Kế toán</dt><dd>{row.salesOwnerName || "—"} / {row.accountingOwnerName || "—"}</dd></div></dl>
      <Space direction="vertical" size={2} style={{ marginTop: 10 }}>{items.map(item => <Button key={item.key} size="small" type="text" icon={item.icon} danger={item.danger} onClick={() => handleAction(item.key, row)}>{item.label}</Button>)}</Space>
    </>}>
    <MobileListValues items={[{ label: "Kinh doanh", value: row.salesOwnerName || "—" }]} />
  </MobileListItem>)}</MobileList>{!loading && !error && !data.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có dữ liệu phù hợp" />}</Spin>;

  return <CommonTable<Customer> tableKey={`customer-list-v2-${partyKind}`} rowKey="id" size="small" bordered columns={columns} columnTools={columnTools} dataSource={data} loading={loading}
    locale={{ emptyText: error ? "Chưa tải được danh sách" : "Không có dữ liệu phù hợp" }}
    pagination={{ current: page, pageSize, total, showSizeChanger: true, size: "small", showTotal: count => `${count.toLocaleString("vi-VN")} ${noun}`, onChange: onPageChange }}
    rowSelection={onCheckedChange ? { selectedRowKeys: checkedIds ?? [], preserveSelectedRowKeys: true, columnWidth: 36, onChange: (_, rows) => onCheckedChange(rows.filter(Boolean)) } : undefined}
    onRow={row => ({ onClick: () => onSelect?.(row.id) })} rowClassName={row => row.id === selectedCustomerId ? "ant-table-row-selected" : ""} />;
};

export const CustomerTable = memo(CustomerTableBase);
