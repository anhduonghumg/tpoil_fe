import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  DatePicker,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Popconfirm,
  Select,
  Skeleton,
  Space,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  ArrowLeftOutlined,
  DollarOutlined,
  EditOutlined,
  EyeOutlined,
  FilterOutlined,
  FileTextOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAppSession } from "../../shared/authz/AppSessionProvider";
import { PERMS } from "../../shared/authz/perms";
import { InsurancePaymentModal, PaymentStatusTag } from "./insurance-payments/InsurancePaymentModal";
import dayjs from "dayjs";
import { CustomerSelect } from "../../shared/ui/CustomerSelect";
import { CommonTable, TextColumnFilter } from "../../shared/ui/CommonTable";
import type { CommonColumnTool } from "../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../shared/ui/mobile";
import { notify } from "../../shared/lib/notification";
import { FileUploadField } from "./components";
import { operationsApi } from "./api";
import type { PagedResult, Vessel } from "./ship-master.types";
import type {
  AgentRegistration,
  CharterInsurance,
  CharterInspection,
  ShipCharterAppendix,
  ShipCharterContract,
  ShipCharterDashboard,
  ShipFreightRate,
} from "./ship-charter.types";
import {
  CONTRACT_STATUS_LABELS,
  DetailSection,
  FREIGHT_STATUS_LABELS,
  FilterButton,
  InfoGrid,
  MetaStrip,
  moneyInputProps,
  RefreshButton,
  REGISTRATION_STATUS_LABELS,
  SOURCE_LABELS,
  WorkflowPageHeader,
  WorkflowStatusTag,
  dateLabel,
  normalizeFormValues,
  numberLabel,
  toFormValues,
  useCharterOptions,
} from "./ship-charter-common";
import "./ship-charter-workflow.css";

const compactCustomer = (item: any) => ({ value: item.id, label: `${item.code ? `${item.code} - ` : ""}${item.name}` });
const compactVessel = (item: Vessel) => ({ value: item.id, label: `${item.name}${item.imoNo ? ` - IMO ${item.imoNo}` : ""}` });

export const ShipCharterDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [creatingId, setCreatingId] = useState<string>();
  const dashboard = useQuery<ShipCharterDashboard>({
    queryKey: ["operations", "ship-charter-dashboard"],
    queryFn: operationsApi.shipCharterDashboard,
  });
  const pending = useQuery<any>({
    queryKey: ["operations", "pending-term-charters"],
    queryFn: () => operationsApi.pendingTermCharterOrders({ page: 1, pageSize: 8 }),
  });
  const createMutation = useMutation({
    mutationFn: (purchaseOrderId: string) => operationsApi.createCharterOrderFromTerm(purchaseOrderId),
    onSuccess: async (row: any) => {
      notify.success("Đã tạo đơn thuê tàu nháp từ TERM.");
      await queryClient.invalidateQueries({ queryKey: ["operations", "pending-term-charters"] });
      navigate(`/operations/charter-orders/${row.id}`);
    },
    onSettled: () => setCreatingId(undefined),
  });
  const data = dashboard.data;
  const metrics = [
    { label: "Đơn TERM cần tạo", value: data?.termOrdersPending, hint: "Chưa có đơn thuê tàu", tone: "warning", href: "#pending-term" },
    { label: "Đơn thuê tàu nháp", value: data?.draftOrders, hint: "Cần bổ sung thông tin", tone: "normal", href: "/operations/charter-orders?status=DRAFT" },
    { label: "Chưa có phụ lục", value: data?.ordersWithoutAppendix, hint: "Đơn đang hoạt động", tone: "warning", href: "/operations/charter-orders" },
    { label: "Chờ bảo hiểm", value: data?.insurancePending, hint: "Đơn có yêu cầu bảo hiểm", tone: "danger", href: "/operations/charter-insurances" },
    { label: "Chờ giám định", value: data?.inspectionPending, hint: "Chưa đăng ký đơn vị", tone: "warning", href: "/operations/charter-inspections" },
    { label: "Chờ đại lý tàu", value: data?.agentPending, hint: "Chưa đăng ký đại lý", tone: "warning", href: "/operations/shipping-agent-registrations" },
    { label: "Tàu chưa đủ hồ sơ", value: data?.selectedVesselsNotReady, hint: "Đang được chọn trong đơn", tone: "danger", href: "/operations/vessel-documents" },
    { label: "Sắp đến laycan", value: data?.laycanSoon, hint: "Trong vòng 30 ngày", tone: "success", href: "/operations/charter-orders" },
  ];

  return (
    <main className="charter-page">
      <WorkflowPageHeader
        title="Dashboard thuê tàu"
        subtitle="Theo dõi đơn TERM, hồ sơ tàu và các đăng ký dịch vụ theo chuyến."
        action={
          <>
            <RefreshButton loading={dashboard.isFetching} onClick={() => { dashboard.refetch(); pending.refetch(); }} />
            <Button size="small" icon={<FileTextOutlined />} onClick={() => navigate("/operations/charter-orders")}>Danh sách đơn</Button>
            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => navigate("/operations/charter-orders/create")}>Tạo đơn trực tiếp</Button>
          </>
        }
      />
      {dashboard.isError ? <Alert type="error" showIcon message="Không tải được dashboard thuê tàu" /> : null}
      <section className="charter-dashboard-metrics">
        {metrics.map((metric) => (
          <button
            type="button"
            className={`charter-dashboard-metric ${metric.tone}${metric.value ? "" : " is-zero"}`}
            key={metric.label}
            onClick={() => metric.href.startsWith("#") ? document.querySelector(metric.href)?.scrollIntoView({ behavior: "smooth" }) : navigate(metric.href)}
          >
            <span>{metric.label}</span><strong>{metric.value ?? 0}</strong><small>{metric.hint}</small>
          </button>
        ))}
      </section>
      <DetailSection
        id="pending-term"
        title="Đơn TERM chờ thuê tàu"
        hint="Ưu tiên tạo đơn nháp để vận hành bổ sung tàu và giá thuê."
        extra={<Tag color={pending.data?.total ? "gold" : "default"}>{pending.data?.total ?? 0} đơn</Tag>}
      >
        <CommonTable<any>
          tableKey="operations:charter-dashboard:pending-term"
          size="small" rowKey="id" loading={pending.isLoading} pagination={false} dataSource={pending.data?.items ?? []}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có đơn TERM chờ thuê tàu" /> }}
          columns={[
            { title: "Mã TERM", key: "orderNo", dataIndex: "orderNo", width: 150 },
            { title: "Nhà cung cấp", key: "supplier", width: 120, render: (_, row) => row.supplier ? <Tooltip title={row.supplier.name}><span>{row.supplier.code || row.supplier.name}</span></Tooltip> : "-" },
            { title: "Hàng hóa", key: "products", width: 260, render: (_, row) => row.lines?.map((line: any) => line.product?.name).filter(Boolean).join(", ") || "-" },
            { title: "Số lượng", key: "totalQty", dataIndex: "totalQty", width: 130, align: "right", render: numberLabel },
            { title: "Ngày dự kiến", key: "expectedDate", dataIndex: "expectedDate", width: 110, render: dateLabel },
            { title: "", key: "actions", width: 100, className: "data-grid-actions", render: (_, row) => (
              <Popconfirm title="Tạo đơn thuê tàu nháp từ đơn TERM này?" onConfirm={() => { setCreatingId(row.id); createMutation.mutate(row.id); }}>
                <Button size="small" type="primary" icon={<ThunderboltOutlined />} loading={creatingId === row.id}>Tạo đơn</Button>
              </Popconfirm>
            ) },
          ]}
        />
      </DetailSection>
    </main>
  );
};

const ContractModal: React.FC<{
  open: boolean;
  row?: ShipCharterContract;
  onClose: () => void;
  onSaved: () => void;
}> = ({ open, row, onClose, onSaved }) => {
  const [form] = Form.useForm();
  const options = useCharterOptions();
  const mutation = useMutation({
    mutationFn: (values: any) => operationsApi.saveCharterContract(normalizeFormValues(values), row?.id),
    onSuccess: () => { notify.success("Đã lưu hợp đồng thuê tàu."); onSaved(); onClose(); },
  });
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue(row ? toFormValues(row as any) : { qtyBasis: "V15", status: "DRAFT", freightVatIncluded: false, lossRates: [] });
  }, [open, row, form]);
  return (
    <Modal className="charter-modal" open={open} width={900} title={row ? "Cập nhật hợp đồng thuê tàu" : "Thêm hợp đồng thuê tàu"} onCancel={onClose} onOk={() => form.submit()} confirmLoading={mutation.isPending} destroyOnHidden>
      <Form form={form} layout="vertical" size="small" onFinish={(values) => mutation.mutate(values)}>
        <div className="charter-form-grid three">
          <Form.Item name="contractNo" label="Số hợp đồng" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="ownerCustomerId" label="Chủ tàu" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" loading={options.owners.isLoading} options={(options.owners.data ?? []).map(compactCustomer)} /></Form.Item>
          <Form.Item name="status" label="Trạng thái"><Select options={Object.entries(CONTRACT_STATUS_LABELS).map(([value, label]) => ({ value, label }))} /></Form.Item>
          <Form.Item name="signedDate" label="Ngày ký"><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="effectiveFrom" label="Hiệu lực từ"><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="effectiveTo" label="Hiệu lực đến"><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="qtyBasis" label="Cơ sở số lượng"><Select options={[{ value: "V15", label: "V15" }, { value: "ACTUAL", label: "Thực tế" }]} /></Form.Item>
          <Form.Item name="defaultLaytimeHours" label="Laytime mặc định (giờ)"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="demurrageRatePerDay" label="Phí lưu tàu/ngày"><InputNumber {...moneyInputProps} /></Form.Item>
          <Form.Item name="paymentTermDays" label="Số ngày thanh toán"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="paymentTermText" label="Điều khoản thanh toán"><Input /></Form.Item>
          <Form.Item name="freightVatIncluded" label="Giá gồm VAT" valuePropName="checked"><Switch size="small" /></Form.Item>
        </div>
        <Form.Item name="fileUrl" label="File hợp đồng"><FileUploadField folder="operations/charter-contracts" /></Form.Item>
        <Form.List name="lossRates">
          {(fields, { add, remove }) => (
            <div className="charter-detail-section charter-loss-table">
              <div className="charter-detail-heading"><Typography.Title level={5}>Tỷ lệ hao hụt mặc định</Typography.Title><Button size="small" icon={<PlusOutlined />} onClick={() => add()}>Thêm dòng</Button></div>
              <Table size="small" pagination={false} rowKey="key" dataSource={fields} columns={[
                { title: "Nhóm hàng", render: (_, field: any) => <Form.Item name={[field.name, "productGroup"]} rules={[{ required: true }]}><Input /></Form.Item> },
                { title: "Hao hụt %", width: 160, render: (_, field: any) => <Form.Item name={[field.name, "lossRatePercent"]} rules={[{ required: true }]}><InputNumber min={0} style={{ width: "100%" }} /></Form.Item> },
                { title: "Ghi chú", render: (_, field: any) => <Form.Item name={[field.name, "note"]}><Input /></Form.Item> },
                { title: "", width: 56, render: (_, field: any) => <Button size="small" type="text" danger onClick={() => remove(field.name)}>Xóa</Button> },
              ]} />
            </div>
          )}
        </Form.List>
        <Form.Item name="note" label="Ghi chú"><Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} /></Form.Item>
      </Form>
    </Modal>
  );
};

type CharterFilterValues = Record<string, string | undefined>;
type CharterFilterField = { key: string; label: string; columnKey: string };
function charterTextTools(fields: CharterFilterField[], values: CharterFilterValues, change: (key: string, value?: string) => void): Record<string, CommonColumnTool> {
  return Object.fromEntries(fields.map((field) => [field.columnKey, { label: field.label, active: Boolean(values[field.key]), render: (close: () => void) => <TextColumnFilter label={field.label} value={values[field.key]} onApply={(value) => change(field.key, value)} close={close} /> }]));
}
function charterStatusTool(status: string | undefined, options: Record<string, string>, change: (status?: string) => void): CommonColumnTool {
  return { label: "Trạng thái", active: Boolean(status), render: (close) => <div className="common-table-filter-fields"><Select size="small" aria-label="Trạng thái" allowClear placeholder="Tất cả trạng thái" value={status} style={{ minWidth: 180 }} options={Object.entries(options).map(([value, label]) => ({ value, label }))} onChange={(value) => { change(value); close(); }} /></div> };
}
function MobileCharterFilterFields({ fields, values, apply }: { fields: CharterFilterField[]; values: CharterFilterValues; apply: (values: CharterFilterValues) => void }) {
  const [draft, setDraft] = useState(values);
  return <Space direction="vertical" style={{ width: "100%" }}>{fields.map((field) => <Input key={field.key} size="small" aria-label={field.label} placeholder={field.label} allowClear value={draft[field.key] ?? ""} onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))} />)}
    <Button size="small" type="primary" onClick={() => apply(Object.fromEntries(fields.map((field) => [field.key, draft[field.key]?.trim() || undefined])))}>Áp dụng</Button>
  </Space>;
}
function MobileCharterRecords({ query, keyword, setKeyword, page, setPage, pageSize, status, setStatus, statuses, placeholder, refresh, create, rows, fields, values, setValues }: {
  query: any; keyword: string; setKeyword: (value: string) => void; page: number; setPage: (value: number) => void; pageSize: number;
  status?: string; setStatus?: (value?: string) => void; statuses?: Record<string, string>; placeholder: string; refresh: () => void; create: () => void; rows: React.ReactNode;
  fields: CharterFilterField[]; values: CharterFilterValues; setValues: (values: CharterFilterValues) => void;
}) {
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [draft, setDraft] = useState(keyword);
  return <main className="charter-page">
    <MobileActiveFilters items={[
      keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => { setKeyword(""); setDraft(""); setPage(1); } } : null,
      status ? { key: "status", label: `Trạng thái: ${statuses?.[status] ?? status}`, onClear: () => { setStatus?.(undefined); setPage(1); } } : null,
      ...fields.filter((field) => values[field.key]).map((field) => ({ key: field.key, label: `${field.label}: ${values[field.key]}`, onClear: () => { setValues({ ...values, [field.key]: undefined }); setPage(1); } })),
    ]} />
    {query.isError && <Alert type="error" showIcon message="Không tải được danh sách." />}
    {!query.data && query.isPending ? <Skeleton active paragraph={{ rows: 4 }} /> : query.data ? query.data.items.length ? <MobileList>{rows}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có dữ liệu" /> : null}
    <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool} tools={[
      { key: "search", label: "Mở tìm kiếm", icon: <SearchOutlined />, active: Boolean(keyword), content: <Input.Search size="small" aria-label={placeholder} allowClear value={draft} placeholder={placeholder} onChange={(event) => { setDraft(event.target.value); if (!event.target.value) { setKeyword(""); setPage(1); } }} onSearch={(value) => { setKeyword(value.trim()); setPage(1); setActiveTool(null); }} /> },
      ...(statuses && setStatus ? [{ key: "status", label: "Lọc trạng thái", icon: <FilterOutlined />, active: Boolean(status), content: <Select size="small" aria-label="Trạng thái" allowClear placeholder="Tất cả trạng thái" value={status} style={{ width: "100%" }} options={Object.entries(statuses).map(([value, label]) => ({ value, label }))} onChange={(value: string | undefined) => { setStatus(value); setPage(1); setActiveTool(null); }} /> }] : []),
      { key: "columns", label: "Lọc theo cột", icon: <FilterOutlined />, active: fields.some((field) => Boolean(values[field.key])), content: <MobileCharterFilterFields key={activeTool === "columns" ? JSON.stringify(values) : "closed"} fields={fields} values={values} apply={(next) => { setValues(next); setPage(1); setActiveTool(null); }} /> },
    ]} actions={<><RefreshButton loading={query.isFetching} onClick={refresh} /><Button size="small" type="text" aria-label="Thêm mới" icon={<PlusOutlined />} onClick={create} /></>}
      summary={mobileListSummary(query, query.data?.total ?? 0, Boolean(keyword || status || fields.some((field) => values[field.key])))}
      pagination={(query.data?.total ?? 0) > pageSize ? <Pagination size="small" simple current={page} pageSize={pageSize} total={query.data?.total ?? 0} disabled={query.isFetching} onChange={setPage} /> : null} />
  </main>;
}

const CONTRACT_FILTER_FIELDS: CharterFilterField[] = [{ key: "contractNo", columnKey: "contractNo", label: "Số hợp đồng" }, { key: "ownerName", columnKey: "ownerName", label: "Chủ tàu" }];
const APPENDIX_FILTER_FIELDS: CharterFilterField[] = [{ key: "appendixNo", columnKey: "appendixNo", label: "Số phụ lục" }, { key: "contractNo", columnKey: "contractNo", label: "Số hợp đồng" }, { key: "vesselName", columnKey: "vesselName", label: "Tàu" }];
const FREIGHT_FILTER_FIELDS: CharterFilterField[] = [{ key: "rateCode", columnKey: "rateCode", label: "Mã giá" }, { key: "routeName", columnKey: "routeName", label: "Tuyến hoặc cảng" }, { key: "ownerName", columnKey: "ownerName", label: "Chủ tàu" }];
function CharterFilterTags({ fields, values, change, prefix }: { fields: CharterFilterField[]; values: CharterFilterValues; change: (key: string, value?: string) => void; prefix?: React.ReactNode }) {
  return <div className="charter-filter-tags">{prefix}{fields.filter((field) => values[field.key]).map((field) => <Tag key={field.key} closable onClose={() => change(field.key)}>{field.label}: {values[field.key]}</Tag>)}</div>;
}
const partyCode = (party?: { code?: string | null; name?: string | null } | null) =>
  party ? <Tooltip title={party.name}><span>{party.code || party.name}</span></Tooltip> : "-";

export const ShipCharterContractListPage: React.FC = () => {
  const mobile = useIsMobile();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(20); const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState<string>(); const [filterOpen, setFilterOpen] = useState(false); const [editing, setEditing] = useState<ShipCharterContract>(); const [modalOpen, setModalOpen] = useState(false);
  const [columnFilters, setColumnFilters] = useState<CharterFilterValues>({});
  const changeColumn = (key: string, value?: string) => { setColumnFilters((current) => ({ ...current, [key]: value })); setPage(1); };
  const query = useQuery<PagedResult<ShipCharterContract>>({ queryKey: ["operations", "charter-contracts", { page, pageSize, keyword, status, ...columnFilters }], queryFn: () => operationsApi.charterContracts({ page, pageSize, keyword, status, ...columnFilters }), placeholderData: (prev) => prev });
  const refresh = async () => queryClient.invalidateQueries({ queryKey: ["operations", "charter-contracts"] });
  const filter = <div className="charter-filter-panel"><Typography.Text strong>Trạng thái</Typography.Text><Select size="small" allowClear value={status} style={{ width: "100%", marginTop: 6 }} options={Object.entries(CONTRACT_STATUS_LABELS).map(([value, label]) => ({ value, label }))} onChange={(value) => { setStatus(value); setPage(1); setFilterOpen(false); }} /></div>;
  if (mobile) return <><MobileCharterRecords fields={CONTRACT_FILTER_FIELDS} values={columnFilters} setValues={setColumnFilters} query={query} keyword={keyword} setKeyword={setKeyword} page={page} setPage={setPage} pageSize={pageSize} status={status} setStatus={setStatus} statuses={CONTRACT_STATUS_LABELS} placeholder="Tìm số hợp đồng hoặc chủ tàu" refresh={refresh} create={() => { setEditing(undefined); setModalOpen(true); }} rows={(query.data?.items ?? []).map((row) => <MobileListItem key={row.id} title={row.contractNo} status={<WorkflowStatusTag status={row.status} labels={CONTRACT_STATUS_LABELS} />}
    description={<><span>{row.owner?.name || "Chưa có chủ tàu"}</span><span>Hiệu lực: {dateLabel(row.effectiveFrom)} – {dateLabel(row.effectiveTo)}</span></>}
    moreLabel={`Thao tác ${row.contractNo}`} details={<Space direction="vertical"><Button size="small" onClick={() => navigate(`/operations/charter-contracts/${row.id}`)}>Xem chi tiết</Button><Button size="small" onClick={() => { setEditing(row); setModalOpen(true); }}>Sửa</Button></Space>}>
    <MobileListValues items={[{ label: "Ngày ký", value: dateLabel(row.signedDate) }, { label: "Phụ lục", value: row._count?.appendices ?? 0 }]} /></MobileListItem>)} /><ContractModal open={modalOpen} row={editing} onClose={() => setModalOpen(false)} onSaved={refresh} /></>;
  return (
    <main className="charter-page">
      <WorkflowPageHeader title="Hợp đồng thuê tàu" subtitle="Hợp đồng nguyên tắc với chủ tàu và điều kiện mặc định." action={<><Input.Search className="page-shell-search" size="small" allowClear placeholder="Tìm số hợp đồng hoặc chủ tàu" onSearch={(value) => { setKeyword(value.trim()); setPage(1); }} /><FilterButton count={Number(Boolean(status))} open={filterOpen} onOpenChange={setFilterOpen} content={filter} /><RefreshButton loading={query.isFetching} onClick={refresh} /><Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => { setEditing(undefined); setModalOpen(true); }}>Thêm hợp đồng</Button></>} />
      <CharterFilterTags fields={CONTRACT_FILTER_FIELDS} values={columnFilters} change={changeColumn} prefix={status ? <Tag closable onClose={() => { setStatus(undefined); setPage(1); }}>Trạng thái: {CONTRACT_STATUS_LABELS[status as keyof typeof CONTRACT_STATUS_LABELS]}</Tag> : null} />
      <div className="charter-table"><CommonTable<ShipCharterContract> tableKey="operations:charter-contracts" columnTools={{ ...charterTextTools(CONTRACT_FILTER_FIELDS, columnFilters, changeColumn), status: charterStatusTool(status, CONTRACT_STATUS_LABELS, (value) => { setStatus(value); setPage(1); }) }} size="small" rowKey="id" loading={query.isLoading || query.isFetching} dataSource={query.data?.items ?? []} onRow={(row) => ({ onClick: () => navigate(`/operations/charter-contracts/${row.id}`) })} pagination={{ current: page, pageSize, total: query.data?.total ?? 0, showSizeChanger: true, onChange: (p, ps) => { setPage(p); setPageSize(ps); } }} columns={[
        { title: "Số hợp đồng", key: "contractNo", dataIndex: "contractNo", width: 170, fixed: "left", render: (value: string) => <Typography.Text strong style={{ fontSize: 12 }}>{value}</Typography.Text> },
        { title: "Chủ tàu", key: "ownerName", width: 130, render: (_, row) => partyCode(row.owner) },
        { title: "Ngày ký", key: "signedDate", dataIndex: "signedDate", width: 100, render: dateLabel },
        { title: "Hiệu lực", key: "effective", width: 180, render: (_, row) => `${dateLabel(row.effectiveFrom)} – ${dateLabel(row.effectiveTo)}` },
        { title: "Cơ sở SL", key: "qtyBasis", dataIndex: "qtyBasis", width: 90, render: (value: string) => value === "ACTUAL" ? "Thực tế" : value },
        { title: "Phụ lục", key: "appendices", width: 80, align: "right", render: (_, row) => row._count?.appendices ?? 0 },
        { title: "File", key: "file", width: 70, render: (_, row) => row.fileUrl ? <Tag color="green">Có</Tag> : <Tag color="red">Thiếu</Tag> },
        { title: "Trạng thái", key: "status", width: 120, render: (_, row) => <WorkflowStatusTag status={row.status} labels={CONTRACT_STATUS_LABELS} /> },
        { title: "", key: "actions", width: 70, fixed: "right", className: "data-grid-actions", render: (_, row) => <Space size={2}><Tooltip title="Chi tiết"><Button size="small" type="text" icon={<EyeOutlined />} onClick={(e) => { e.stopPropagation(); navigate(`/operations/charter-contracts/${row.id}`); }} /></Tooltip><Tooltip title="Sửa"><Button size="small" type="text" icon={<EditOutlined />} onClick={(e) => { e.stopPropagation(); setEditing(row); setModalOpen(true); }} /></Tooltip></Space> },
      ]} /></div>
      <ContractModal open={modalOpen} row={editing} onClose={() => setModalOpen(false)} onSaved={refresh} />
    </main>
  );
};

export const ShipCharterContractDetailPage: React.FC = () => {
  const { id } = useParams(); const navigate = useNavigate(); const [editing, setEditing] = useState(false); const queryClient = useQueryClient();
  const query = useQuery<ShipCharterContract>({ queryKey: ["operations", "charter-contract", id], queryFn: () => operationsApi.charterContract(id!), enabled: Boolean(id) });
  const row = query.data;
  if (!row) return <main className="charter-page">{query.isError ? <Alert type="error" showIcon message="Không tải được hợp đồng" /> : <Skeleton active paragraph={{ rows: 6 }} />}</main>;
  return <main className="charter-page"><WorkflowPageHeader title={row.contractNo} badges={<WorkflowStatusTag status={row.status} labels={CONTRACT_STATUS_LABELS} />} subtitle={row.owner?.name} action={<><Button size="small" icon={<ArrowLeftOutlined />} onClick={() => navigate("/operations/charter-contracts")}>Danh sách</Button><Button size="small" type="primary" icon={<EditOutlined />} onClick={() => setEditing(true)}>Sửa</Button></>} />
    <MetaStrip items={[
      { label: "Ngày ký", value: dateLabel(row.signedDate) },
      { label: "Hiệu lực", value: `${dateLabel(row.effectiveFrom)} – ${dateLabel(row.effectiveTo)}` },
      { label: "Phụ lục", value: row.appendices?.length ?? 0 },
      { label: "Đơn thuê tàu", value: row.orders?.length ?? 0 },
      { label: "Bảng giá", value: row.freightRates?.length ?? 0 },
      { label: "File hợp đồng", value: row.fileUrl ? "Đã có" : "Thiếu", tone: row.fileUrl ? "success" : "danger" },
    ]} />
    <DetailSection title="Điều kiện hợp đồng" extra={row.fileUrl ? <Typography.Link href={row.fileUrl} target="_blank">Xem hợp đồng</Typography.Link> : null}><InfoGrid items={[
      { label: "Chủ tàu", value: row.owner?.name },
      { label: "Cơ sở số lượng", value: row.qtyBasis === "ACTUAL" ? "Thực tế" : row.qtyBasis },
      { label: "Giá cước", value: row.freightVatIncluded ? "Đã gồm VAT" : "Chưa gồm VAT" },
      { label: "Laytime mặc định", value: row.defaultLaytimeHours != null ? `${numberLabel(row.defaultLaytimeHours)} giờ` : "-" },
      { label: "Phí lưu tàu/ngày", value: numberLabel(row.demurrageRatePerDay), numeric: true },
      { label: "Thanh toán", value: row.paymentTermText || (row.paymentTermDays != null ? `${row.paymentTermDays} ngày` : "-") },
      { label: "Ghi chú", value: row.note, span: "all" },
    ]} /></DetailSection>
    <DetailSection title="Tỷ lệ hao hụt mặc định" hint={`${row.lossRates?.length ?? 0} nhóm hàng`}><CommonTable<any> tableKey="operations:charter-contract:loss-rates" size="small" rowKey={(item) => item.id || item.productGroup} pagination={false} dataSource={row.lossRates ?? []} columns={[{ title: "Nhóm hàng", key: "productGroup", dataIndex: "productGroup", width: 220 }, { title: "Tỷ lệ %", key: "lossRatePercent", dataIndex: "lossRatePercent", width: 110, align: "right", render: numberLabel }, { title: "Ghi chú", key: "note", dataIndex: "note", width: 320, render: (value) => value || "-" }]} /></DetailSection>
    <DetailSection title="Phụ lục hợp đồng" hint={`${row.appendices?.length ?? 0} phụ lục`}><CommonTable<any> tableKey="operations:charter-contract:appendices" className="charter-table" size="small" rowKey="id" pagination={false} dataSource={row.appendices ?? []} onRow={(item) => ({ onClick: () => navigate(`/operations/charter-appendices/${item.id}`) })} columns={[{ title: "Số phụ lục", key: "appendixNo", dataIndex: "appendixNo", width: 170 }, { title: "Ngày", key: "appendixDate", dataIndex: "appendixDate", width: 100, render: dateLabel }, { title: "Tàu", key: "vessel", width: 170, render: (_, item) => item.vessel?.name || "-" }, { title: "Laycan", key: "laycan", width: 180, render: (_, item) => `${dateLabel(item.laycanFrom)} – ${dateLabel(item.laycanTo)}` }]} /></DetailSection>
    <ContractModal open={editing} row={row} onClose={() => setEditing(false)} onSaved={async () => queryClient.invalidateQueries({ queryKey: ["operations", "charter-contract", id] })} />
  </main>;
};

const AppendixModal: React.FC<{ open: boolean; row?: ShipCharterAppendix; onClose: () => void; onSaved: () => void }> = ({ open, row, onClose, onSaved }) => {
  const [form] = Form.useForm(); const [ownerId, setOwnerId] = useState<string>(); const baseOptions = useCharterOptions(ownerId);
  const mutation = useMutation({ mutationFn: (values: any) => operationsApi.saveCharterAppendix(normalizeFormValues(values), row?.id), onSuccess: () => { notify.success("Đã lưu phụ lục hợp đồng."); onSaved(); onClose(); } });
  useEffect(() => { if (!open) return; form.resetFields(); form.setFieldsValue(row ? toFormValues(row as any) : { appendixDate: dayjs(), plannedQtyUnit: "LITER", qtyBasis: "V15", vatIncluded: false }); setOwnerId(row?.contract?.ownerCustomerId); }, [open, row, form]);
  const onContractChange = (contractId?: string) => { const contract = baseOptions.contracts.data?.find((item) => item.id === contractId); setOwnerId(contract?.ownerCustomerId); form.setFieldsValue({ vesselId: undefined, qtyBasis: contract?.qtyBasis || "V15", vatIncluded: contract?.freightVatIncluded || false, paymentTermText: contract?.paymentTermText }); };
  return <Modal className="charter-modal" open={open} width={920} title={row ? "Cập nhật phụ lục hợp đồng" : "Thêm phụ lục hợp đồng"} onCancel={onClose} onOk={() => form.submit()} confirmLoading={mutation.isPending} destroyOnHidden><Form form={form} layout="vertical" size="small" onFinish={(values) => mutation.mutate(values)}>
    <div className="charter-form-grid three"><Form.Item name="contractId" label="Hợp đồng" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" options={(baseOptions.contracts.data ?? []).map((item) => ({ value: item.id, label: `${item.contractNo} - ${item.owner?.name || ""}` }))} onChange={onContractChange} /></Form.Item><Form.Item name="appendixNo" label="Số phụ lục" rules={[{ required: true }]}><Input /></Form.Item><Form.Item name="appendixDate" label="Ngày phụ lục" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item>
    <Form.Item name="vesselId" label="Tàu"><Select showSearch allowClear optionFilterProp="label" disabled={!ownerId} loading={baseOptions.vessels.isLoading} options={(baseOptions.vessels.data ?? []).map(compactVessel)} /></Form.Item><Form.Item name="productId" label="Sản phẩm"><Select showSearch allowClear optionFilterProp="label" options={(baseOptions.products.data ?? []).map((item: any) => ({ value: item.id, label: `${item.code ? `${item.code} - ` : ""}${item.name}` }))} /></Form.Item><Form.Item name="receivingWarehouseId" label="Kho nhận"><Select showSearch allowClear optionFilterProp="label" options={(baseOptions.warehouses.data ?? []).map((item: any) => ({ value: item.id, label: `${item.code} - ${item.name}` }))} /></Form.Item>
    <Form.Item name="cargoName" label="Tên hàng"><Input /></Form.Item><Form.Item name="plannedQty" label="Số lượng"><InputNumber {...moneyInputProps} /></Form.Item><Form.Item name="plannedQtyUnit" label="Đơn vị"><Select options={[{ value: "LITER", label: "Lít" }, { value: "KG", label: "Kg" }, { value: "MT", label: "Tấn" }]} /></Form.Item><Form.Item name="qtyTolerancePercent" label="Dung sai %"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item><Form.Item name="loadingPort" label="Cảng xếp"><Input /></Form.Item><Form.Item name="dischargePort" label="Cảng dỡ"><Input /></Form.Item><Form.Item name="laycanFrom" label="Laycan từ"><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item><Form.Item name="laycanTo" label="Laycan đến"><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item><Form.Item name="freightRateVndPerLiter" label="Giá thuê VND/lít"><InputNumber {...moneyInputProps} /></Form.Item><Form.Item name="lossRatePercent" label="Hao hụt %"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item><Form.Item name="qtyBasis" label="Cơ sở số lượng"><Select options={[{ value: "V15", label: "V15" }, { value: "ACTUAL", label: "Thực tế" }]} /></Form.Item><Form.Item name="vatIncluded" label="Giá gồm VAT" valuePropName="checked"><Switch size="small" /></Form.Item><Form.Item name="vatRate" label="VAT %"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item><Form.Item name="deliveryMethod" label="Phương thức giao"><Input /></Form.Item></div>
    <Form.Item name="paymentTermText" label="Điều khoản thanh toán"><Input /></Form.Item><Form.Item name="fileUrl" label="File phụ lục"><FileUploadField folder="operations/charter-appendices" /></Form.Item><Form.Item name="note" label="Ghi chú"><Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} /></Form.Item>
  </Form></Modal>;
};

export const ShipCharterAppendixListPage: React.FC = () => {
  const mobile = useIsMobile();
  const navigate = useNavigate(); const queryClient = useQueryClient(); const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(20); const [keyword, setKeyword] = useState(""); const [editing, setEditing] = useState<ShipCharterAppendix>(); const [open, setOpen] = useState(false);
  const [columnFilters, setColumnFilters] = useState<CharterFilterValues>({});
  const changeColumn = (key: string, value?: string) => { setColumnFilters((current) => ({ ...current, [key]: value })); setPage(1); };
  const query = useQuery<PagedResult<ShipCharterAppendix>>({ queryKey: ["operations", "charter-appendices", { page, pageSize, keyword, ...columnFilters }], queryFn: () => operationsApi.charterAppendices({ page, pageSize, keyword, ...columnFilters }), placeholderData: (prev) => prev }); const refresh = async () => queryClient.invalidateQueries({ queryKey: ["operations", "charter-appendices"] });
  if (mobile) return <><MobileCharterRecords fields={APPENDIX_FILTER_FIELDS} values={columnFilters} setValues={setColumnFilters} query={query} keyword={keyword} setKeyword={setKeyword} page={page} setPage={setPage} pageSize={pageSize} placeholder="Tìm số phụ lục" refresh={refresh} create={() => { setEditing(undefined); setOpen(true); }} rows={(query.data?.items ?? []).map((row) => <MobileListItem key={row.id} title={row.appendixNo}
    description={<><span>{row.contract?.contractNo || "—"} · {row.contract?.owner?.name || "—"}</span><span>{row.vessel?.name || "—"} · {row.loadingPort || "—"} → {row.dischargePort || "—"}</span></>}
    moreLabel={`Thao tác ${row.appendixNo}`} details={<Space direction="vertical"><Button size="small" onClick={() => navigate(`/operations/charter-appendices/${row.id}`)}>Xem chi tiết</Button><Button size="small" onClick={() => { setEditing(row); setOpen(true); }}>Sửa</Button>{row.fileUrl && <Typography.Link href={row.fileUrl} target="_blank">Xem file</Typography.Link>}</Space>}>
    <MobileListValues items={[{ label: "Laycan", value: `${dateLabel(row.laycanFrom)} – ${dateLabel(row.laycanTo)}` }, { label: "Giá thuê", value: `${numberLabel(row.freightRateVndPerLiter)} VND/lít` }]} /></MobileListItem>)} /><AppendixModal open={open} row={editing} onClose={() => setOpen(false)} onSaved={refresh} /></>;
  return <main className="charter-page"><WorkflowPageHeader title="Phụ lục hợp đồng thuê tàu" subtitle="Điều kiện chính thức theo từng chuyến tàu." action={<><Input.Search className="page-shell-search" size="small" allowClear placeholder="Tìm số phụ lục" onSearch={(value) => { setKeyword(value.trim()); setPage(1); }} /><RefreshButton loading={query.isFetching} onClick={refresh} /><Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => { setEditing(undefined); setOpen(true); }}>Thêm phụ lục</Button></>} /><CharterFilterTags fields={APPENDIX_FILTER_FIELDS} values={columnFilters} change={changeColumn} /><div className="charter-table"><CommonTable<ShipCharterAppendix> tableKey="operations:charter-appendices" columnTools={charterTextTools(APPENDIX_FILTER_FIELDS, columnFilters, changeColumn)} size="small" rowKey="id" loading={query.isLoading || query.isFetching} dataSource={query.data?.items ?? []} onRow={(row) => ({ onClick: () => navigate(`/operations/charter-appendices/${row.id}`) })} pagination={{ current: page, pageSize, total: query.data?.total ?? 0, showSizeChanger: true, onChange: (p, ps) => { setPage(p); setPageSize(ps); } }} columns={[
    { title: "Số phụ lục", key: "appendixNo", dataIndex: "appendixNo", width: 160, fixed: "left", render: (value: string) => <Typography.Text strong style={{ fontSize: 12 }}>{value}</Typography.Text> }, { title: "Hợp đồng", key: "contractNo", render: (_, row) => row.contract?.contractNo || "-", width: 150 }, { title: "Chủ tàu", key: "owner", width: 110, render: (_, row) => partyCode(row.contract?.owner) }, { title: "Tàu", key: "vesselName", render: (_, row) => row.vessel?.name || "-", width: 150 }, { title: "Tuyến", key: "route", render: (_, row) => `${row.loadingPort || "-"} → ${row.dischargePort || "-"}`, width: 200 }, { title: "Laycan", key: "laycan", render: (_, row) => `${dateLabel(row.laycanFrom)} – ${dateLabel(row.laycanTo)}`, width: 170 }, { title: "Giá VND/lít", key: "freightRateVndPerLiter", dataIndex: "freightRateVndPerLiter", width: 110, align: "right", render: numberLabel }, { title: "File", key: "file", width: 70, render: (_, row) => row.fileUrl ? <Tag color="green">Có</Tag> : <Tag color="red">Thiếu</Tag> }, { title: "", key: "actions", width: 44, fixed: "right", className: "data-grid-actions", render: (_, row) => <Tooltip title="Sửa"><Button size="small" type="text" icon={<EditOutlined />} onClick={(e) => { e.stopPropagation(); setEditing(row); setOpen(true); }} /></Tooltip> },
  ]} /></div><AppendixModal open={open} row={editing} onClose={() => setOpen(false)} onSaved={refresh} /></main>;
};

export const ShipCharterAppendixDetailPage: React.FC = () => {
  const { id } = useParams(); const navigate = useNavigate(); const queryClient = useQueryClient(); const [open, setOpen] = useState(false); const query = useQuery<ShipCharterAppendix>({ queryKey: ["operations", "charter-appendix", id], queryFn: () => operationsApi.charterAppendix(id!), enabled: Boolean(id) }); const row = query.data;
  if (!row) return <main className="charter-page">{query.isError ? <Alert type="error" showIcon message="Không tải được phụ lục" /> : <Skeleton active paragraph={{ rows: 6 }} />}</main>;
  return <main className="charter-page"><WorkflowPageHeader title={row.appendixNo} subtitle={`Hợp đồng ${row.contract?.contractNo || "-"} · ngày ${dateLabel(row.appendixDate)}`} action={<><Button size="small" icon={<ArrowLeftOutlined />} onClick={() => navigate("/operations/charter-appendices")}>Danh sách</Button><Button size="small" type="primary" icon={<EditOutlined />} onClick={() => setOpen(true)}>Sửa</Button></>} />
    <MetaStrip items={[
      { label: "Chủ tàu", value: row.contract?.owner?.name || "-" },
      { label: "Tàu", value: row.vessel?.name || "-" },
      { label: "Số lượng", value: `${numberLabel(row.plannedQty)} ${row.plannedQtyUnit ?? ""}` },
      { label: "Giá thuê VND/lít", value: numberLabel(row.freightRateVndPerLiter) },
      { label: "Laycan", value: `${dateLabel(row.laycanFrom)} – ${dateLabel(row.laycanTo)}` },
      { label: "File ký", value: row.fileUrl ? "Đã có" : "Thiếu", tone: row.fileUrl ? "success" : "danger" },
    ]} />
    <DetailSection title="Điều kiện chuyến" extra={row.fileUrl ? <Typography.Link href={row.fileUrl} target="_blank">Xem file ký</Typography.Link> : null}><InfoGrid items={[
      { label: "Hàng hóa", value: row.product?.name || row.cargoName },
      { label: "Kho nhận", value: row.receivingWarehouse ? <Tooltip title={row.receivingWarehouse.name}>{row.receivingWarehouse.code}</Tooltip> : "-" },
      { label: "Tuyến", value: `${row.loadingPort || "-"} → ${row.dischargePort || "-"}` },
      { label: "Dung sai", value: row.qtyTolerancePercent != null ? `${numberLabel(row.qtyTolerancePercent)}%` : "-" },
      { label: "Hao hụt", value: row.lossRatePercent != null ? `${numberLabel(row.lossRatePercent)}%` : "-" },
      { label: "Cơ sở số lượng", value: row.qtyBasis === "ACTUAL" ? "Thực tế" : row.qtyBasis },
      { label: "VAT", value: row.vatIncluded ? `Đã gồm${row.vatRate ? ` ${Number(row.vatRate)}%` : ""}` : "Chưa gồm" },
      { label: "Phương thức giao", value: (row as any).deliveryMethod },
      { label: "Điều khoản thanh toán", value: row.paymentTermText, span: 2 },
      { label: "Ghi chú", value: row.note, span: "all" },
    ]} /></DetailSection><AppendixModal open={open} row={row} onClose={() => setOpen(false)} onSaved={async () => queryClient.invalidateQueries({ queryKey: ["operations", "charter-appendix", id] })} /></main>;
};

const FreightRateModal: React.FC<{ open: boolean; row?: ShipFreightRate; onClose: () => void; onSaved: () => void }> = ({ open, row, onClose, onSaved }) => {
  const [form] = Form.useForm(); const ownerId = Form.useWatch("ownerCustomerId", form); const options = useCharterOptions(ownerId); const mutation = useMutation({ mutationFn: (values: any) => operationsApi.saveFreightRate(normalizeFormValues(values), row?.id), onSuccess: () => { notify.success("Đã lưu bảng giá thuê tàu."); onSaved(); onClose(); } });
  useEffect(() => { if (!open) return; form.resetFields(); form.setFieldsValue(row ? toFormValues(row as any) : { rateCode: `FR-${dayjs().format("YYYYMMDD-HHmm")}`, sourceType: "MANUAL", qtyBasis: "V15", rateUnit: "VND_PER_LITER", currency: "VND", vatIncluded: false, status: "ACTIVE", effectiveFrom: dayjs() }); }, [open, row, form]);
  return <Modal className="charter-modal" open={open} width={900} title={row ? "Cập nhật bảng giá" : "Thêm bảng giá thuê tàu"} onCancel={onClose} onOk={() => form.submit()} confirmLoading={mutation.isPending} destroyOnHidden><Form form={form} layout="vertical" size="small" onFinish={(values) => mutation.mutate(values)}><div className="charter-form-grid three"><Form.Item name="rateCode" label="Mã bảng giá" rules={[{ required: true }]}><Input /></Form.Item><Form.Item name="sourceType" label="Nguồn giá"><Select options={(["MANUAL", "CONTRACT", "APPENDIX"] as const).map((value) => ({ value, label: SOURCE_LABELS[value] }))} /></Form.Item><Form.Item name="status" label="Trạng thái"><Select options={Object.entries(FREIGHT_STATUS_LABELS).map(([value, label]) => ({ value, label }))} /></Form.Item><Form.Item name="ownerCustomerId" label="Chủ tàu"><CustomerSelect size="small" customerRole="SHIP_OWNER" /></Form.Item><Form.Item name="vesselId" label="Tàu"><Select showSearch allowClear disabled={!ownerId} optionFilterProp="label" options={(options.vessels.data ?? []).map(compactVessel)} /></Form.Item><Form.Item name="contractId" label="Hợp đồng"><Select showSearch allowClear optionFilterProp="label" options={(options.contracts.data ?? []).map((item) => ({ value: item.id, label: item.contractNo }))} /></Form.Item><Form.Item name="routeName" label="Tên tuyến"><Input /></Form.Item><Form.Item name="loadingPort" label="Cảng xếp" rules={[{ required: true }]}><Input /></Form.Item><Form.Item name="dischargePort" label="Cảng dỡ" rules={[{ required: true }]}><Input /></Form.Item><Form.Item name="productGroup" label="Nhóm hàng"><Input /></Form.Item><Form.Item name="productId" label="Sản phẩm"><Select showSearch allowClear optionFilterProp="label" options={(options.products.data ?? []).map((item: any) => ({ value: item.id, label: `${item.code ? `${item.code} - ` : ""}${item.name}` }))} /></Form.Item><Form.Item name="qtyBasis" label="Cơ sở số lượng"><Select options={[{ value: "V15", label: "V15" }, { value: "ACTUAL", label: "Thực tế" }]} /></Form.Item><Form.Item name="freightRateVndPerLiter" label="Giá VND/lít" rules={[{ required: true }]}><InputNumber {...moneyInputProps} /></Form.Item><Form.Item name="allowedLossRatePercent" label="Hao hụt cho phép %"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item><Form.Item name="vatRate" label="VAT %"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item><Form.Item name="vatIncluded" label="Giá gồm VAT" valuePropName="checked"><Switch size="small" /></Form.Item><Form.Item name="effectiveFrom" label="Hiệu lực từ" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item><Form.Item name="effectiveTo" label="Hiệu lực đến"><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item></div><Form.Item name="note" label="Ghi chú"><Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} /></Form.Item></Form></Modal>;
};

export const ShipFreightRatePage: React.FC = () => {
  const mobile = useIsMobile();
  const queryClient = useQueryClient(); const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(20); const [keyword, setKeyword] = useState(""); const [editing, setEditing] = useState<ShipFreightRate>(); const [open, setOpen] = useState(false); const [status, setStatus] = useState<string>(); const [filterOpen, setFilterOpen] = useState(false);
  const [columnFilters, setColumnFilters] = useState<CharterFilterValues>({});
  const changeColumn = (key: string, value?: string) => { setColumnFilters((current) => ({ ...current, [key]: value })); setPage(1); };
  const query = useQuery<PagedResult<ShipFreightRate>>({ queryKey: ["operations", "freight-rates", { page, pageSize, keyword, status, ...columnFilters }], queryFn: () => operationsApi.freightRates({ page, pageSize, keyword, status, ...columnFilters }), placeholderData: (prev) => prev }); const refresh = async () => queryClient.invalidateQueries({ queryKey: ["operations", "freight-rates"] });
  const filter = <div className="charter-filter-panel"><Typography.Text strong>Trạng thái</Typography.Text><Select size="small" allowClear value={status} style={{ width: "100%", marginTop: 6 }} options={Object.entries(FREIGHT_STATUS_LABELS).map(([value, label]) => ({ value, label }))} onChange={(value) => { setStatus(value); setPage(1); setFilterOpen(false); }} /></div>;
  if (mobile) return <><MobileCharterRecords fields={FREIGHT_FILTER_FIELDS} values={columnFilters} setValues={setColumnFilters} query={query} keyword={keyword} setKeyword={setKeyword} page={page} setPage={setPage} pageSize={pageSize} status={status} setStatus={setStatus} statuses={FREIGHT_STATUS_LABELS} placeholder="Tìm mã giá, tuyến hoặc nhóm hàng" refresh={refresh} create={() => { setEditing(undefined); setOpen(true); }} rows={(query.data?.items ?? []).map((row) => <MobileListItem key={row.id} title={row.rateCode} status={<WorkflowStatusTag status={row.status} labels={FREIGHT_STATUS_LABELS} />}
    description={<><span>{row.routeName || `${row.loadingPort} → ${row.dischargePort}`}</span><span>{row.owner?.name || "Áp dụng chung"} · {row.vessel?.name || "Tất cả tàu"}</span></>}
    moreLabel={`Sửa ${row.rateCode}`} details={<Button size="small" onClick={() => { setEditing(row); setOpen(true); }}>Sửa</Button>}>
    <MobileListValues items={[{ label: "Hàng hóa", value: row.product?.name || row.productGroup || "Tất cả" }, { label: "Giá thuê", value: `${numberLabel(row.freightRateVndPerLiter)} VND/lít` }, { label: "Hao hụt", value: `${numberLabel(row.allowedLossRatePercent)} %` }, { label: "Hiệu lực", value: `${dateLabel(row.effectiveFrom)} – ${dateLabel(row.effectiveTo)}` }]} /></MobileListItem>)} /><FreightRateModal open={open} row={editing} onClose={() => setOpen(false)} onSaved={refresh} /></>;
  return <main className="charter-page"><WorkflowPageHeader title="Bảng giá thuê tàu" subtitle="Giá cước mặc định theo tuyến, chủ tàu, tàu và mặt hàng." action={<><Input.Search className="page-shell-search" size="small" allowClear placeholder="Tìm mã giá, tuyến hoặc nhóm hàng" onSearch={(value) => { setKeyword(value.trim()); setPage(1); }} /><FilterButton count={Number(Boolean(status))} open={filterOpen} onOpenChange={setFilterOpen} content={filter} /><RefreshButton loading={query.isFetching} onClick={refresh} /><Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => { setEditing(undefined); setOpen(true); }}>Thêm bảng giá</Button></>} /><CharterFilterTags fields={FREIGHT_FILTER_FIELDS} values={columnFilters} change={changeColumn} prefix={status ? <Tag closable onClose={() => setStatus(undefined)}>Trạng thái: {FREIGHT_STATUS_LABELS[status as keyof typeof FREIGHT_STATUS_LABELS]}</Tag> : null} /><div className="charter-table"><CommonTable<ShipFreightRate> tableKey="operations:freight-rates" columnTools={{ ...charterTextTools(FREIGHT_FILTER_FIELDS, columnFilters, changeColumn), status: charterStatusTool(status, FREIGHT_STATUS_LABELS, (value) => { setStatus(value); setPage(1); }) }} size="small" rowKey="id" loading={query.isLoading || query.isFetching} dataSource={query.data?.items ?? []} pagination={{ current: page, pageSize, total: query.data?.total ?? 0, showSizeChanger: true, onChange: (p, ps) => { setPage(p); setPageSize(ps); } }} columns={[
    { title: "Mã giá", key: "rateCode", dataIndex: "rateCode", width: 150, fixed: "left", render: (value: string) => <Typography.Text strong style={{ fontSize: 12 }}>{value}</Typography.Text> }, { title: "Nguồn", key: "sourceType", dataIndex: "sourceType", width: 90, render: (value) => SOURCE_LABELS[value as keyof typeof SOURCE_LABELS] }, { title: "Tuyến", key: "routeName", width: 220, render: (_, row) => row.routeName || `${row.loadingPort} → ${row.dischargePort}` }, { title: "Chủ tàu", key: "ownerName", width: 110, render: (_, row) => row.owner ? partyCode(row.owner) : <Typography.Text type="secondary" style={{ fontSize: 12 }}>Áp dụng chung</Typography.Text> }, { title: "Tàu", key: "vessel", width: 140, render: (_, row) => row.vessel?.name || "Tất cả" }, { title: "Hàng hóa", key: "product", width: 150, render: (_, row) => row.product?.name || row.productGroup || "Tất cả" }, { title: "Giá VND/lít", key: "freightRateVndPerLiter", dataIndex: "freightRateVndPerLiter", width: 110, align: "right", render: numberLabel }, { title: "Hao hụt %", key: "allowedLossRatePercent", dataIndex: "allowedLossRatePercent", width: 90, align: "right", render: numberLabel }, { title: "Hiệu lực", key: "effective", width: 170, render: (_, row) => `${dateLabel(row.effectiveFrom)} – ${dateLabel(row.effectiveTo)}` }, { title: "Trạng thái", key: "status", width: 120, render: (_, row) => <WorkflowStatusTag status={row.status} labels={FREIGHT_STATUS_LABELS} /> }, { title: "", key: "actions", width: 44, fixed: "right", className: "data-grid-actions", render: (_, row) => <Tooltip title="Sửa"><Button size="small" type="text" icon={<EditOutlined />} onClick={() => { setEditing(row); setOpen(true); }} /></Tooltip> },
  ]} /></div><FreightRateModal open={open} row={editing} onClose={() => setOpen(false)} onSaved={refresh} /></main>;
};

type RegistrationKind = "insurance" | "inspection" | "agent";
const registrationConfig = {
  insurance: { title: "Bảo hiểm hàng hóa", subtitle: "Đơn bảo hiểm và phí bảo hiểm theo chuyến.", queryKey: "charter-insurances", query: operationsApi.charterInsurances, company: "insuranceCompany", amount: "premiumAmount", amountLabel: "Phí bảo hiểm", document: "policyNo" },
  inspection: { title: "Giám định hàng hóa", subtitle: "Đơn vị, kế hoạch và chứng thư giám định.", queryKey: "charter-inspections", query: operationsApi.charterInspections, company: "inspectionCompany", amount: "feeAmount", amountLabel: "Phí giám định", document: "certificateNo" },
  agent: { title: "Đăng ký đại lý tàu", subtitle: "Đại lý phụ trách và phí đại lý theo chuyến.", queryKey: "shipping-agent-registrations", query: operationsApi.shippingAgentRegistrations, company: "agent", amount: "agencyFee", amountLabel: "Phí đại lý", document: "" },
} as const;

const RegistrationListPage: React.FC<{ kind: RegistrationKind }> = ({ kind }) => {
  const mobile = useIsMobile(); const [activeTool, setActiveTool] = useState<string | null>(null); const [searchDraft, setSearchDraft] = useState("");
  const navigate = useNavigate(); const config = registrationConfig[kind]; const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(20); const [keyword, setKeyword] = useState(""); const [status, setStatus] = useState<string>(); const [filterOpen, setFilterOpen] = useState(false);
  const query = useQuery<any>({ queryKey: ["operations", config.queryKey, { page, pageSize, keyword, status }], queryFn: () => config.query({ page, pageSize, keyword, status }), placeholderData: (prev) => prev });
  // Đề nghị thanh toán phí bảo hiểm: mở từ nút trên dòng hoặc từ thông báo (?payment=<id dòng bảo hiểm>).
  const [searchParams, setSearchParams] = useSearchParams(); const { permissions } = useAppSession();
  const [paymentFor, setPaymentFor] = useState<string | null>(() => (kind === "insurance" ? searchParams.get("payment") : null));
  const canRequestPayment = permissions.has(PERMS.OPERATIONS_CHARTER_MANAGE as any) || permissions.has(PERMS.PURCHASES_UPDATE as any);
  const closePayment = () => { setPaymentFor(null); if (searchParams.has("payment")) { const next = new URLSearchParams(searchParams); next.delete("payment"); setSearchParams(next, { replace: true }); } };
  const filter = <div className="charter-filter-panel"><Typography.Text strong>Trạng thái</Typography.Text><Select size="small" allowClear value={status} style={{ width: "100%", marginTop: 6 }} options={Object.entries(REGISTRATION_STATUS_LABELS).map(([value, label]) => ({ value, label }))} onChange={(value) => { setStatus(value); setPage(1); setFilterOpen(false); }} /></div>;
  if (mobile) return <main className="charter-page">
    <MobileActiveFilters items={[
      keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => { setKeyword(""); setSearchDraft(""); setPage(1); } } : null,
      status ? { key: "status", label: `Trạng thái: ${REGISTRATION_STATUS_LABELS[status as keyof typeof REGISTRATION_STATUS_LABELS] ?? status}`, onClear: () => { setStatus(undefined); setPage(1); } } : null,
    ]} />
    {query.isError && <Alert type="error" showIcon message="Không tải được danh sách đăng ký." />}
    {!query.data && query.isPending ? <Skeleton active paragraph={{ rows: 4 }} /> : query.data ? query.data.items?.length ? <MobileList>{query.data.items.map((row: any) => <MobileListItem key={row.id}
      title={row.charterOrder?.charterOrderNo || "Đơn thuê tàu"} status={<WorkflowStatusTag status={row.status} labels={REGISTRATION_STATUS_LABELS} />}
      description={<><span>{row[config.company]?.name || "Chưa có đơn vị"}</span><span>{dateLabel(row[kind === "insurance" ? "policyDate" : "registeredDate"])}</span></>}
      moreLabel={`Thông tin ${row.charterOrder?.charterOrderNo || "đăng ký"}`} details={<Space direction="vertical"><Button size="small" onClick={() => navigate(`/operations/charter-orders/${row.charterOrderId}`)}>Xem đơn thuê tàu</Button>{row.fileUrl && <Typography.Link href={row.fileUrl} target="_blank">Xem file</Typography.Link>}</Space>}>
      <MobileListValues items={[...(config.document ? [{ label: kind === "insurance" ? "Số đơn bảo hiểm" : "Số chứng thư", value: row[config.document] || "—" }] : []), { label: config.amountLabel, value: numberLabel(row[config.amount]) }]} />
    </MobileListItem>)}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có đăng ký" /> : null}
    <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool} tools={[
      { key: "search", label: "Tìm đăng ký", icon: <SearchOutlined />, active: Boolean(keyword), content: <Input.Search size="small" aria-label="Tìm đăng ký" allowClear value={searchDraft} placeholder="Mã đơn hoặc đơn vị" onChange={(event) => { setSearchDraft(event.target.value); if (!event.target.value) { setKeyword(""); setPage(1); } }} onSearch={(value) => { setKeyword(value.trim()); setPage(1); setActiveTool(null); }} /> },
      { key: "filter", label: "Lọc trạng thái", icon: <FilterOutlined />, active: Boolean(status), content: <Select size="small" aria-label="Trạng thái" allowClear value={status} placeholder="Tất cả trạng thái" style={{ width: "100%" }} options={Object.entries(REGISTRATION_STATUS_LABELS).map(([value, label]) => ({ value, label }))} onChange={(value) => { setStatus(value); setPage(1); setActiveTool(null); }} /> },
    ]} actions={<><RefreshButton loading={query.isFetching} onClick={() => query.refetch()} /><Button size="small" type="text" aria-label="Chọn từ đơn thuê tàu" icon={<SafetyCertificateOutlined />} onClick={() => navigate("/operations/charter-orders")} /></>}
      summary={mobileListSummary(query, query.data?.total ?? 0, Boolean(keyword || status))}
      pagination={(query.data?.total ?? 0) > pageSize ? <Pagination size="small" simple current={page} pageSize={pageSize} total={query.data?.total ?? 0} disabled={query.isFetching} onChange={setPage} /> : null} />
  </main>;
  const tabKey = kind === "insurance" ? "insurance" : kind === "inspection" ? "inspection" : "agent";
  const amountColumns = kind === "insurance"
    ? [
      { title: "Phí gồm thuế", key: "totalAmount", width: 120, align: "right" as const, render: (_: any, row: any) => <Tooltip title={`Phí ${numberLabel(row.premiumAmount)} + thuế GTGT ${numberLabel(row.vatAmount ?? 0)}${row.vatRate != null ? ` (${Number(row.vatRate)}%)` : ""}`}><Typography.Text strong style={{ fontSize: 12 }}>{numberLabel(Number(row.premiumAmount || 0) + Number(row.vatAmount || 0))}</Typography.Text></Tooltip> },
      { title: "Thanh toán", key: "payment", width: 160, render: (_: any, row: any) => row.status === "CANCELLED" ? "-" : <PaymentStatusTag payment={row.paymentRequest} /> },
    ]
    : [{ title: config.amountLabel, key: "amount", dataIndex: config.amount, width: 130, align: "right" as const, render: numberLabel }];
  const actionColumns = kind === "insurance"
    ? [{ title: "", key: "actions", width: 44, fixed: "right" as const, className: "data-grid-actions", render: (_: any, row: any) => row.status === "CANCELLED" || (!row.paymentRequest && !canRequestPayment) ? null : <Tooltip title={row.paymentRequest ? `Xem / in đề nghị ${row.paymentRequest.requestNo}` : "Lập đề nghị thanh toán"}><Button size="small" type="text" icon={<DollarOutlined />} onClick={(event) => { event.stopPropagation(); setPaymentFor(row.id); }} /></Tooltip> }]
    : [];
  return <main className="charter-page"><WorkflowPageHeader title={config.title} subtitle={config.subtitle} action={<><Input.Search className="page-shell-search" size="small" allowClear placeholder="Tìm mã đơn hoặc đơn vị" onSearch={(value) => { setKeyword(value.trim()); setPage(1); }} /><FilterButton count={Number(Boolean(status))} open={filterOpen} onOpenChange={setFilterOpen} content={filter} /><RefreshButton loading={query.isFetching} onClick={() => query.refetch()} /><Button size="small" icon={<SafetyCertificateOutlined />} onClick={() => navigate("/operations/charter-orders")}>Chọn từ đơn thuê tàu</Button></>} /><div className="charter-filter-tags">{status ? <Tag closable onClose={() => setStatus(undefined)}>Trạng thái: {REGISTRATION_STATUS_LABELS[status as keyof typeof REGISTRATION_STATUS_LABELS]}</Tag> : null}{keyword ? <Tag closable onClose={() => setKeyword("")}>Tìm: {keyword}</Tag> : null}</div><div className="charter-table"><CommonTable<any> tableKey={`operations:${config.queryKey}`} columnTools={{ status: charterStatusTool(status, REGISTRATION_STATUS_LABELS, (value) => { setStatus(value); setPage(1); }) }} size="small" rowKey="id" loading={query.isLoading || query.isFetching} dataSource={query.data?.items ?? []} onRow={(row) => ({ onClick: () => navigate(`/operations/charter-orders/${row.charterOrderId}?tab=${tabKey}`) })} pagination={{ current: page, pageSize, total: query.data?.total ?? 0, showSizeChanger: true, size: "small", onChange: (p, ps) => { setPage(p); setPageSize(ps); } }} columns={[
    { title: "Đơn thuê tàu", key: "charterOrderNo", render: (_, row) => <Typography.Text strong style={{ fontSize: 12 }}>{row.charterOrder?.charterOrderNo || "-"}</Typography.Text>, width: 190 }, { title: "Đơn vị", key: "company", width: 120, render: (_, row) => partyCode(row[config.company]) }, ...(config.document ? [{ title: kind === "insurance" ? "Số đơn bảo hiểm" : "Số chứng thư", key: "document", dataIndex: config.document, width: 180, render: (value: any) => value || "-" }] : []), { title: kind === "insurance" ? "Ngày đơn" : "Ngày đăng ký", key: "date", dataIndex: kind === "insurance" ? "policyDate" : "registeredDate", width: 100, render: dateLabel }, ...amountColumns, { title: "File", key: "file", width: 60, render: (_, row) => row.fileUrl ? <Typography.Link href={row.fileUrl} target="_blank" onClick={(event) => event.stopPropagation()}>Xem</Typography.Link> : "-" }, { title: "Trạng thái", key: "status", width: 110, render: (_, row) => <WorkflowStatusTag status={row.status} labels={REGISTRATION_STATUS_LABELS} /> }, ...actionColumns,
  ]} /></div>{kind === "insurance" ? <InsurancePaymentModal insuranceId={paymentFor} onClose={closePayment} onSaved={() => query.refetch()} /> : null}</main>;
};

export const ShipCharterInsuranceListPage = () => <RegistrationListPage kind="insurance" />;
export const ShipCharterInspectionListPage = () => <RegistrationListPage kind="inspection" />;
export const ShippingAgentRegistrationListPage = () => <RegistrationListPage kind="agent" />;
