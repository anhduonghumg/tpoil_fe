import { Select, Space, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { Department, DeptType } from "../types";
import ActionButtons from "../../../shared/ui/ActionButtons";
import { CommonTable, TextColumnFilter } from "../../../shared/ui/CommonTable";

const typeLabels: Record<DeptType, string> = { board: "Ban giám đốc", office: "Phòng", group: "Bộ phận", branch: "Điểm vận hành" };
const typeOptions = Object.entries(typeLabels).map(([value, label]) => ({ value, label }));

export type DepartmentTableFilters = { code?: string; name?: string; type?: DeptType; siteId?: string };

export default function DepartmentTable({
  data, total, loading, page, pageSize, filters, sites, onFiltersChange, onPageChange, onEdit, onDelete,
}: {
  data: Department[]; total: number; loading: boolean; page: number; pageSize: number;
  filters: DepartmentTableFilters; sites: { id: string; name: string }[];
  onFiltersChange: (next: DepartmentTableFilters) => void;
  onPageChange: (page: number, pageSize: number) => void;
  onEdit: (id: string) => void; onDelete: (id: string) => void;
}) {
  const textTool = (key: "code" | "name", label: string) => ({
    label: `Tìm ${label.toLocaleLowerCase("vi")}`,
    active: Boolean(filters[key]),
    render: (close: () => void) => <TextColumnFilter label={`Tìm ${label.toLocaleLowerCase("vi")}`} value={filters[key]} close={close} onApply={(value) => onFiltersChange({ ...filters, [key]: value })} />,
  });
  const columnTools = {
    code: textTool("code", "mã phòng"),
    name: textTool("name", "tên phòng"),
    type: {
      label: "Lọc loại phòng", active: Boolean(filters.type),
      render: (close: () => void) => <div className="common-table-filter-fields"><Select size="small" allowClear placeholder="Tất cả loại" aria-label="Loại phòng" style={{ width: 190 }} value={filters.type} options={typeOptions} onChange={(type) => { onFiltersChange({ ...filters, type }); close(); }} /></div>,
    },
    siteName: {
      label: "Lọc địa điểm", active: Boolean(filters.siteId),
      render: (close: () => void) => <div className="common-table-filter-fields"><Select size="small" allowClear showSearch optionFilterProp="label" placeholder="Tất cả địa điểm" aria-label="Địa điểm" style={{ width: 210 }} value={filters.siteId} options={sites.map((site) => ({ value: site.id, label: site.name }))} onChange={(siteId) => { onFiltersChange({ ...filters, siteId }); close(); }} /></div>,
    },
  };
  const columns: ColumnsType<Department> = [
    { title: "Mã phòng", dataIndex: "code", key: "code", ellipsis: true, width: 130 },
    { title: "Tên phòng", dataIndex: "name", key: "name", ellipsis: true, width: 230 },
    { title: "Loại phòng", dataIndex: "type", key: "type", width: 150, render: (type: DeptType) => <Tag color={({ board: "magenta", office: "geekblue", group: "cyan", branch: "green" } as Record<DeptType, string>)[type]}>{typeLabels[type]}</Tag> },
    { title: "Địa điểm", dataIndex: "siteName", key: "siteName", ellipsis: true, width: 180, render: (value) => value || "—" },
    { title: "Phòng quản lý", dataIndex: "parentName", key: "parentName", ellipsis: true, width: 190, render: (value) => value || "—" },
    { title: "Cập nhật", dataIndex: "updatedAt", key: "updatedAt", width: 170, render: (date) => new Date(date).toLocaleString("vi-VN") },
    { title: "Thao tác", key: "actions", fixed: "right", width: 100, render: (_, record) => <ActionButtons onEdit={() => onEdit(record.id)} onDelete={() => onDelete(record.id)} confirmDelete size="small" /> },
  ];
  return <CommonTable<Department> tableKey="departments-list" rowKey="id" loading={loading} columns={columns} dataSource={data} columnTools={columnTools}
    pagination={{ current: page, pageSize, total, showSizeChanger: true, pageSizeOptions: [10, 20, 50, 100], onChange: onPageChange }} />;
}
