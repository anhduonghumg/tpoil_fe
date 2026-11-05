import { useMemo, useState } from "react";
import type { Key } from "react";
import { Alert, Button, Empty, Form, Input, Pagination, Select, Space, Spin, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useSearchParams } from "react-router-dom";
import { FilterOutlined, PlusOutlined, SearchOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useUsers, useDeleteManyUsers, useDeleteUser } from "../hooks";
import type { User } from "../types";
import ActionButtons from "../../../shared/ui/ActionButtons";
import { CommonTable, TextColumnFilter } from "../../../shared/ui/CommonTable";
import { FilterTags, FilterToolbar, RefreshButton } from "../../../shared/ui/TableFilter";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import { notify } from "../../../shared/lib/notification";
import UserUpsertAllTabsOverlay from "../ui/UserUpsertAllTabsOverlay";
import ExportExcelButton from "../../../shared/components/Excel/ExportExcelButton";
import { EMPLOYEE_EXPORT_COLUMNS } from "../export/employeeExportColumns";
import { UsersApi } from "../api";
import { TITLE_LABELS } from "../../../shared/constants/labels";

type SortState = { field?: string; order?: "asc" | "desc" };
type Filters = { q?: string; deptName?: string; status?: string };
const statusColor: Record<string, string> = { active: "green", probation: "blue", inactive: "default", suspended: "orange", terminated: "red" };
const statusText: Record<string, string> = { active: "Đang làm", probation: "Thử việc", inactive: "Ngưng kích hoạt", suspended: "Tạm đình chỉ", terminated: "Nghỉ việc" };
const statusOptions = Object.entries(statusText).map(([value, label]) => ({ value, label }));
const fmt = (date?: string | Date) => date ? dayjs(date).format("DD/MM/YYYY") : "—";
const departmentName = (row: any) => row.memberships?.map((membership: any) => membership.department?.name).filter(Boolean).join(", ") || row.departmentName || "—";
const renderStatus = (status: string) => <Tag color={statusColor[status] ?? "default"}>{statusText[status] ?? status}</Tag>;

function MobileFilters({ value, onApply }: { value: Filters; onApply: (value: Filters) => void }) {
  return <Form size="small" layout="vertical" initialValues={value} onFinish={(next) => onApply({ ...value, ...next })}>
    <Form.Item name="deptName" label="Phòng ban"><Input allowClear placeholder="Tìm tên phòng ban" /></Form.Item>
    <Form.Item name="status" label="Trạng thái"><Select allowClear placeholder="Tất cả trạng thái" options={statusOptions} /></Form.Item>
    <Button size="small" type="primary" htmlType="submit">Áp dụng</Button>
  </Form>;
}

export default function UsersList() {
  const mobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const createOpen = params.get("new") === "1";
  const editId = params.get("edit");
  const [sort, setSort] = useState<SortState>({});
  const [filters, setFilters] = useState<Filters>({});
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [openTool, setOpenTool] = useState<string | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<Key[]>([]);
  const delMany = useDeleteManyUsers();
  const del = useDeleteUser();
  const query = useMemo(() => ({ ...filters, page, size, sortBy: sort.field, sortDir: sort.order }), [filters, page, size, sort]);
  const listQuery = useUsers(query);
  const items: User[] = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const applyFilters = (next: Filters) => {
    setFilters({ q: next.q?.trim() || undefined, deptName: next.deptName?.trim() || undefined, status: next.status || undefined });
    setPage(1);
    setSelectedRowKeys([]);
    setOpenTool(null);
  };
  const editOne = (id: string) => { const next = new URLSearchParams(params); next.set("edit", id); setParams(next); };
  const createOne = () => { const next = new URLSearchParams(params); next.set("new", "1"); setParams(next); };
  const handleDeleteOne = async (id: string) => {
    try {
      await del.mutateAsync(id);
      setSelectedRowKeys((keys) => keys.filter((key) => key !== id));
      if (items.length === 1 && page > 1) setPage(page - 1);
      notify.success("Đã xóa nhân viên");
    } catch { notify.error("Xóa nhân viên thất bại"); }
  };
  const handleBulkDelete = async () => {
    if (!selectedRowKeys.length) return;
    try {
      await delMany.mutateAsync(selectedRowKeys as string[]);
      setSelectedRowKeys([]);
      setPage(1);
      notify.success("Đã xóa các nhân viên đã chọn");
    } catch { notify.error("Xóa nhân viên thất bại"); }
  };
  const tags = [
    filters.q ? { key: "q", label: `Nhân viên: ${filters.q}`, onClear: () => applyFilters({ ...filters, q: undefined }) } : null,
    filters.deptName ? { key: "deptName", label: `Phòng ban: ${filters.deptName}`, onClear: () => applyFilters({ ...filters, deptName: undefined }) } : null,
    filters.status ? { key: "status", label: `Trạng thái: ${statusText[filters.status] ?? filters.status}`, onClear: () => applyFilters({ ...filters, status: undefined }) } : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));
  const columnTools = {
    fullName: {
      label: "Tìm nhân viên", active: Boolean(filters.q),
      render: (close: () => void) => <TextColumnFilter label="Tìm tên, mã, email, điện thoại" value={filters.q} close={close} onApply={(q) => applyFilters({ ...filters, q })} />,
    },
    department: {
      label: "Tìm phòng ban", active: Boolean(filters.deptName),
      render: (close: () => void) => <TextColumnFilter label="Tìm tên phòng ban" value={filters.deptName} close={close} onApply={(deptName) => applyFilters({ ...filters, deptName })} />,
    },
    status: {
      label: "Lọc trạng thái", active: Boolean(filters.status),
      render: (close: () => void) => <div className="common-table-filter-fields"><Select size="small" aria-label="Trạng thái nhân viên" allowClear placeholder="Tất cả trạng thái" options={statusOptions} value={filters.status} style={{ width: 200 }} onChange={(status) => { applyFilters({ ...filters, status }); close(); }} /></div>,
    },
  };
  const columns: ColumnsType<User> = [
    {
      title: "Nhân viên", dataIndex: "fullName", key: "fullName", width: 240, sorter: true,
      sortOrder: sort.field === "fullName" ? sort.order === "asc" ? "ascend" : "descend" : null,
      render: (_, row: any) => <div className="data-grid-stack"><span className="data-grid-strong">{row.fullName ?? row.name}</span><span className="data-grid-sub">{[row.code, row.workEmail ?? row.personalEmail].filter(Boolean).join(" · ")}</span></div>,
    },
    { title: "Điện thoại", dataIndex: "phone", key: "phone", width: 140 },
    { title: "Phòng ban", key: "department", width: 180, render: (_, row) => departmentName(row) },
    { title: "Chức danh", dataIndex: "title", key: "title", width: 150, render: (value: string) => TITLE_LABELS[value] ?? value ?? "—" },
    { title: "Mốc thời gian", key: "milestones", width: 200, render: (_, row: any) => `${fmt(row.joinedAt)} → ${row.leftAt ? fmt(row.leftAt) : "nay"}` },
    { title: "Trạng thái", dataIndex: "status", key: "status", width: 140, render: renderStatus },
    { title: "Thao tác", key: "actions", fixed: "right", width: 90, render: (_, row) => <ActionButtons onEdit={() => editOne(row.id)} onDelete={() => handleDeleteOne(row.id)} confirmDelete size="small" /> },
  ];
  const exportButton = <ExportExcelButton allColumns={EMPLOYEE_EXPORT_COLUMNS} filename="employees" fetchAll={async () => {
    const rows: User[] = [];
    let exportPage = 1;
    while (true) {
      const result = await UsersApi.list({ ...query, page: exportPage, size: 100 });
      const chunk = result?.items ?? [];
      rows.push(...chunk);
      if (!chunk.length || rows.length >= (result?.total ?? rows.length)) break;
      exportPage++;
    }
    return rows;
  }} />;
  const actions = <Space size={6} wrap>
    {!mobile && selectedRowKeys.length > 0 && <Button danger size="small" onClick={handleBulkDelete} loading={delMany.isPending}>Xóa đã chọn ({selectedRowKeys.length})</Button>}
    <RefreshButton loading={listQuery.isFetching} onClick={() => listQuery.refetch()} />
    <Button size="small" type="primary" icon={<PlusOutlined />} onClick={createOne}>Thêm mới</Button>
    {!mobile && exportButton}
  </Space>;
  const changePage = (next: number, nextSize: number) => { setPage(nextSize === size ? next : 1); setSize(nextSize); setSelectedRowKeys([]); };

  return <>
    {listQuery.isError && <Alert type="error" showIcon message="Không tải được danh sách nhân viên" action={<Button size="small" onClick={() => listQuery.refetch()}>Thử lại</Button>} />}
    {mobile ? <>
      <MobileActiveFilters items={tags} />
      <Spin spinning={listQuery.isFetching}>
        <MobileList>{items.map((row: any) => <MobileListItem key={row.id} title={row.fullName ?? row.name} status={renderStatus(row.status)} description={<><span>{row.code}</span><span>{departmentName(row)}</span></>} moreLabel={`Thông tin ${row.fullName ?? row.code}`} details={<><MobileListValues items={[{ label: "Email", value: row.workEmail ?? row.personalEmail ?? "—" }, { label: "Thời gian", value: `${fmt(row.joinedAt)} → ${row.leftAt ? fmt(row.leftAt) : "nay"}` }]} /><ActionButtons onEdit={() => editOne(row.id)} onDelete={() => handleDeleteOne(row.id)} confirmDelete size="small" /></>}>
          <MobileListValues items={[{ label: "Điện thoại", value: row.phone || "—" }, { label: "Chức danh", value: TITLE_LABELS[row.title] ?? row.title ?? "—" }]} />
        </MobileListItem>)}</MobileList>
        {!listQuery.isFetching && !listQuery.isError && !items.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={tags.length ? "Không có nhân viên phù hợp" : "Chưa có nhân viên"} />}
      </Spin>
      <MobileListToolbar openTool={openTool} onToolChange={setOpenTool} tools={[
        { key: "search", label: "Tìm nhân viên", icon: <SearchOutlined />, active: Boolean(filters.q), content: <TextColumnFilter label="Tìm tên, mã, email, điện thoại" value={filters.q} close={() => setOpenTool(null)} onApply={(q) => applyFilters({ ...filters, q })} /> },
        { key: "filter", label: "Bộ lọc", icon: <FilterOutlined />, active: Boolean(filters.deptName || filters.status), content: <MobileFilters key={JSON.stringify(filters)} value={filters} onApply={applyFilters} /> },
      ]} actions={actions} summary={mobileListSummary(listQuery, total, Boolean(tags.length))} pagination={<Pagination size="small" simple current={page} pageSize={size} total={total} onChange={changePage} />} />
    </> : <>
      <FilterToolbar left={<Space size={6} wrap><Typography.Text type="secondary">{mobileListSummary(listQuery, total, Boolean(tags.length))}</Typography.Text>{tags.length > 0 && <Button size="small" type="text" onClick={() => applyFilters({})}>Xóa lọc ({tags.length})</Button>}</Space>} right={actions} />
      {tags.length > 0 && <FilterTags items={tags} />}
      <CommonTable<User> tableKey="employees-list" rowKey="id" loading={listQuery.isFetching} dataSource={items} columns={columns} columnTools={columnTools}
        rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys }} showSorterTooltip={false}
        onChange={(_paging, _filters, sorter, extra) => {
          if (extra.action !== "sort") return;
          const next = Array.isArray(sorter) ? sorter[0] : sorter;
          setSort(next.order ? { field: "fullName", order: next.order === "ascend" ? "asc" : "desc" } : {});
          setPage(1);
        }}
        pagination={{ current: page, pageSize: size, total, onChange: changePage, showSizeChanger: true }}
      />
    </>}
    <UserUpsertAllTabsOverlay mode={editId ? "edit" : "create"} id={editId ?? undefined} open={!!editId || createOpen} onClose={() => { const next = new URLSearchParams(params); next.delete("edit"); next.delete("new"); setParams(next, { replace: true }); }} variant="modal" />
  </>;
}
