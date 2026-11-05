import { useState } from "react";
import { Alert, Button, DatePicker, Dropdown, Empty, Input, Modal, Pagination, Select, Skeleton, Space, Tabs, Tag, Tooltip, Upload, message } from "antd";
import type { ColumnsType } from "antd/es/table";
import { DeleteOutlined, EyeOutlined, FilterOutlined, MoreOutlined, SearchOutlined, UploadOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { extractApiError } from "../../shared/lib/httpError";
import { CommonTable, DateColumnFilter, TextColumnFilter } from "../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../shared/ui/mobile";
import { RefreshButton } from "../../shared/ui/TableFilter";
import { dailyReconApi, MODE_LABEL, type Lookups, type SessionSearchQuery, type SessionSummary } from "./daily-reconciliation/api";
import ImportModal, { type ReplaceTarget } from "./daily-reconciliation/ImportModal";
import ReconciliationDrawer from "./daily-reconciliation/ReconciliationDrawer";
import "../../shared/ui/data-grid.css";
import "../sales/sales.css";

const period = (s: { dateFrom: string; dateTo: string }) =>
  s.dateFrom === s.dateTo ? dayjs(s.dateFrom).format("DD/MM/YYYY") : `${dayjs(s.dateFrom).format("DD/MM/YYYY")} – ${dayjs(s.dateTo).format("DD/MM/YYYY")}`;
type TabKey = SessionSearchQuery["tab"];
const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "TODO", label: "Cần xử lý" }, { key: "READY", label: "Chờ chốt" },
  { key: "CLOSED", label: "Đã chốt" }, { key: "ALL", label: "Tất cả" },
];
const EMPTY_LOOKUPS: Lookups = { warehouses: [], suppliers: [], products: [], memory: { last: {}, productMapping: {}, warehouseBySource: {} } };
const statusTag = (row: SessionSummary) => row.status === "CLOSED" ? <Tag color="green">Đã chốt</Tag> : row.pendingRows ? <Tag color="orange">Cần xử lý</Tag> : <Tag color="blue">Chờ chốt</Tag>;

export default function DailyStockReconciliationPage() {
  const mobile = useIsMobile();
  const [params, setParams] = useState<SessionSearchQuery>({ page: 1, pageSize: 20, tab: "ALL" });
  const [searchDraft, setSearchDraft] = useState("");
  const [warehouseDraft, setWarehouseDraft] = useState("");
  const [supplierDraft, setSupplierDraft] = useState("");
  const [modeDraft, setModeDraft] = useState<SessionSearchQuery["mode"]>();
  const [tabDraft, setTabDraft] = useState<TabKey>("ALL");
  const [dateDraft, setDateDraft] = useState<[dayjs.Dayjs | null, dayjs.Dayjs | null] | null>(null);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string>();
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File>();
  const [replace, setReplace] = useState<ReplaceTarget>();
  const [reloadKey, setReloadKey] = useState(0);
  const lookupsQuery = useQuery({ queryKey: ["daily-reconciliation", "lookups"], queryFn: dailyReconApi.lookups });
  const query = useQuery({ queryKey: ["daily-reconciliation", "sessions", params], queryFn: () => dailyReconApi.searchSessions(params), placeholderData: (previous) => previous });
  const lookups = lookupsQuery.data ?? EMPTY_LOOKUPS;
  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const loading = query.isFetching || lookupsQuery.isFetching;
  const update = (patch: Partial<SessionSearchQuery>) => setParams((current) => ({ ...current, ...patch, page: 1 }));
  const load = async () => { await Promise.all([lookupsQuery.refetch(), query.refetch()]); };
  const afterDelete = async () => {
    if (rows.length === 1 && params.page > 1) {
      setParams((current) => ({ ...current, page: current.page - 1 }));
      await lookupsQuery.refetch();
    } else await load();
  };
  const remove = (row: SessionSummary) => Modal.confirm({
    title: `Xóa đối chiếu ${row.warehouse?.code} ngày ${period(row)}?`, content: "Xóa cả file NCC đã tải lên. Không ảnh hưởng tồn kho.",
    okText: "Xóa", okButtonProps: { danger: true, size: "small" }, cancelButtonProps: { size: "small" }, cancelText: "Không",
    onOk: async () => {
      try {
        await dailyReconApi.remove(row.id);
        message.success("Đã xóa đối chiếu.");
        if (detailId === row.id) setDetailId(undefined);
        await afterDelete();
      }
      catch (error) { message.error(extractApiError(error).message || "Không xóa được đối chiếu."); }
    },
  });
  const startImport = (file?: File) => { setReplace(undefined); setImportFile(file); setImportOpen(true); };
  const clearFilters = [
    params.keyword ? { key: "keyword", label: `Tìm: ${params.keyword}`, onClear: () => { setSearchDraft(""); update({ keyword: undefined }); } } : null,
    params.warehouse ? { key: "warehouse", label: `Kho: ${params.warehouse}`, onClear: () => { setWarehouseDraft(""); update({ warehouse: undefined }); } } : null,
    params.supplier ? { key: "supplier", label: `NCC: ${params.supplier}`, onClear: () => { setSupplierDraft(""); update({ supplier: undefined }); } } : null,
    params.mode ? { key: "mode", label: `Loại hàng: ${MODE_LABEL[params.mode]}`, onClear: () => update({ mode: undefined }) } : null,
    params.from || params.to ? { key: "dates", label: `Kỳ giao: ${params.from ? dayjs(params.from).format("DD/MM/YYYY") : "…"} – ${params.to ? dayjs(params.to).format("DD/MM/YYYY") : "…"}`, onClear: () => update({ from: undefined, to: undefined }) } : null,
    params.tab !== "ALL" ? { key: "tab", label: `Trạng thái: ${TABS.find((item) => item.key === params.tab)?.label}`, onClear: () => update({ tab: "ALL" }) } : null,
  ];
  const filtered = Boolean(params.keyword || params.warehouse || params.supplier || params.mode || params.from || params.to || params.tab !== "ALL");
  const columns: ColumnsType<SessionSummary> = [
    { title: "Ngày", key: "date", width: 145, render: (_, row) => <Button size="small" type="link" onClick={() => setDetailId(row.id)}>{period(row)}</Button> },
    { title: "Kho", key: "warehouse", width: 160, render: (_, row) => <Tooltip title={row.warehouse?.name}><span>{row.warehouse?.code ?? row.warehouse?.name}</span></Tooltip> },
    { title: "NCC", key: "supplier", width: 160, render: (_, row) => <Tooltip title={row.supplier?.name}><span>{row.supplier?.code ?? row.supplier?.name}</span></Tooltip> },
    { title: "Loại hàng", key: "mode", width: 130, render: (_, row) => MODE_LABEL[row.mode] },
    { title: "Số dòng", key: "totalRows", width: 90, align: "right", render: (_, row) => row.totalRows },
    { title: "Khớp", key: "matchedRows", width: 80, align: "right", render: (_, row) => row.matchedRows },
    { title: "Còn xử lý", key: "pendingRows", width: 100, align: "right", render: (_, row) => row.pendingRows },
    { title: "Trạng thái", key: "status", width: 120, render: (_, row) => statusTag(row) },
    { title: "Cập nhật", key: "updatedAt", width: 130, render: (_, row) => dayjs(row.updatedAt).format("HH:mm DD/MM/YYYY") },
    { title: "", key: "actions", width: 44, fixed: "right", render: (_, row) => <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items: [
      { key: "detail", icon: <EyeOutlined />, label: "Xem chi tiết", onClick: () => setDetailId(row.id) },
      ...(row.status === "DRAFT" ? [{ key: "delete", icon: <DeleteOutlined />, label: "Xóa đối chiếu", danger: true, onClick: () => remove(row) }] : []),
    ] }}><Button size="small" type="text" icon={<MoreOutlined />} aria-label={`Thao tác đối chiếu ${period(row)}`} /></Dropdown> },
  ];
  const search = <Input.Search size="small" aria-label="Tìm kho hoặc nhà cung cấp" allowClear placeholder="Tìm kho, NCC" value={searchDraft} onChange={(event) => { setSearchDraft(event.target.value); if (!event.target.value) update({ keyword: undefined }); }} onSearch={(value) => { update({ keyword: value.trim() || undefined }); setActiveTool(null); }} />;
  const mobileFilter = <Space direction="vertical" style={{ width: "100%" }}>
    <Input size="small" aria-label="Tìm kho" placeholder="Mã hoặc tên kho" allowClear value={warehouseDraft} onChange={(event) => setWarehouseDraft(event.target.value)} />
    <Input size="small" aria-label="Tìm nhà cung cấp" placeholder="Mã hoặc tên NCC" allowClear value={supplierDraft} onChange={(event) => setSupplierDraft(event.target.value)} />
    <Select size="small" aria-label="Loại hàng" allowClear placeholder="Tất cả loại hàng" value={modeDraft} style={{ width: "100%" }} options={Object.entries(MODE_LABEL).map(([value, label]) => ({ value, label }))} onChange={setModeDraft} />
    <Select size="small" aria-label="Trạng thái đối chiếu" value={tabDraft} style={{ width: "100%" }} options={TABS.map(({ key, label }) => ({ value: key, label }))} onChange={setTabDraft} />
    <DatePicker.RangePicker size="small" aria-label="Khoảng ngày giao" format="DD/MM/YYYY" value={dateDraft} onChange={setDateDraft} />
    <Button size="small" type="primary" onClick={() => { update({ warehouse: warehouseDraft.trim() || undefined, supplier: supplierDraft.trim() || undefined, mode: modeDraft, tab: tabDraft, from: dateDraft?.[0]?.format("YYYY-MM-DD"), to: dateDraft?.[1]?.format("YYYY-MM-DD") }); setActiveTool(null); }}>Áp dụng</Button>
  </Space>;
  return <div className="page-shell">
    {!mobile && <><div className="table-filter-toolbar"><div className="table-filter-toolbar-left">{search}</div><div className="table-filter-toolbar-right"><RefreshButton loading={loading} onClick={load} /><Upload accept=".xlsx" showUploadList={false} disabled={!lookupsQuery.data} beforeUpload={(file) => { startImport(file); return false; }}><Button size="small" type="primary" disabled={!lookupsQuery.data} icon={<UploadOutlined />}>Đối chiếu file NCC</Button></Upload></div></div>
      <Tabs size="small" activeKey={params.tab} items={TABS.map((item) => ({ key: item.key, label: `${item.label} (${query.data?.counts[item.key] ?? "…"})` }))} onChange={(tab) => update({ tab: tab as TabKey })} /></>}
    <MobileActiveFilters items={clearFilters} />
    {(query.isError || lookupsQuery.isError) && <Alert type={query.data ? "warning" : "error"} showIcon message="Không tải được đầy đủ dữ liệu đối chiếu." action={<Button size="small" onClick={load}>Thử lại</Button>} />}
    {!query.data && query.isPending ? <Skeleton active paragraph={{ rows: 4 }} /> : query.data ? mobile ? rows.length ? <MobileList>{rows.map((row) => <MobileListItem key={row.id} title={period(row)} status={statusTag(row)}
      description={<><span>{row.warehouse?.code} · {row.warehouse?.name}</span><span>{row.supplier?.code} · {row.supplier?.name} · {MODE_LABEL[row.mode]}</span></>}
      moreLabel={`Thao tác đối chiếu ${period(row)}`} details={<Space direction="vertical"><Button size="small" onClick={() => setDetailId(row.id)}>Xem chi tiết</Button>{row.status === "DRAFT" && <Button size="small" danger onClick={() => remove(row)}>Xóa đối chiếu</Button>}</Space>}>
      <MobileListValues items={[{ label: "Số dòng", value: row.totalRows }, { label: "Đã khớp", value: row.matchedRows }, { label: "Còn xử lý", value: row.pendingRows }]} /></MobileListItem>)}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có lần đối chiếu phù hợp" /> : <CommonTable<SessionSummary>
      tableKey="operations:daily-stock-reconciliation" rowKey="id" size="small" loading={query.isFetching} columns={columns} dataSource={rows} scroll={{ x: 1100 }}
      columnTools={{
        warehouse: { label: "Tìm kho", active: Boolean(params.warehouse), render: (close) => <TextColumnFilter label="Tìm mã hoặc tên kho" value={params.warehouse} close={close} onApply={(warehouse) => { setWarehouseDraft(warehouse ?? ""); update({ warehouse }); }} /> },
        supplier: { label: "Tìm NCC", active: Boolean(params.supplier), render: (close) => <TextColumnFilter label="Tìm mã hoặc tên NCC" value={params.supplier} close={close} onApply={(supplier) => { setSupplierDraft(supplier ?? ""); update({ supplier }); }} /> },
        date: { label: "Khoảng ngày giao", active: Boolean(params.from || params.to), render: (close) => <DateColumnFilter from={params.from} to={params.to} close={close} onApply={(from, to) => update({ from, to })} /> },
        mode: { label: "Loại hàng", active: Boolean(params.mode), render: (close) => <div className="common-table-filter-fields"><Select size="small" aria-label="Loại hàng" allowClear placeholder="Tất cả loại hàng" value={params.mode} style={{ width: 190 }} options={Object.entries(MODE_LABEL).map(([value, label]) => ({ value, label }))} onChange={(mode) => { update({ mode }); close(); }} /></div> },
        status: { label: "Trạng thái", active: params.tab !== "ALL", render: (close) => <div className="common-table-filter-fields"><Select size="small" aria-label="Trạng thái đối chiếu" value={params.tab} style={{ width: 180 }} options={TABS.map(({ key, label }) => ({ value: key, label }))} onChange={(tab: TabKey) => { update({ tab }); close(); }} /></div> },
      }}
      rowClassName={(row) => row.status === "DRAFT" && row.pendingRows > 0 ? "sales-row-attention" : ""}
      onRow={(row) => ({ onDoubleClick: () => setDetailId(row.id) })}
      locale={{ emptyText: "Không có lần đối chiếu phù hợp" }}
      pagination={{ current: params.page, pageSize: params.pageSize, total, showSizeChanger: true, onChange: (page, pageSize) => setParams((current) => ({ ...current, page, pageSize })) }} /> : null}
    {mobile && <MobileListToolbar openTool={activeTool} onToolChange={(tool) => { setActiveTool(tool); if (tool === "filter") { setWarehouseDraft(params.warehouse ?? ""); setSupplierDraft(params.supplier ?? ""); setModeDraft(params.mode); setTabDraft(params.tab); setDateDraft(params.from || params.to ? [params.from ? dayjs(params.from) : null, params.to ? dayjs(params.to) : null] : null); } }}
      tools={[{ key: "search", label: "Tìm kho hoặc NCC", icon: <SearchOutlined />, active: Boolean(params.keyword), content: search }, { key: "filter", label: "Lọc đối chiếu", icon: <FilterOutlined />, active: filtered, content: mobileFilter }]}
      actions={<><RefreshButton loading={loading} onClick={load} /><Upload accept=".xlsx" showUploadList={false} disabled={!lookupsQuery.data} beforeUpload={(file) => { startImport(file); return false; }}><Button size="small" type="text" disabled={!lookupsQuery.data} aria-label="Đối chiếu file NCC" icon={<UploadOutlined />} /></Upload></>}
      summary={mobileListSummary(query, total, filtered)}
      pagination={total > params.pageSize ? <Pagination size="small" simple current={params.page} pageSize={params.pageSize} total={total} disabled={query.isFetching} onChange={(page) => setParams((current) => ({ ...current, page }))} /> : null} />}
    <ReconciliationDrawer id={detailId} reloadKey={reloadKey} lookups={lookups} onClose={() => setDetailId(undefined)} onChanged={load} onDeleted={() => { setDetailId(undefined); void afterDelete(); }} onReplace={(target) => { setImportFile(undefined); setReplace(target); setImportOpen(true); }} />
    <ImportModal open={importOpen} lookups={lookups} initialFile={importFile} replace={replace} onClose={() => setImportOpen(false)} onDone={async (id) => { setImportOpen(false); await load(); setDetailId(id); setReloadKey((key) => key + 1); }} />
  </div>;
}
