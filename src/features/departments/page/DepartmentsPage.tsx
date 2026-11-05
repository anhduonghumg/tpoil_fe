import { Alert, Button, Card, Empty, Form, Pagination, Select, Space, Tabs, Tag, Typography } from "antd";
import { FilterOutlined, PlusOutlined, SearchOutlined } from "@ant-design/icons";
import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useDeptList, useSiteList, useSoftDeleteDept } from "../hooks";
import DepartmentTable, { DepartmentTableFilters } from "../ui/DepartmentTable";
import DeptCreateOverlay from "../ui/DeptCreateOverlay";
import DeptEditOverlay from "../ui/DeptEditOverlay";
import DepartmentTree from "../ui/DepartmentTree";
import { confirmDialog } from "../../../shared/lib/confirm";
import { notify } from "../../../shared/lib/notification";
import { FilterTags, FilterToolbar, RefreshButton } from "../../../shared/ui/TableFilter";
import { TextColumnFilter } from "../../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import ActionButtons from "../../../shared/ui/ActionButtons";

const typeLabels: Record<string, string> = { board: "Ban giám đốc", office: "Phòng", group: "Bộ phận", branch: "Điểm vận hành" };
const typeColors: Record<string, string> = { board: "magenta", office: "geekblue", group: "cyan", branch: "green" };

export default function DepartmentsPage() {
  const mobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const [editId, setEditId] = useState<string | null>(null);
  const [openTool, setOpenTool] = useState<string | null>(null);
  const filters = useMemo<DepartmentTableFilters>(() => ({
    code: params.get("code") || undefined,
    name: params.get("name") || undefined,
    type: (params.get("type") || undefined) as DepartmentTableFilters["type"],
    siteId: params.get("siteId") || undefined,
  }), [params]);
  const query = useMemo(() => ({
    ...filters,
    page: Number(params.get("page") || 1),
    pageSize: Number(params.get("pageSize") || 20),
  }), [filters, params]);
  const list = useDeptList(query);
  const sites = useSiteList();
  const softDelete = useSoftDeleteDept();
  const setQuery = useCallback((patch: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => value === undefined || value === "" ? next.delete(key) : next.set(key, String(value)));
    setParams(next, { replace: true });
  }, [params, setParams]);
  const applyFilters = useCallback((next: DepartmentTableFilters) => {
    setQuery({ code: next.code?.trim() || undefined, name: next.name?.trim() || undefined, type: next.type, siteId: next.siteId, page: 1 });
    setOpenTool(null);
  }, [setQuery]);
  const onDelete = (id: string) => confirmDialog.confirm("Xóa phòng ban?", "Phòng ban sẽ bị xóa khỏi danh sách. Tiếp tục?", async () => {
    try { await softDelete.mutateAsync({ id }); notify.success("Đã xóa phòng ban"); }
    catch (error: any) { notify.error(error?.code === "HAS_CHILDREN" ? "Không thể xóa vì còn phòng ban con" : "Xóa phòng ban thất bại"); }
  });
  const siteOptions = Array.isArray(sites.data) ? sites.data : [];
  const rows = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const tags = [
    filters.code ? { key: "code", label: `Mã: ${filters.code}`, onClear: () => applyFilters({ ...filters, code: undefined }) } : null,
    filters.name ? { key: "name", label: `Tên: ${filters.name}`, onClear: () => applyFilters({ ...filters, name: undefined }) } : null,
    filters.type ? { key: "type", label: `Loại: ${typeLabels[filters.type] ?? filters.type}`, onClear: () => applyFilters({ ...filters, type: undefined }) } : null,
    filters.siteId ? { key: "siteId", label: `Địa điểm: ${siteOptions.find((site) => site.id === filters.siteId)?.name ?? filters.siteId}`, onClear: () => applyFilters({ ...filters, siteId: undefined }) } : null,
  ].filter(Boolean) as { key: string; label: string; onClear: () => void }[];
  const actions = <Space size={6}>
    <RefreshButton loading={list.isFetching} onClick={() => list.refetch()} />
    <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setQuery({ create: "1" })}>Thêm mới</Button>
  </Space>;
  const mobileFilterPanel = <Form size="small" layout="vertical" initialValues={filters} onFinish={(next) => applyFilters(next)}>
    <Form.Item name="type" label="Loại phòng"><Select allowClear placeholder="Tất cả loại" options={Object.entries(typeLabels).map(([value, label]) => ({ value, label }))} /></Form.Item>
    <Form.Item name="siteId" label="Địa điểm"><Select allowClear showSearch optionFilterProp="label" placeholder="Tất cả địa điểm" options={siteOptions.map((site) => ({ value: site.id, label: site.name }))} /></Form.Item>
    <Button size="small" type="primary" htmlType="submit">Áp dụng</Button>
  </Form>;
  const listContent = mobile ? <>
    <MobileActiveFilters items={tags} />
    <MobileList>{rows.map((department) => <MobileListItem key={department.id} title={department.name} status={<Tag color={typeColors[department.type]}>{typeLabels[department.type]}</Tag>} description={<><span>{department.code}</span><span>{department.siteName || "Chưa có địa điểm"}</span></>} moreLabel={`Thông tin ${department.name}`} details={<><MobileListValues items={[{ label: "Phòng quản lý", value: department.parentName || "—" }, { label: "Cập nhật", value: new Date(department.updatedAt).toLocaleString("vi-VN") }]} /><ActionButtons onEdit={() => setEditId(department.id)} onDelete={() => onDelete(department.id)} confirmDelete size="small" /></>} />)}</MobileList>
    {!list.isFetching && !list.isError && !rows.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={tags.length ? "Không có phòng ban phù hợp" : "Chưa có phòng ban"} />}
    <MobileListToolbar openTool={openTool} onToolChange={setOpenTool} tools={[{ key: "search", label: "Tìm phòng ban", icon: <SearchOutlined />, active: Boolean(filters.code || filters.name), content: <TextColumnFilter label="Tìm tên phòng ban" value={filters.name} close={() => setOpenTool(null)} onApply={(name) => applyFilters({ ...filters, name})} /> }, { key: "filter", label: "Bộ lọc phòng ban", icon: <FilterOutlined />, active: Boolean(filters.type || filters.siteId), content: mobileFilterPanel }]} actions={actions} summary={mobileListSummary(list, total, Boolean(tags.length))} pagination={<Pagination size="small" simple current={query.page} pageSize={query.pageSize} total={total} onChange={(page, pageSize) => setQuery({ page, pageSize })} />} />
  </> : <>
    <FilterToolbar left={<Space size={6}><Typography.Text type="secondary">{mobileListSummary(list, total, Boolean(tags.length))}</Typography.Text>{tags.length > 0 && <Button size="small" type="text" onClick={() => applyFilters({})}>Xóa lọc ({tags.length})</Button>}</Space>} right={actions} />
    {tags.length > 0 && <FilterTags items={tags} />}
    <DepartmentTable data={rows} total={total} loading={list.isFetching} page={query.page} pageSize={query.pageSize} filters={filters} sites={siteOptions} onFiltersChange={applyFilters} onPageChange={(page, pageSize) => setQuery({ page, pageSize })} onEdit={setEditId} onDelete={onDelete} />
  </>;
  return <div style={{ display: "grid" }}>
    {list.isError && <Alert type="error" showIcon message="Không tải được danh sách phòng ban" action={<Button size="small" onClick={() => list.refetch()}>Thử lại</Button>} />}
    <Tabs activeKey={params.get("tab") || "list"} onChange={(tab) => setQuery({ tab })} items={[
      { key: "list", label: "Danh sách", children: listContent },
      { key: "tree", label: "Cây phòng ban", children: <Card bordered={false} style={{ padding: 0 }}><DepartmentTree onAddChild={(parentId) => setQuery({ create: "1", parentId })} onEdit={setEditId} onDelete={onDelete} /></Card> },
    ]} />
    <DeptCreateOverlay open={params.get("create") === "1"} onClose={() => setQuery({ create: undefined, parentId: undefined })} variant="modal" sites={siteOptions} />
    {editId && <DeptEditOverlay id={editId} open onClose={() => setEditId(null)} variant="drawer" sites={siteOptions} />}
  </div>;
}
