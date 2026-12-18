import React, { memo, useEffect, useState } from "react";
import { Button, Form, Input, Select, Space } from "antd";
import { FilterOutlined, InfoCircleOutlined, PlusOutlined, SearchOutlined, UploadOutlined } from "@ant-design/icons";
import { MobileActiveFilters, MobileListToolbar } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { EmployeeSelect } from "../../../shared/ui/EmployeeSelect";
import { FilterButton, FilterTags, FilterToolbar, type ActiveFilterTag } from "../../../shared/ui/TableFilter";
import type { CustomerListQuery, CustomerStatus } from "../types";

export type CustomerFiltersValues = Omit<CustomerListQuery, "role" | "page" | "pageSize">;
interface Props {
  value: CustomerFiltersValues;
  onChange: (next: CustomerFiltersValues) => void;
  onCreate?: () => void;
  onImport?: () => void;
  loading?: boolean;
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  /** Nút In chứng từ của khách đang chọn (chỉ màn khách hàng, máy tính). */
  printMenu?: React.ReactNode;
  /** Nút Sửa nhiều khi đã tick chọn đối tác (chỉ máy tính). */
  bulkAction?: React.ReactNode;
  summary?: React.ReactNode;
  pagination?: React.ReactNode;
}
const STATUSES: { value: CustomerStatus; label: string }[] = [
  { value: "Active", label: "Đang hoạt động" }, { value: "Inactive", label: "Ngừng hoạt động" }, { value: "Blacklisted", label: "Danh sách đen" },
];
const TEXT_FIELDS = [{ key: "code", label: "Mã đối tác" }, { key: "name", label: "Tên đối tác" }, { key: "taxCode", label: "Mã số thuế" }, { key: "billingAddress", label: "Địa chỉ xuất hóa đơn" }] as const;
const OWNER_FIELDS = [{ key: "salesOwnerEmpId", label: "Kinh doanh" }, { key: "accountingOwnerEmpId", label: "Kế toán" }, { key: "documentOwnerEmpId", label: "Chứng từ" }, { key: "managerOwnerEmpId", label: "Người quản lý" }] as const;

const CustomerFiltersBase: React.FC<Props> = ({ value, onChange, onCreate, onImport, loading, sidebarOpen, onToggleSidebar, printMenu, bulkAction, summary, pagination }) => {
  const mobile = useIsMobile();
  const [form] = Form.useForm<CustomerFiltersValues>();
  const [open, setOpen] = useState(false);
  const [openTool, setOpenTool] = useState<string | null>(null);
  const [keyword, setKeyword] = useState(value.keyword ?? "");
  useEffect(() => { form.setFieldsValue(value); setKeyword(value.keyword ?? ""); }, [value, form]);
  const close = () => { setOpen(false); setOpenTool(null); };
  const clearField = (field: keyof CustomerFiltersValues) => { form.setFieldValue(field, undefined); onChange({ ...value, [field]: undefined }); };
  const tags: ActiveFilterTag[] = [
    ...(value.keyword ? [{ key: "keyword", label: `Tìm: ${value.keyword}`, onClear: () => clearField("keyword") }] : []),
    ...TEXT_FIELDS.filter(field => value[field.key]).map(field => ({ key: field.key, label: `${field.label}: ${value[field.key]}`, onClear: () => clearField(field.key) })),
    ...(value.status ? [{ key: "status", label: `Trạng thái: ${STATUSES.find(item => item.value === value.status)?.label ?? value.status}`, onClear: () => clearField("status") }] : []),
    ...OWNER_FIELDS.filter(field => value[field.key]).map(field => ({ key: field.key, label: `${field.label}: đang lọc`, onClear: () => clearField(field.key) })),
  ];
  const activeCount = tags.filter(tag => tag.key !== "keyword").length;
  const reset = () => {
    const cleared = Object.fromEntries(Object.keys(value).map(key => [key, undefined])) as CustomerFiltersValues;
    form.resetFields(); setKeyword(""); onChange(cleared); close();
  };
  const apply = (values: CustomerFiltersValues) => {
    const cleaned = { ...value, ...values };
    for (const { key } of TEXT_FIELDS) cleaned[key] = cleaned[key]?.trim() || undefined;
    onChange(cleaned); close();
  };
  const search = <Input.Search size="small" allowClear aria-label="Tìm đối tác" value={keyword} placeholder="Mã, tên, MST, điện thoại..." loading={loading}
    onChange={event => setKeyword(event.target.value)} onSearch={text => { onChange({ ...value, keyword: text.trim() || undefined }); close(); }} />;
  const panel = <Form form={form} layout="vertical" size="small" onFinish={apply} className="customer-filter-panel">
    {TEXT_FIELDS.map(field => <Form.Item key={field.key} name={field.key} label={field.label}><Input size="small" allowClear placeholder={field.label} /></Form.Item>)}
    <Form.Item name="status" label="Trạng thái"><Select size="small" allowClear placeholder="Tất cả trạng thái" options={STATUSES} /></Form.Item>
    {OWNER_FIELDS.map(field => <Form.Item key={field.key} name={field.key} label={field.label}><EmployeeSelect departmentCode={field.key === "accountingOwnerEmpId" ? "TCKT" : undefined} allowClear placeholder={`Chọn ${field.label.toLowerCase()}`} /></Form.Item>)}
    <Space style={{ display: "flex", justifyContent: "flex-end" }}><Button size="small" onClick={reset}>Đặt lại</Button><Button size="small" type="primary" htmlType="submit" loading={loading}>Áp dụng</Button></Space>
  </Form>;
  const actions = <>
    {onImport && <Button size="small" aria-label="Nhập Excel" icon={<UploadOutlined />} onClick={onImport}>{mobile ? "Nhập" : "Nhập Excel"}</Button>}
    {onCreate && <Button size="small" aria-label="Thêm đối tác" icon={<PlusOutlined />} onClick={onCreate}>{mobile ? "Thêm" : "Thêm mới"}</Button>}
  </>;
  if (mobile) return <>
    <MobileActiveFilters items={tags} />
    <MobileListToolbar openTool={openTool} onToolChange={setOpenTool} tools={[
      { key: "search", label: "Tìm đối tác", icon: <SearchOutlined />, active: Boolean(value.keyword), content: search },
      { key: "filter", label: "Lọc đối tác", icon: <FilterOutlined />, active: activeCount > 0, content: panel },
    ]} actions={actions} summary={summary} pagination={pagination} />
  </>;
  return <><FilterToolbar left={<div className="customer-filter-search">{search}</div>} right={<Space size={6} wrap>
    {bulkAction}<FilterButton count={activeCount} open={open} onOpenChange={setOpen} content={panel} />{actions}
    {printMenu}
    {onToggleSidebar && <Button size="small" icon={<InfoCircleOutlined />} aria-controls="customer-overview-sidebar" aria-expanded={sidebarOpen} type={sidebarOpen ? "primary" : "default"} ghost={sidebarOpen} onClick={onToggleSidebar}>Thông tin</Button>}
  </Space>} /><FilterTags items={tags} /></>;
};
export const CustomerFilters = memo(CustomerFiltersBase);
