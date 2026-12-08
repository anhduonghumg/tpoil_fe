import React, { useEffect, useState } from "react";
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
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  ArrowLeftOutlined,
  CheckOutlined,
  DollarOutlined,
  EditOutlined,
  EyeOutlined,
  FilterOutlined,
  FileAddOutlined,
  PlusOutlined,
  SearchOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import dayjs from "dayjs";
import { CustomerSelect } from "../../shared/ui/CustomerSelect";
import { CommonTable } from "../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../shared/ui/mobile";
import { useAppSession } from "../../shared/authz/AppSessionProvider";
import { PERMS } from "../../shared/authz/perms";
import { notify } from "../../shared/lib/notification";
import { FileUploadField } from "./components";
import { operationsApi } from "./api";
import type { PagedResult, VesselDocumentCheck } from "./ship-master.types";
import type { CharterOrderStatus, ShipCharterOrder } from "./ship-charter.types";
import {
  DetailSection,
  FilterButton,
  InfoGrid,
  MetaStrip,
  ORDER_STATUS_LABELS,
  RefreshButton,
  REGISTRATION_STATUS_LABELS,
  SOURCE_LABELS,
  WorkflowPageHeader,
  WorkflowStatusTag,
  dateLabel,
  moneyInputProps,
  normalizeFormValues,
  numberLabel,
  toFormValues,
  useCharterOptions,
} from "./ship-charter-common";
import { InsurancePaymentModal, PaymentStatusTag } from "./insurance-payments/InsurancePaymentModal";
import "./ship-charter-workflow.css";

const checkAlert = (check?: VesselDocumentCheck | null) => {
  if (!check) return null;
  if (!check.isReady) return <Alert type="error" showIcon message={`Tàu chưa đủ điều kiện xác nhận: thiếu ${check.missingCount}, hết hạn ${check.expiredCount}.`} />;
  if (check.expiringSoonCount) return <Alert type="warning" showIcon message={`${check.expiringSoonCount} hồ sơ tàu sắp hết hạn trong 30 ngày`} />;
  return <Alert type="success" showIcon message="Hồ sơ tàu đầy đủ và còn hiệu lực" />;
};

/** Mã đối tác trong bảng, tên đầy đủ để ở tooltip. */
const partyCode = (party?: { code?: string | null; name?: string | null } | null) =>
  party ? <Tooltip title={party.name}><span>{party.code || party.name}</span></Tooltip> : "-";

const routeLabel = (row: { loadingPort?: string | null; dischargePort?: string | null }) => `${row.loadingPort || "-"} → ${row.dischargePort || "-"}`;
const laycanLabel = (row: { laycanFrom?: string | null; laycanTo?: string | null }) => `${dateLabel(row.laycanFrom)} – ${dateLabel(row.laycanTo)}`;
const QTY_UNIT_LABELS: Record<string, string> = { LITER: "lít", KG: "kg", MT: "tấn" };
const qtyLabel = (qty: unknown, unit?: string | null) => `${numberLabel(qty as number)} ${QTY_UNIT_LABELS[unit ?? ""] ?? unit ?? ""}`.trim();

const STATUS_TABS: Array<{ value: string; label: string }> = [
  { value: "ALL", label: "Tất cả" },
  ...(["DRAFT", "WAITING_CONFIRMATION", "CONFIRMED", "APPENDIX_CREATED", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as CharterOrderStatus[]).map((value) => ({ value, label: ORDER_STATUS_LABELS[value] })),
];

export const ShipCharterOrderListPage: React.FC = () => {
  const mobile = useIsMobile(); const [activeTool, setActiveTool] = useState<string | null>(null); const [searchDraft, setSearchDraft] = useState("");
  const navigate = useNavigate(); const [searchParams] = useSearchParams(); const queryClient = useQueryClient();
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(20); const [keyword, setKeyword] = useState(""); const [status, setStatus] = useState<string | undefined>(searchParams.get("status") || undefined); const [sourceType, setSourceType] = useState<string>(); const [filterOpen, setFilterOpen] = useState(false); const [filterForm] = Form.useForm();
  const query = useQuery<PagedResult<ShipCharterOrder>>({ queryKey: ["operations", "charter-orders", { page, pageSize, keyword, status, sourceType }], queryFn: () => operationsApi.charterOrders({ page, pageSize, keyword, status, sourceType }), placeholderData: (prev) => prev });
  const refresh = async () => queryClient.invalidateQueries({ queryKey: ["operations", "charter-orders"] });
  const sourceOptions = [{ value: "DIRECT", label: SOURCE_LABELS.DIRECT }, { value: "FROM_TERM", label: SOURCE_LABELS.FROM_TERM }];
  if (mobile) return <main className="charter-page">
    <MobileActiveFilters items={[
      keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => { setKeyword(""); setSearchDraft(""); setPage(1); } } : null,
      status ? { key: "status", label: `Trạng thái: ${ORDER_STATUS_LABELS[status as CharterOrderStatus] ?? status}`, onClear: () => { setStatus(undefined); setPage(1); } } : null,
      sourceType ? { key: "source", label: `Nguồn: ${SOURCE_LABELS[sourceType as "DIRECT" | "FROM_TERM"] ?? sourceType}`, onClear: () => { setSourceType(undefined); setPage(1); } } : null,
    ]} />
    {query.isError && <Alert type="error" showIcon message="Không tải được đơn thuê tàu." />}
    {!query.data && query.isPending ? <Skeleton active paragraph={{ rows: 4 }} /> : query.data ? query.data.items.length ? <MobileList>{query.data.items.map((row) => <MobileListItem key={row.id}
      title={row.charterOrderNo} status={<WorkflowStatusTag status={row.status} labels={ORDER_STATUS_LABELS} />}
      description={<><span>{row.owner?.name || "Chưa chọn chủ tàu"} · {row.vessel?.name || "Chưa chọn tàu"}</span><span>{row.cargoName || "—"} · {dateLabel(row.laycanFrom)} – {dateLabel(row.laycanTo)}</span></>}
      moreLabel={`Chi tiết ${row.charterOrderNo}`} details={<Button size="small" onClick={() => navigate(`/operations/charter-orders/${row.id}`)}>Xem chi tiết</Button>}>
      <MobileListValues items={[{ label: "Số lượng dự kiến", value: `${numberLabel(row.plannedQty)} ${row.plannedQtyUnit ?? ""}` }, { label: "Nguồn", value: SOURCE_LABELS[row.sourceType] ?? row.sourceType }, { label: "PO TERM", value: row.purchaseOrder?.orderNo || "—" }]} />
    </MobileListItem>)}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có đơn thuê tàu" /> : null}
    <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool} tools={[
      { key: "search", label: "Tìm đơn thuê tàu", icon: <SearchOutlined />, active: Boolean(keyword), content: <Input.Search size="small" aria-label="Tìm đơn thuê tàu" allowClear value={searchDraft} placeholder="Mã đơn, hàng hóa hoặc PO TERM" onChange={(event) => { setSearchDraft(event.target.value); if (!event.target.value) { setKeyword(""); setPage(1); } }} onSearch={(value) => { setKeyword(value.trim()); setPage(1); setActiveTool(null); }} /> },
      { key: "filter", label: "Lọc đơn thuê tàu", icon: <FilterOutlined />, active: Boolean(status || sourceType), content: <Space direction="vertical" style={{ width: "100%" }}><Select size="small" aria-label="Trạng thái" allowClear value={status} placeholder="Trạng thái" style={{ width: "100%" }} options={Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => ({ value, label }))} onChange={(value) => { setStatus(value); setPage(1); }} /><Select size="small" aria-label="Nguồn" allowClear value={sourceType} placeholder="Nguồn" style={{ width: "100%" }} options={sourceOptions} onChange={(value) => { setSourceType(value); setPage(1); }} /><Button size="small" onClick={() => setActiveTool(null)}>Đóng</Button></Space> },
    ]} actions={<><RefreshButton loading={query.isFetching} onClick={refresh} /><Button size="small" type="text" aria-label="Tạo đơn thuê tàu" icon={<PlusOutlined />} onClick={() => navigate("/operations/charter-orders/create")} /></>}
      summary={mobileListSummary(query, query.data?.total ?? 0, Boolean(keyword || status || sourceType))}
      pagination={(query.data?.total ?? 0) > pageSize ? <Pagination size="small" simple current={page} pageSize={pageSize} total={query.data?.total ?? 0} disabled={query.isFetching} onChange={setPage} /> : null} />
  </main>;

  const filter = <Form form={filterForm} className="charter-filter-panel" layout="vertical" size="small" initialValues={{ sourceType }} onFinish={(values) => { setSourceType(values.sourceType); setPage(1); setFilterOpen(false); }}>
    <Form.Item name="sourceType" label="Nguồn"><Select allowClear options={sourceOptions} /></Form.Item>
    <Space style={{ width: "100%", justifyContent: "flex-end" }}><Button size="small" onClick={() => { filterForm.resetFields(); setSourceType(undefined); setPage(1); }}>Đặt lại</Button><Button size="small" type="primary" htmlType="submit">Áp dụng</Button></Space>
  </Form>;
  const toolbar = <>
    <Input.Search className="page-shell-search" size="small" allowClear placeholder="Tìm mã đơn, hàng hóa, PO TERM" onSearch={(value) => { setKeyword(value.trim()); setPage(1); }} />
    <FilterButton count={Number(Boolean(sourceType))} open={filterOpen} onOpenChange={(value) => { setFilterOpen(value); if (value) filterForm.setFieldsValue({ sourceType }); }} content={filter} />
    <RefreshButton loading={query.isFetching} onClick={refresh} />
    <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => navigate("/operations/charter-orders/create")}>Tạo đơn trực tiếp</Button>
  </>;
  return <main className="charter-page">
    <WorkflowPageHeader title="Đơn thuê tàu" subtitle="Điều phối từ yêu cầu TERM đến phụ lục và các dịch vụ theo chuyến." action={toolbar} />
    <Tabs className="page-shell-tabs" size="small" activeKey={status ?? "ALL"} onChange={(key) => { setStatus(key === "ALL" ? undefined : key); setPage(1); }} items={STATUS_TABS.map((tab) => ({ key: tab.value, label: tab.label }))} />
    <div className="charter-filter-tags">{sourceType ? <Tag closable onClose={() => setSourceType(undefined)}>Nguồn: {SOURCE_LABELS[sourceType as "DIRECT" | "FROM_TERM"]}</Tag> : null}{keyword ? <Tag closable onClose={() => setKeyword("")}>Tìm: {keyword}</Tag> : null}</div>
    <div className="charter-table"><CommonTable<ShipCharterOrder> tableKey="operations:ship-charter-orders:v2" size="small" rowKey="id" loading={query.isLoading || query.isFetching} dataSource={query.data?.items ?? []} onRow={(row) => ({ onClick: () => navigate(`/operations/charter-orders/${row.id}`) })} pagination={{ current: page, pageSize, total: query.data?.total ?? 0, showSizeChanger: true, size: "small", showTotal: (total) => `${total} đơn`, onChange: (p, ps) => { setPage(p); setPageSize(ps); } }} columns={[
      { title: "Mã đơn / Nguồn", key: "charterOrderNo", width: 190, fixed: "left", render: (_, row) => <div className="data-grid-stack"><span className="data-grid-clip data-grid-strong" title={row.charterOrderNo}>{row.charterOrderNo}</span><span className="data-grid-sub data-grid-clip">{row.purchaseOrder?.orderNo ? `PO ${row.purchaseOrder.orderNo}` : SOURCE_LABELS[row.sourceType]}</span></div> },
      { title: "Tàu / Chủ tàu", key: "vessel", width: 170, render: (_, row) => <div className="data-grid-stack"><span className="data-grid-clip">{row.vessel?.name || <span className="data-grid-empty">Chưa chọn tàu</span>}</span><span className="data-grid-sub data-grid-clip" title={row.owner?.name}>{row.owner?.code || row.owner?.name || "-"}</span></div> },
      { title: "Hàng hóa", key: "cargoName", width: 190, render: (_, row) => <span className="data-grid-clip" title={row.cargoName || undefined}>{row.cargoName || "-"}</span> },
      { title: "Số lượng", key: "plannedQty", width: 115, align: "right", render: (_, row) => <span className="data-grid-num">{qtyLabel(row.plannedQty, row.plannedQtyUnit)}</span> },
      { title: "Tuyến / Laycan", key: "route", width: 220, render: (_, row) => <div className="data-grid-stack"><span className="data-grid-clip" title={routeLabel(row)}>{routeLabel(row)}</span><span className="data-grid-sub">{laycanLabel(row)}</span></div> },
      { title: "Trạng thái", key: "status", width: 125, render: (_, row) => <WorkflowStatusTag status={row.status} labels={ORDER_STATUS_LABELS} /> },
      { title: "", key: "actions", width: 44, fixed: "right", className: "data-grid-actions", render: (_, row) => <Tooltip title="Chi tiết"><Button size="small" type="text" icon={<EyeOutlined />} onClick={(event) => { event.stopPropagation(); navigate(`/operations/charter-orders/${row.id}`); }} /></Tooltip> },
    ]} /></div>
  </main>;
};

export const ShipCharterOrderFormPage: React.FC = () => {
  const navigate = useNavigate(); const { id } = useParams(); const [form] = Form.useForm(); const ownerCustomerId = Form.useWatch("ownerCustomerId", form); const vesselId = Form.useWatch("vesselId", form); const options = useCharterOptions(ownerCustomerId);
  const detail = useQuery<ShipCharterOrder>({ queryKey: ["operations", "charter-order", id], queryFn: () => operationsApi.charterOrder(id!), enabled: Boolean(id) });
  const vesselCheck = useQuery<VesselDocumentCheck>({ queryKey: ["operations", "vessel-document-check", vesselId], queryFn: () => operationsApi.vesselDocumentCheck(vesselId!), enabled: Boolean(vesselId) });
  const saveMutation = useMutation({ mutationFn: (values: any) => operationsApi.saveCharterOrder(normalizeFormValues(values), id), onSuccess: (row: any) => { notify.success(id ? "Đã cập nhật đơn thuê tàu." : "Đã tạo đơn thuê tàu."); navigate(`/operations/charter-orders/${row.id}`); } });
  const lookupMutation = useMutation({ mutationFn: (values: any) => operationsApi.lookupFreightRate(values), onSuccess: (result: any) => { if (!result.matched) { notify.warning("Không tìm thấy bảng giá phù hợp."); return; } form.setFieldsValue(result.defaults); notify.success(`Đã áp dụng bảng giá ${result.rate.rateCode}.`); } });
  useEffect(() => { if (id && detail.data) form.setFieldsValue(toFormValues(detail.data as any)); else if (!id) form.setFieldsValue({ charterOrderNo: `CT-${dayjs().format("YYYYMMDD-HHmm")}`, sourceType: "DIRECT", plannedQtyUnit: "LITER", qtyBasis: "V15", vatIncluded: false, insuranceRequired: false }); }, [id, detail.data, form]);
  const lookup = async () => { const values = await form.validateFields(["loadingPort", "dischargePort"]); lookupMutation.mutate({ ownerCustomerId, vesselId, loadingPort: values.loadingPort, dischargePort: values.dischargePort, productId: form.getFieldValue("productId"), laycanDate: form.getFieldValue("laycanFrom")?.format("YYYY-MM-DD") }); };
  if (id && detail.isLoading) return <main className="charter-page"><Skeleton active paragraph={{ rows: 6 }} /></main>;
  const backTo = id ? `/operations/charter-orders/${id}` : "/operations/charter-orders";
  return <main className="charter-page">
    <WorkflowPageHeader title={id ? `Cập nhật ${detail.data?.charterOrderNo || "đơn thuê tàu"}` : "Tạo đơn thuê tàu"} subtitle={id ? "Bổ sung thông tin vận hành, tàu, hợp đồng và giá thuê." : "Tạo trực tiếp từ nhu cầu vận hành; đơn TERM được tạo từ dashboard thuê tàu."} action={<Button size="small" icon={<ArrowLeftOutlined />} onClick={() => navigate(backTo)}>{id ? "Chi tiết đơn" : "Danh sách"}</Button>} />
    <Form form={form} layout="vertical" size="small" onFinish={(values) => saveMutation.mutate(values)}>
      <Form.Item name="purchaseOrderId" hidden><Input /></Form.Item><Form.Item name="termShipmentId" hidden><Input /></Form.Item><Form.Item name="appendixId" hidden><Input /></Form.Item>
      <section className="charter-form-section"><div className="charter-form-section-title">Thông tin chung</div><div className="charter-form-grid three">
        <Form.Item name="charterOrderNo" label="Mã đơn" rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="sourceType" label="Nguồn"><Select disabled options={[{ value: "DIRECT", label: SOURCE_LABELS.DIRECT }]} /></Form.Item>
        <Form.Item name="insuranceRequired" label="Mua bảo hiểm hàng hóa" valuePropName="checked"><Switch size="small" /></Form.Item>
        <Form.Item name="productId" label="Sản phẩm"><Select showSearch allowClear optionFilterProp="label" options={(options.products.data ?? []).map((item: any) => ({ value: item.id, label: `${item.code ? `${item.code} - ` : ""}${item.name}` }))} onChange={(value) => { const product = options.products.data?.find((item: any) => item.id === value); form.setFieldsValue({ cargoName: product?.name, plannedQtyUnit: product?.uom }); }} /></Form.Item>
        <Form.Item name="cargoName" label="Tên hàng" rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="receivingWarehouseId" label="Kho nhận"><Select showSearch allowClear optionFilterProp="label" options={(options.warehouses.data ?? []).map((item: any) => ({ value: item.id, label: `${item.code} - ${item.name}` }))} /></Form.Item>
        <Form.Item name="plannedQty" label="Số lượng dự kiến" rules={[{ required: true }]}><InputNumber {...moneyInputProps} min={0.001} /></Form.Item>
        <Form.Item name="plannedQtyUnit" label="Đơn vị"><Select options={[{ value: "LITER", label: "Lít" }, { value: "KG", label: "Kg" }, { value: "MT", label: "Tấn" }]} /></Form.Item>
        <Form.Item name="qtyTolerancePercent" label="Dung sai %"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item>
      </div></section>
      <section className="charter-form-section"><div className="charter-form-section-title">Chủ tàu, tàu và hợp đồng</div><div className="charter-form-grid three">
        <Form.Item name="ownerCustomerId" label="Chủ tàu" rules={[{ required: true }]}><CustomerSelect size="small" customerRole="SHIP_OWNER" onChange={(value) => { form.setFieldsValue({ ownerCustomerId: value, vesselId: undefined, contractId: undefined }); }} /></Form.Item>
        <Form.Item name="vesselId" label="Tàu" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" disabled={!ownerCustomerId} loading={options.vessels.isLoading} options={(options.vessels.data ?? []).map((item: any) => ({ value: item.id, label: `${item.name}${item.imoNo ? ` - IMO ${item.imoNo}` : ""}` }))} /></Form.Item>
        <Form.Item name="contractId" label="Hợp đồng thuê tàu" rules={[{ required: true }]}><Select showSearch optionFilterProp="label" disabled={!ownerCustomerId} options={(options.contracts.data ?? []).map((item) => ({ value: item.id, label: item.contractNo }))} onChange={(value) => { const contract = options.contracts.data?.find((item) => item.id === value); form.setFieldsValue({ qtyBasis: contract?.qtyBasis || "V15", vatIncluded: contract?.freightVatIncluded || false, lossRatePercent: contract?.lossRates?.[0]?.lossRatePercent }); }} /></Form.Item>
      </div>{vesselId ? <div className="charter-inline-alert">{vesselCheck.isLoading ? <Alert type="info" showIcon message="Đang kiểm tra hồ sơ tàu..." /> : checkAlert(vesselCheck.data)}</div> : null}</section>
      <section className="charter-form-section"><div className="charter-detail-heading"><div className="charter-form-section-title">Tuyến, laycan và giá thuê</div><Button size="small" icon={<DollarOutlined />} loading={lookupMutation.isPending} onClick={lookup}>Tra bảng giá</Button></div><div className="charter-form-grid three">
        <Form.Item name="loadingPort" label="Cảng xếp" rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="dischargePort" label="Cảng dỡ" rules={[{ required: true }]}><Input /></Form.Item>
        <Form.Item name="qtyBasis" label="Cơ sở số lượng"><Select options={[{ value: "V15", label: "V15" }, { value: "ACTUAL", label: "Thực tế" }]} /></Form.Item>
        <Form.Item name="laycanFrom" label="Laycan từ" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item>
        <Form.Item name="laycanTo" label="Laycan đến" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item>
        <Form.Item name="lossRatePercent" label="Hao hụt %" rules={[{ required: true }]}><InputNumber min={0} style={{ width: "100%" }} /></Form.Item>
        <Form.Item name="freightRateVndPerLiter" label="Giá thuê VND/lít" rules={[{ required: true }]}><InputNumber {...moneyInputProps} /></Form.Item>
        <Form.Item name="vatRate" label="VAT %"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item>
        <Form.Item name="vatIncluded" label="Giá gồm VAT" valuePropName="checked"><Switch size="small" /></Form.Item>
      </div></section>
      <section className="charter-form-section"><div className="charter-form-section-title">Ghi chú</div><Form.Item name="note"><Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} /></Form.Item></section>
      <div className="charter-form-actions"><Button size="small" onClick={() => navigate(backTo)}>Hủy</Button><Button size="small" type="primary" htmlType="submit" loading={saveMutation.isPending}>{id ? "Lưu thay đổi" : "Lưu đơn nháp"}</Button></div>
    </Form>
  </main>;
};

type RegistrationKind = "insurance" | "inspection" | "agent";
const registrationMeta = {
  insurance: { title: "Bảo hiểm hàng hóa", role: "INSURER" as const, list: "insurances", companyField: "insuranceCompanyId", companyKey: "insuranceCompany", save: operationsApi.saveInsurance },
  inspection: { title: "Giám định hàng hóa", role: "SURVEYOR" as const, list: "inspections", companyField: "inspectionCompanyId", companyKey: "inspectionCompany", save: operationsApi.saveInspection },
  agent: { title: "Đăng ký đại lý tàu", role: "SHIPPING_AGENT" as const, list: "agentRegistrations", companyField: "agentCustomerId", companyKey: "agent", save: operationsApi.saveAgent },
};

const VAT_RATE_OPTIONS = [0, 5, 8, 10].map((value) => ({ value, label: `${value}%` }));
const toNumber = (value: unknown) => (value === null || value === undefined || value === "" ? 0 : Number(value));
/** Tổng phí của một đăng ký: bảo hiểm = phí chưa thuế + thuế GTGT. */
const registrationAmount = (kind: RegistrationKind, row: any) =>
  kind === "insurance" ? toNumber(row.premiumAmount) + toNumber(row.vatAmount) : kind === "inspection" ? toNumber(row.feeAmount) : toNumber(row.agencyFee);

const RegistrationPanel: React.FC<{ kind: RegistrationKind; order: ShipCharterOrder; onSaved: () => void }> = ({ kind, order, onSaved }) => {
  const meta = registrationMeta[kind]; const [form] = Form.useForm(); const [open, setOpen] = useState(false); const [editing, setEditing] = useState<any>();
  const [paymentFor, setPaymentFor] = useState<string | null>(null); const { permissions } = useAppSession();
  // Mua hàng hoặc vận hành lập đề nghị thanh toán phí bảo hiểm.
  const canRequestPayment = permissions.has(PERMS.OPERATIONS_CHARTER_MANAGE as any) || permissions.has(PERMS.PURCHASES_UPDATE as any);
  const items = (order[meta.list as keyof ShipCharterOrder] as any[] | undefined) ?? [];
  const premium = Form.useWatch("premiumAmount", form); const vatAmount = Form.useWatch("vatAmount", form);
  const mutation = useMutation({ mutationFn: (values: any) => meta.save(order.id, normalizeFormValues(values), editing?.id), onSuccess: () => { notify.success(`Đã lưu ${meta.title.toLowerCase()}.`); onSaved(); setOpen(false); } });
  const openForm = (row?: any) => {
    setEditing(row); form.resetFields();
    form.setFieldsValue(row
      ? { ...toFormValues(row), vatRate: row.vatRate == null ? undefined : Number(row.vatRate), vatAmount: row.vatAmount == null ? undefined : Number(row.vatAmount) }
      : { status: "REGISTERED", inspectionType: "BOTH", vatRate: 10, registeredDate: dayjs(), policyDate: dayjs() });
    setOpen(true);
  };
  // Đổi phí hoặc thuế suất thì tính lại tiền thuế; sửa tay tiền thuế (lệch làm tròn trên hóa đơn) thì giữ nguyên.
  const onValuesChange = (changed: Record<string, unknown>, all: Record<string, any>) => {
    if (kind !== "insurance" || !("premiumAmount" in changed || "vatRate" in changed)) return;
    form.setFieldsValue({ vatAmount: Math.round((toNumber(all.premiumAmount) * toNumber(all.vatRate)) / 100) });
  };

  // Số mua hàng đã tạm tính trên bảng giá TERM; phí đăng ký ở đây sẽ được bảng giá/Bảng sếp TERM tự lấy.
  const estimateAmount = kind === "insurance" ? order.termEstimate?.insuranceVnd : kind === "inspection" ? order.termEstimate?.inspectionVnd : undefined;
  const estimateHint = estimateAmount ? `Mua hàng tạm tính trên bảng giá TERM: ${numberLabel(estimateAmount)} đ` : undefined;
  const active = items.filter((row) => row.status !== "CANCELLED");

  const columns: any[] = [{ title: "Đơn vị", key: "company", width: 120, render: (_: any, row: any) => partyCode(row[meta.companyKey]) }];
  if (kind === "insurance") columns.push(
    { title: "Số đơn", key: "policyNo", dataIndex: "policyNo", width: 170, render: (value: any, row: any) => <Tooltip title={row.insuredValue ? `Giá trị bảo hiểm ${numberLabel(row.insuredValue)} đ` : undefined}><span>{value || "-"}</span></Tooltip> },
    { title: "Ngày đơn", key: "policyDate", dataIndex: "policyDate", width: 96, render: dateLabel },
    { title: "Phí chưa thuế", key: "premiumAmount", dataIndex: "premiumAmount", width: 110, align: "right", render: numberLabel },
    { title: "Thuế GTGT", key: "vatAmount", width: 110, align: "right", render: (_: any, row: any) => <Tooltip title={row.vatRate != null ? `Thuế suất ${Number(row.vatRate)}%` : undefined}>{numberLabel(row.vatAmount ?? 0)}</Tooltip> },
    { title: "Tổng phí", key: "total", width: 110, align: "right", render: (_: any, row: any) => <Typography.Text strong style={{ fontSize: 12 }}>{numberLabel(registrationAmount(kind, row))}</Typography.Text> },
    { title: "Thanh toán", key: "payment", width: 150, render: (_: any, row: any) => row.status === "CANCELLED" ? <Typography.Text type="secondary">-</Typography.Text> : <PaymentStatusTag payment={row.paymentRequest} /> },
  );
  if (kind === "inspection") columns.push(
    { title: "Loại", key: "inspectionType", dataIndex: "inspectionType", width: 150, render: (value: string) => ({ QUANTITY: "Số lượng", QUALITY: "Chất lượng", BOTH: "Số lượng & chất lượng" }[value] || value) },
    { title: "Ngày giám định", key: "plannedInspectionDate", dataIndex: "plannedInspectionDate", width: 110, render: dateLabel },
    { title: "Số chứng thư", key: "certificateNo", dataIndex: "certificateNo", width: 150, render: (value: any) => value || "-" },
    { title: "Phí", key: "feeAmount", dataIndex: "feeAmount", width: 120, align: "right", render: numberLabel },
  );
  if (kind === "agent") columns.push(
    { title: "Ngày đăng ký", key: "registeredDate", dataIndex: "registeredDate", width: 110, render: dateLabel },
    { title: "Phí đại lý", key: "agencyFee", dataIndex: "agencyFee", width: 130, align: "right", render: numberLabel },
  );
  columns.push(
    { title: "Trạng thái", key: "status", dataIndex: "status", width: 110, render: (value: string) => <WorkflowStatusTag status={value} labels={REGISTRATION_STATUS_LABELS} /> },
    { title: "File", key: "file", width: 60, render: (_: any, row: any) => row.fileUrl ? <Typography.Link href={row.fileUrl} target="_blank">Xem</Typography.Link> : <Typography.Text type="secondary">-</Typography.Text> },
    { title: "", key: "actions", width: kind === "insurance" ? 76 : 44, className: "data-grid-actions", render: (_: any, row: any) => <Space size={0}>
      {kind === "insurance" && row.status !== "CANCELLED" && (row.paymentRequest || canRequestPayment)
        ? <Tooltip title={row.paymentRequest ? `Xem / in đề nghị ${row.paymentRequest.requestNo}` : "Lập đề nghị thanh toán"}><Button size="small" type="text" icon={<DollarOutlined />} onClick={() => setPaymentFor(row.id)} /></Tooltip>
        : null}
      <Tooltip title="Sửa"><Button size="small" type="text" icon={<EditOutlined />} onClick={() => openForm(row)} /></Tooltip>
    </Space> },
  );

  const premiumTotal = active.reduce((sum, row) => sum + toNumber(row.premiumAmount), 0);
  const vatTotal = active.reduce((sum, row) => sum + toNumber(row.vatAmount), 0);
  const grandTotal = active.reduce((sum, row) => sum + registrationAmount(kind, row), 0);
  const modalTotal = toNumber(premium) + toNumber(vatAmount);
  const dateField = <DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} />;

  return <DetailSection title={meta.title} hint={`${items.length} đăng ký${estimateHint ? ` · ${estimateHint}` : ""}`} extra={<Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => openForm()}>Thêm đăng ký</Button>}>
    <CommonTable<any> tableKey={`operations:charter-order:${kind}`} size="small" rowKey="id" pagination={false} dataSource={items} columns={columns} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có đăng ký" /> }} />
    {active.length ? <div className="charter-totals">
      {kind === "insurance" ? <><span>Phí chưa thuế<strong>{numberLabel(premiumTotal)}</strong></span><span>Thuế GTGT<strong>{numberLabel(vatTotal)}</strong></span></> : null}
      <span className="grand">Tổng phí<strong>{numberLabel(grandTotal)} đ</strong></span>
    </div> : null}
    {kind === "insurance" ? <InsurancePaymentModal insuranceId={paymentFor} onClose={() => setPaymentFor(null)} onSaved={onSaved} /> : null}
    <Modal className="charter-modal" open={open} width={kind === "insurance" ? 760 : 640} title={`${editing ? "Cập nhật" : "Thêm"} ${meta.title.toLowerCase()}`} onCancel={() => setOpen(false)} onOk={() => form.submit()} okText="Lưu" cancelText="Hủy" okButtonProps={{ size: "small" }} cancelButtonProps={{ size: "small" }} confirmLoading={mutation.isPending} destroyOnHidden>
      <Form form={form} layout="vertical" size="small" onValuesChange={onValuesChange} onFinish={(values) => mutation.mutate(values)}>
        {kind === "insurance" ? <div className="charter-form-grid three">
          <div className="charter-modal-section">Đơn bảo hiểm</div>
          <Form.Item name={meta.companyField} label="Đơn vị thực hiện" rules={[{ required: true, message: "Chọn công ty bảo hiểm" }]} style={{ gridColumn: "span 2" }}><CustomerSelect size="small" customerRole={meta.role} /></Form.Item>
          <Form.Item name="status" label="Trạng thái"><Select options={Object.entries(REGISTRATION_STATUS_LABELS).map(([value, label]) => ({ value, label }))} /></Form.Item>
          <Form.Item name="policyNo" label="Số đơn bảo hiểm"><Input /></Form.Item>
          <Form.Item name="policyDate" label="Ngày đơn">{dateField}</Form.Item>
          <Form.Item name="insuredValue" label="Giá trị bảo hiểm"><InputNumber {...moneyInputProps} /></Form.Item>
          <Form.Item name="effectiveFrom" label="Hiệu lực từ">{dateField}</Form.Item>
          <Form.Item name="effectiveTo" label="Hiệu lực đến">{dateField}</Form.Item>
          <Form.Item name="fileUrl" label="File hồ sơ"><FileUploadField folder={`operations/charter-orders/${order.id}/${kind}`} /></Form.Item>
          <div className="charter-modal-section cost">Phí bảo hiểm</div>
          <Form.Item name="premiumAmount" label="Phí bảo hiểm (chưa thuế)" rules={[{ required: true, message: "Nhập phí bảo hiểm" }]} extra={estimateHint}><InputNumber {...moneyInputProps} /></Form.Item>
          <Form.Item name="vatRate" label="Thuế suất GTGT"><Select allowClear placeholder="Không chịu thuế" options={VAT_RATE_OPTIONS} /></Form.Item>
          <Form.Item name="vatAmount" label="Tiền thuế GTGT" tooltip="Tự tính theo thuế suất; sửa lại nếu hóa đơn làm tròn khác."><InputNumber {...moneyInputProps} /></Form.Item>
          <div className="charter-field-hint span-all">Tổng thanh toán (gồm thuế): <strong>{numberLabel(modalTotal)} đ</strong></div>
          <Form.Item name="note" label="Ghi chú" className="span-all"><Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} /></Form.Item>
        </div> : <div className="charter-form-grid">
          <Form.Item name={meta.companyField} label="Đơn vị thực hiện" rules={[{ required: true }]}><CustomerSelect size="small" customerRole={meta.role} /></Form.Item>
          <Form.Item name="status" label="Trạng thái"><Select options={Object.entries(REGISTRATION_STATUS_LABELS).map(([value, label]) => ({ value, label }))} /></Form.Item>
          {kind === "inspection" ? <>
            <Form.Item name="inspectionType" label="Loại giám định"><Select options={[{ value: "QUANTITY", label: "Số lượng" }, { value: "QUALITY", label: "Chất lượng" }, { value: "BOTH", label: "Số lượng & chất lượng" }]} /></Form.Item>
            <Form.Item name="certificateNo" label="Số chứng thư"><Input /></Form.Item>
            <Form.Item name="registeredDate" label="Ngày đăng ký">{dateField}</Form.Item>
            <Form.Item name="plannedInspectionDate" label="Ngày giám định dự kiến">{dateField}</Form.Item>
            <Form.Item name="feeAmount" label="Phí giám định" extra={estimateHint}><InputNumber {...moneyInputProps} /></Form.Item>
          </> : <>
            <Form.Item name="registeredDate" label="Ngày đăng ký">{dateField}</Form.Item>
            <Form.Item name="agencyFee" label="Phí đại lý" rules={[{ required: true }]}><InputNumber {...moneyInputProps} /></Form.Item>
          </>}
          <Form.Item name="fileUrl" label="File hồ sơ"><FileUploadField folder={`operations/charter-orders/${order.id}/${kind}`} /></Form.Item>
          <Form.Item name="note" label="Ghi chú" className="span-all"><Input.TextArea autoSize={{ minRows: 1, maxRows: 4 }} /></Form.Item>
        </div>}
      </Form>
    </Modal>
  </DetailSection>;
};

export const ShipCharterOrderDetailPage: React.FC = () => {
  const { id } = useParams(); const navigate = useNavigate(); const queryClient = useQueryClient(); const { permissions } = useAppSession(); const [appendixOpen, setAppendixOpen] = useState(false); const [appendixForm] = Form.useForm();
  const [searchParams, setSearchParams] = useSearchParams(); const tab = searchParams.get("tab") || "info";
  const query = useQuery<ShipCharterOrder>({ queryKey: ["operations", "charter-order", id], queryFn: () => operationsApi.charterOrder(id!), enabled: Boolean(id) }); const row = query.data; const refresh = async () => { await queryClient.invalidateQueries({ queryKey: ["operations", "charter-order", id] }); await queryClient.invalidateQueries({ queryKey: ["operations", "charter-orders"] }); };
  const statusMutation = useMutation({ mutationFn: (status: CharterOrderStatus) => operationsApi.changeCharterStatus(id!, status), onSuccess: () => { notify.success("Đã cập nhật trạng thái."); refresh(); } });
  const confirmMutation = useMutation({ mutationFn: (override: boolean) => operationsApi.confirmCharterOrder(id!, override), onSuccess: () => { notify.success("Đã xác nhận đơn thuê tàu."); refresh(); } });
  const cancelMutation = useMutation({ mutationFn: () => operationsApi.cancelCharterOrder(id!), onSuccess: () => { notify.success("Đã hủy đơn thuê tàu."); refresh(); } });
  const appendixMutation = useMutation({ mutationFn: (values: any) => operationsApi.createCharterAppendix(id!, normalizeFormValues(values)), onSuccess: () => { notify.success("Đã sinh phụ lục hợp đồng."); setAppendixOpen(false); refresh(); } });
  const costMutation = useMutation({ mutationFn: () => operationsApi.postTermCosts(id!), onSuccess: (result: any) => notify.success(`Đã ghi nhận ${result.postedCount ?? 0} dòng chi phí TERM.`) });
  if (!row) return <main className="charter-page">{query.isError ? <Alert type="error" showIcon message="Không tải được đơn thuê tàu" /> : <Skeleton active paragraph={{ rows: 6 }} />}</main>;

  const check = row.vesselDocumentCheck; const canOverride = permissions.has(PERMS.OPERATIONS_VESSEL_DOCUMENTS_OVERRIDE as any);
  const open = !["COMPLETED", "CANCELLED"].includes(row.status);
  const nextActions: React.ReactNode[] = [];
  if (row.status === "DRAFT") nextActions.push(<Button key="wait" size="small" onClick={() => statusMutation.mutate("WAITING_CONFIRMATION")}>Gửi xác nhận</Button>);
  if (["DRAFT", "WAITING_CONFIRMATION"].includes(row.status)) nextActions.push(<Button key="confirm" size="small" type="primary" icon={<CheckOutlined />} onClick={() => confirmMutation.mutate(false)} loading={confirmMutation.isPending}>Xác nhận</Button>);
  if (["DRAFT", "WAITING_CONFIRMATION"].includes(row.status) && check && !check.isReady && canOverride) nextActions.push(<Popconfirm key="override" title="Tàu chưa đủ hồ sơ. Xác nhận với quyền override?" onConfirm={() => confirmMutation.mutate(true)}><Button size="small" danger>Override hồ sơ</Button></Popconfirm>);
  if (row.status === "CONFIRMED" && !row.appendixId) nextActions.push(<Button key="appendix" size="small" type="primary" icon={<FileAddOutlined />} onClick={() => { appendixForm.setFieldsValue({ appendixNo: `PL-${row.charterOrderNo}`, appendixDate: dayjs() }); setAppendixOpen(true); }}>Sinh phụ lục</Button>);
  if (["CONFIRMED", "APPENDIX_CREATED"].includes(row.status)) nextActions.push(<Button key="progress" size="small" onClick={() => statusMutation.mutate("IN_PROGRESS")}>Bắt đầu thực hiện</Button>);
  if (row.status === "IN_PROGRESS") nextActions.push(<Button key="complete" size="small" type="primary" onClick={() => statusMutation.mutate("COMPLETED")}>Hoàn tất</Button>);
  if (open) nextActions.push(<Popconfirm key="cancel" title="Hủy đơn thuê tàu này?" onConfirm={() => cancelMutation.mutate()}><Button size="small" danger icon={<StopOutlined />}>Hủy đơn</Button></Popconfirm>);

  const readiness = check?.readinessStatus === "READY" ? { text: "Đầy đủ", tone: "success" as const } : check?.readinessStatus === "WARNING" ? { text: "Sắp hết hạn", tone: "warning" as const } : { text: check ? "Chưa đạt" : "Chưa kiểm tra", tone: "danger" as const };
  const insuranceMissing = row.insuranceRequired && !(row.insurances ?? []).some((item) => item.status !== "CANCELLED");
  const freightEstimate = Number(row.freightRateVndPerLiter || 0) * Number(row.plannedQty || 0);
  const tabLabel = (label: string, count: number, attention = false) => <span className={attention ? "charter-tab-attention" : undefined}>{label} ({count})</span>;
  const files = [
    { key: "appendix", name: "Phụ lục hợp đồng", url: row.appendix?.fileUrl || row.appendixFileUrl },
    ...(row.insurances ?? []).map((item) => ({ key: `ins-${item.id}`, name: `Bảo hiểm ${item.policyNo || ""}`.trim(), url: item.fileUrl })),
    ...(row.inspections ?? []).map((item) => ({ key: `insp-${item.id}`, name: `Giám định ${item.certificateNo || ""}`.trim(), url: item.fileUrl })),
    ...(row.agentRegistrations ?? []).map((item) => ({ key: `agent-${item.id}`, name: `Đại lý ${item.agent?.name || ""}`.trim(), url: item.fileUrl })),
  ];

  return <main className="charter-page">
    <WorkflowPageHeader
      title={row.charterOrderNo}
      badges={<><WorkflowStatusTag status={row.status} labels={ORDER_STATUS_LABELS} /><Tag>{SOURCE_LABELS[row.sourceType]}</Tag>{row.purchaseOrder?.orderNo ? <Tag color="blue">PO {row.purchaseOrder.orderNo}</Tag> : null}</>}
      subtitle={`${row.product?.name || row.cargoName || "Chưa có hàng hóa"} · ${qtyLabel(row.plannedQty, row.plannedQtyUnit)}`}
      action={<><Button size="small" icon={<ArrowLeftOutlined />} onClick={() => navigate("/operations/charter-orders")}>Danh sách</Button>{open ? <Button size="small" icon={<EditOutlined />} onClick={() => navigate(`/operations/charter-orders/${row.id}/edit`)}>Sửa đơn</Button> : null}{nextActions}</>}
    />
    <MetaStrip items={[
      { label: "Chủ tàu", value: row.owner?.name || "Chưa chọn" },
      { label: "Tàu", value: row.vessel?.name || "Chưa chọn" },
      { label: "Tuyến", value: routeLabel(row) },
      { label: "Laycan", value: laycanLabel(row) },
      { label: "Hồ sơ tàu", value: readiness.text, tone: readiness.tone },
      { label: "Phụ lục", value: row.appendix?.appendixNo || "Chưa sinh", tone: row.appendix ? undefined : "warning" },
    ]} />
    <Tabs className="charter-detail-tabs" size="small" activeKey={tab} onChange={(key) => { const next = new URLSearchParams(searchParams); if (key === "info") next.delete("tab"); else next.set("tab", key); setSearchParams(next, { replace: true }); }} items={[
      { key: "info", label: "Thông tin đơn", children: <>
        <DetailSection title="Hàng hóa & tuyến"><InfoGrid items={[
          { label: "Hàng hóa", value: row.product?.name || row.cargoName },
          { label: "Số lượng dự kiến", value: qtyLabel(row.plannedQty, row.plannedQtyUnit), numeric: true },
          { label: "Dung sai", value: row.qtyTolerancePercent != null ? `${numberLabel(row.qtyTolerancePercent)}%` : "-" },
          { label: "Cảng xếp", value: row.loadingPort },
          { label: "Cảng dỡ", value: row.dischargePort },
          { label: "Kho nhận", value: row.receivingWarehouse ? <Tooltip title={row.receivingWarehouse.name}>{row.receivingWarehouse.code}</Tooltip> : "-" },
          { label: "Laycan", value: laycanLabel(row) },
          { label: "Bảo hiểm hàng hóa", value: row.insuranceRequired ? <Tag color={insuranceMissing ? "red" : "blue"}>{insuranceMissing ? "Có yêu cầu · chưa đăng ký" : "Có yêu cầu"}</Tag> : "Không" },
          { label: "Ghi chú", value: row.note, span: "all" },
        ]} /></DetailSection>
        <DetailSection title="Chủ tàu & tàu" extra={row.vesselId ? <Button size="small" type="link" onClick={() => navigate(`/operations/vessels/${row.vesselId}`)}>Xem tàu</Button> : null}>
          <InfoGrid items={[
            { label: "Chủ tàu", value: row.owner?.name },
            { label: "Tàu", value: row.vessel?.name },
            { label: "IMO", value: row.vessel?.imoNo },
            { label: "Quốc tịch", value: row.vessel?.nationality },
          ]} />
          {check ? <div style={{ marginTop: 10 }}>{checkAlert(check)}</div> : null}
        </DetailSection>
      </> },
      { key: "contract", label: "Hợp đồng & Phụ lục", children: <DetailSection title="Hợp đồng & phụ lục"><InfoGrid items={[
        { label: "Hợp đồng", value: row.contract ? <Typography.Link onClick={() => navigate(`/operations/charter-contracts/${row.contractId}`)}>{row.contract.contractNo}</Typography.Link> : "-" },
        { label: "Phụ lục", value: row.appendix ? <Typography.Link onClick={() => navigate(`/operations/charter-appendices/${row.appendixId}`)}>{row.appendix.appendixNo}</Typography.Link> : <Tag color="gold">Chưa sinh</Tag> },
        { label: "File phụ lục", value: row.appendix?.fileUrl || row.appendixFileUrl ? <Typography.Link href={row.appendix?.fileUrl || row.appendixFileUrl || undefined} target="_blank">Xem file</Typography.Link> : "-" },
      ]} /></DetailSection> },
      { key: "insurance", label: tabLabel("Bảo hiểm", row.insurances?.length ?? 0, insuranceMissing), children: row.insuranceRequired ? <RegistrationPanel kind="insurance" order={row} onSaved={refresh} /> : <Alert type="info" showIcon message="Đơn này không yêu cầu mua bảo hiểm hàng hóa." /> },
      { key: "inspection", label: tabLabel("Giám định", row.inspections?.length ?? 0), children: <RegistrationPanel kind="inspection" order={row} onSaved={refresh} /> },
      { key: "agent", label: tabLabel("Đại lý tàu", row.agentRegistrations?.length ?? 0), children: <RegistrationPanel kind="agent" order={row} onSaved={refresh} /> },
      { key: "cost", label: "Chi phí / Bảng giá", children: <DetailSection title="Chi phí dự kiến" hint={row.purchaseOrderId ? undefined : "Đơn trực tiếp, không gắn TERM"} extra={<Button size="small" type="primary" icon={<DollarOutlined />} disabled={!row.purchaseOrderId} loading={costMutation.isPending} onClick={() => costMutation.mutate()}>Đưa chi phí vào TERM</Button>}>
        <InfoGrid items={[
          { label: "Giá thuê VND/lít", value: numberLabel(row.freightRateVndPerLiter), numeric: true },
          { label: "Cước dự kiến", value: `${numberLabel(freightEstimate)} đ`, numeric: true },
          { label: "Hao hụt", value: row.lossRatePercent != null ? `${numberLabel(row.lossRatePercent)}%` : "-" },
          { label: "Cơ sở số lượng", value: row.qtyBasis === "ACTUAL" ? "Thực tế" : row.qtyBasis },
          { label: "VAT cước", value: row.vatIncluded ? `Đã gồm${row.vatRate ? ` ${Number(row.vatRate)}%` : ""}` : `Chưa gồm${row.vatRate ? ` (${Number(row.vatRate)}%)` : ""}` },
          { label: "Bảo hiểm (gồm thuế)", value: `${numberLabel((row.insurances ?? []).filter((item) => item.status !== "CANCELLED").reduce((sum, item) => sum + registrationAmount("insurance", item), 0))} đ`, numeric: true },
          { label: "Giám định", value: `${numberLabel((row.inspections ?? []).filter((item) => item.status !== "CANCELLED").reduce((sum, item) => sum + registrationAmount("inspection", item), 0))} đ`, numeric: true },
          { label: "Đại lý tàu", value: `${numberLabel((row.agentRegistrations ?? []).filter((item) => item.status !== "CANCELLED").reduce((sum, item) => sum + registrationAmount("agent", item), 0))} đ`, numeric: true },
        ]} />
      </DetailSection> },
      { key: "files", label: tabLabel("File đính kèm", files.filter((file) => file.url).length), children: <DetailSection title="File đính kèm" hint={`${files.filter((file) => !file.url).length} file còn thiếu`}>
        <CommonTable<(typeof files)[number]> tableKey="operations:charter-order:files" size="small" pagination={false} rowKey="key" dataSource={files} columns={[
          { title: "Loại file", key: "name", dataIndex: "name", width: 320 },
          { title: "File", key: "url", dataIndex: "url", width: 120, render: (url) => url ? <Typography.Link href={url} target="_blank">Xem</Typography.Link> : <Tag color="red">Thiếu</Tag> },
        ]} />
      </DetailSection> },
    ]} />
    <Modal className="charter-modal" open={appendixOpen} width={480} title="Sinh phụ lục hợp đồng thuê tàu" onCancel={() => setAppendixOpen(false)} onOk={() => appendixForm.submit()} okText="Sinh phụ lục" cancelText="Hủy" okButtonProps={{ size: "small" }} cancelButtonProps={{ size: "small" }} confirmLoading={appendixMutation.isPending} destroyOnHidden>
      <Form form={appendixForm} layout="vertical" size="small" onFinish={(values) => appendixMutation.mutate(values)}>
        <div className="charter-form-grid">
          <Form.Item name="appendixNo" label="Số phụ lục" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="appendixDate" label="Ngày phụ lục" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item>
        </div>
        <Form.Item name="fileUrl" label="File phụ lục đã ký"><FileUploadField folder={`operations/charter-orders/${row.id}/appendix`} /></Form.Item>
      </Form>
    </Modal>
  </main>;
};
