import { useEffect, useState } from "react";
import { Alert, Button, DatePicker, Descriptions, Drawer, Empty, Input, Modal, Pagination, Popover, Select, Space, Spin, Table, Tag, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CalendarOutlined, DownloadOutlined, ExclamationCircleOutlined, FilterOutlined, InfoCircleOutlined, SearchOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import { Link } from "react-router-dom";
import { http } from "../../shared/lib/http";
import { extractApiError } from "../../shared/lib/httpError";
import { notify } from "../../shared/lib/notification";
import { CommonTable, TextColumnFilter } from "../../shared/ui/CommonTable";
import { FilterTags, RefreshButton } from "../../shared/ui/TableFilter";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../shared/ui/MobileList";
import { useIsMobile } from "../../shared/ui/mobile";
import { PageHeader } from "../../shared/ui/PageHeader";
import type { BankRef, Movement, Report, ReportQuery, ReportRow, Totals } from "./types";
import "../../shared/ui/data-grid.css";
import "./supplier-payables.css";

const showDate = (day: string) => dayjs(day).format("DD/MM/YYYY");
const formatMoney = (value: string | number) => {
  const text = String(value);
  if (!/^-?\d+(\.\d+)?$/.test(text)) return Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 4 });
  const [whole, fraction] = text.split(".");
  return new Intl.NumberFormat("vi-VN").format(BigInt(whole)) + (fraction ? `,${fraction}` : "");
};
const nowVN = () => dayjs(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()));
const currentPeriod = (): [Dayjs, Dayjs] => [nowVN().startOf("month"), nowVN()];
const moneyKeys = ["opening", "purchases", "payments", "adjustments", "closing"] as const;
const labels = { opening: "Nợ đầu kỳ", purchases: "Mua trong kỳ", payments: "Đã trả trong kỳ", adjustments: "Điều chỉnh ±", closing: "Nợ cuối kỳ" };
const reportRequest = async (params: ReportQuery) => {
  const response = await http.get("/supplier-payables-report", { params });
  return (response.data?.data ?? response.data) as Report;
};

function Amount({ value, closing = false }: { value: string; closing?: boolean }) {
  const advance = closing && Number(value) < 0;
  return <span className={`data-grid-num${closing ? " data-grid-strong" : ""}${advance ? " supplier-payables-advance" : ""}`}>
    {Number(value) === 0 ? <span className="data-grid-empty" title="0">—</span> : formatMoney(advance ? value.slice(1) : value)}{advance ? <small> ứng trước</small> : null}
  </span>;
}
function BankLinks({ row }: { row: Movement }) {
  const [selectedBank, setSelectedBank] = useState<BankRef | null>(null);
  return <>{row.banks.map((bank) => <div key={bank.id} className="supplier-payables-bank-cell">
    <Button size="small" type="link" className="supplier-payables-source-link" onClick={() => setSelectedBank(bank)}>{bank.reference}</Button>
    <span className="data-grid-sub">{showDate(bank.date)} · {bank.bankCode} · {bank.accountNo}</span>
  </div>)}<Modal title="Dòng sao kê liên quan" open={Boolean(selectedBank)} onCancel={() => setSelectedBank(null)} footer={<Button size="small" onClick={() => setSelectedBank(null)}>Đóng</Button>}>
    {selectedBank && <Descriptions size="small" column={1} items={[
      { key: "date", label: "Ngày", children: showDate(selectedBank.date) },
      { key: "account", label: "Tài khoản công ty", children: `${selectedBank.bankCode} · ${selectedBank.accountNo}` },
      { key: "amount", label: selectedBank.direction === "IN" ? "Tiền vào trên sao kê" : "Tiền ra trên sao kê", children: `${formatMoney(selectedBank.amount)} ${selectedBank.currency}` },
      { key: "ref", label: "Mã tham chiếu", children: selectedBank.reference },
      { key: "party", label: "Đối tác", children: selectedBank.counterpartyName ?? "—" },
      { key: "content", label: "Nội dung", children: selectedBank.description },
    ]} />}
  </Modal></>;
}
function SummaryAmounts({ totals, currency }: { totals: Totals; currency: string }) {
  return <div className="supplier-payables-totals">
    <span>Còn phải trả: <strong>{formatMoney(totals.payable)} {currency}</strong></span>
    <span>Ứng trước / trả thừa: <strong>{formatMoney(totals.advance)} {currency}</strong></span>
  </div>;
}

export default function SupplierPayablesPage() {
  const mobile = useIsMobile();
  const [period, setPeriod] = useState<[Dayjs, Dayjs]>(currentPeriod);
  const [keyword, setKeyword] = useState<string>();
  const [searchDraft, setSearchDraft] = useState("");
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [legalEntityId, setLegalEntityId] = useState<string>();
  const [currency, setCurrency] = useState("VND");
  const [page, setPage] = useState(1);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReportRow | null>(null);
  const [downloading, setDownloading] = useState(false);
  const params: ReportQuery = { dateFrom: period[0].format("YYYY-MM-DD"), dateTo: period[1].format("YYYY-MM-DD"), keyword, legalEntityId, currency, page, pageSize: 30 };
  const query = useQuery({ queryKey: ["supplier-payables-report", params], queryFn: () => reportRequest(params) });
  const report = query.data;
  const detailParams: ReportQuery = { ...params, keyword: undefined, page: 1, supplierPartyId: selected?.supplier.id, legalEntityId: selected?.legalEntity.id };
  const detailQuery = useQuery({ queryKey: ["supplier-payables-report", "detail", detailParams], queryFn: () => reportRequest(detailParams), enabled: Boolean(selected) });
  const detail = detailQuery.data?.rows.find((row) => row.key === selected?.key);
  const changeKeyword = (value?: string) => { setKeyword(value); setSearchDraft(value ?? ""); setPage(1); };
  useEffect(() => { setSelected(null); }, [params.dateFrom, params.dateTo, keyword, legalEntityId, currency]);

  const download = async (onlySelected = false) => {
    setDownloading(true);
    try {
      const exportParams = onlySelected ? detailParams : params;
      const response = await http.get("/supplier-payables-report/export.xlsx", { params: { ...exportParams, page: 1 }, responseType: "blob" });
      const url = URL.createObjectURL(response.data as Blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `cong-no-ncc${onlySelected ? `-${selected?.supplier.code}` : ""}-${params.dateFrom}-${params.dateTo}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      const body = (error as { response?: { data?: Blob } })?.response?.data;
      let message = extractApiError(error).message;
      if (body instanceof Blob) {
        try { const data = JSON.parse(await body.text()); message = data.message ?? data.error?.message ?? message; } catch { /* Keep the readable error. */ }
      }
      notify.error(message || "Không xuất được báo cáo Excel");
    } finally { setDownloading(false); }
  };
  const today = nowVN();
  const periodPicker = <DatePicker.RangePicker size="small" aria-label="Kỳ báo cáo công nợ" allowClear={false} format="DD/MM/YYYY" value={period}
    style={{ width: mobile ? "100%" : 240 }} presets={[
      { label: "Tháng này", value: [today.startOf("month"), today] },
      { label: "Tháng trước", value: [today.subtract(1, "month").startOf("month"), today.subtract(1, "month").endOf("month")] },
      { label: "Quý này", value: [today.month(Math.floor(today.month() / 3) * 3).startOf("month"), today] },
      { label: "Năm nay", value: [today.startOf("year"), today] },
    ]} onChange={(value) => { if (value?.[0] && value[1]) { setPeriod([value[0], value[1]]); setPage(1); setActiveTool(null); } }} />;
  const entityPicker = <Select size="small" allowClear showSearch optionFilterProp="label" aria-label="Pháp nhân" placeholder="Mọi pháp nhân" value={legalEntityId}
    style={{ width: mobile ? "100%" : 180 }} options={(report?.legalEntities ?? []).map((entity) => ({ value: entity.id, label: `${entity.code} · ${entity.name}` }))}
    onChange={(value) => { setLegalEntityId(value); setPage(1); setActiveTool(null); }} />;
  const currencyPicker = <Select size="small" aria-label="Loại tiền" value={currency} style={{ width: mobile ? "100%" : 80 }}
    options={["VND", "USD", "EUR"].map((code) => ({ value: code, label: code }))} onChange={(value) => { setCurrency(value); setPage(1); setActiveTool(null); }} />;
  const filters = [
    { key: "period", label: `${showDate(params.dateFrom)} – ${showDate(params.dateTo)}`, onClear: () => { setPeriod(currentPeriod()); setPage(1); } },
    ...(keyword ? [{ key: "keyword", label: `NCC: ${keyword}`, onClear: () => changeKeyword(undefined) }] : []),
    ...(legalEntityId ? [{ key: "entity", label: `Pháp nhân: ${report?.legalEntities.find((item) => item.id === legalEntityId)?.code ?? legalEntityId}`, onClear: () => { setLegalEntityId(undefined); setPage(1); } }] : []),
  ];
  const columns: ColumnsType<ReportRow> = [
    { title: "Nhà cung cấp", key: "supplier", width: 320, render: (_, row) => <div className="supplier-payables-party-cell">
      <div className="supplier-payables-party-top">
        <Button size="small" type="link" className="supplier-payables-code" aria-label={`Xem công nợ ${row.supplier.name}`} onClick={() => setSelected(row)}>{row.supplier.code}</Button>
        <span className="supplier-payables-entity">{row.legalEntity.code}</span>
        {row.provisional && <Tooltip title="Có phát sinh theo đơn tạm tính TERM"><span className="supplier-payables-provisional">Tạm tính</span></Tooltip>}
        {row.issueCount > 0 && <Tooltip title={`${row.issueCount} chứng từ cần kiểm tra`}><Button size="small" type="text" className="supplier-payables-row-warning" aria-label={`Xem chứng từ cần kiểm tra của ${row.supplier.code}`} icon={<ExclamationCircleOutlined />} onClick={() => { setSelected(row); }} /></Tooltip>}
      </div>
      <Tooltip title={row.supplier.name} placement="topLeft"><span className="data-grid-sub data-grid-clip supplier-payables-party-name">{row.supplier.name}</span></Tooltip>
    </div> },
    ...moneyKeys.map<ColumnsType<ReportRow>[number]>((key) => ({ title: labels[key], dataIndex: key, key, width: 165, align: "right", className: key === "closing" ? "supplier-payables-closing" : undefined, render: (value) => <Amount value={value} closing={key === "closing"} /> })),
  ];
  const detailColumns: ColumnsType<Movement> = [
    { title: "Ngày", dataIndex: "date", key: "date", width: 110, render: showDate },
    { title: "Chứng từ / nội dung", key: "document", width: 290, render: (_, row) => <div className="supplier-payables-document-cell">
      {row.sourceHref ? <Link to={row.sourceHref}>{row.documentNo}</Link> : <strong>{row.documentNo}</strong>}
      <span className="data-grid-sub data-grid-clip" title={row.description}>{row.description}</span>
    </div> },
    { title: "Tăng nợ", dataIndex: "increase", key: "increase", width: 140, align: "right", render: (value) => <Amount value={value} /> },
    { title: "Giảm nợ", dataIndex: "decrease", key: "decrease", width: 140, align: "right", render: (value) => <Amount value={value} /> },
    { title: "Còn nợ", dataIndex: "balance", key: "balance", width: 160, align: "right", render: (value) => <Amount value={value} closing /> },
    { title: "Sao kê liên quan", key: "bank", width: 250, render: (_, row) => row.banks.length ? <BankLinks row={row} /> : <span className="data-grid-sub">—</span> },
  ];
  const actions = <>
    <RefreshButton loading={query.isFetching} onClick={() => query.refetch()} />
    <Button size="small" aria-label="Xuất Excel" icon={<DownloadOutlined />} loading={downloading} disabled={!report || query.isError || query.isFetching} onClick={() => download()}>{mobile ? null : "Xuất Excel"}</Button>
  </>;
  const summary = () => report ? <Table.Summary.Row className="supplier-payables-summary">
    <Table.Summary.Cell index={0}>Tổng cộng</Table.Summary.Cell>
    {moneyKeys.map((key, index) => <Table.Summary.Cell key={key} index={index + 1} align="right"><Amount value={report.totals[key]} /></Table.Summary.Cell>)}
  </Table.Summary.Row> : null;

  return <div className="page-shell supplier-payables-page">
    {!mobile && <PageHeader title="Công nợ phải trả nhà cung cấp" actions={actions} />}
    {!mobile && <div className="supplier-payables-tools">{periodPicker}
      <Input.Search size="small" aria-label="Tìm nhà cung cấp" placeholder="Mã hoặc tên nhà cung cấp" allowClear value={searchDraft} style={{ width: 210 }}
        onChange={(event) => { setSearchDraft(event.target.value); if (!event.target.value) changeKeyword(undefined); }} onSearch={(value) => changeKeyword(value.trim() || undefined)} />
      {entityPicker}{currencyPicker}
    </div>}
    {mobile && <MobileActiveFilters items={filters} />}
    {query.isError && <Alert type="error" showIcon message="Không tải được báo cáo công nợ" description={extractApiError(query.error).message} />}
    <div className="supplier-payables-overview">
      {report && <SummaryAmounts totals={report.totals} currency={report.currency} />}
      <div className="supplier-payables-note-actions">
        <Popover trigger="click" placement="bottomRight" title="Cách tính công nợ" content={<div className="supplier-payables-explanation">
          <p>Nợ cuối kỳ = Nợ đầu kỳ + Mua trong kỳ − Đã trả trong kỳ + Điều chỉnh.</p>
          <p>Nợ cuối kỳ âm là ứng trước / trả thừa. Số liệu tính theo ngày ghi nhận công nợ và ngày chi.</p>
          <p>Đơn thương mại chưa có hóa đơn ghi sổ nằm trong “Cần kiểm tra”; tiền chi vẫn tính ứng trước. TERM dùng đơn tạm đã lưu và chênh lệch giá chính thức đã chốt.</p>
        </div>}><Button size="small" type="text" icon={<InfoCircleOutlined />}>Cách tính</Button></Popover>
        {report && report.issues.length > 0 && <Button size="small" type="text" className="supplier-payables-attention" icon={<ExclamationCircleOutlined />} onClick={() => setIssuesOpen(true)}>Cần kiểm tra ({report.issues.length})</Button>}
      </div>
    </div>
    {mobile ? <>
      {query.isPending ? <Spin /> : report?.rows.length ? <MobileList>{report.rows.map((row) => <MobileListItem key={row.key}
        title={`${row.supplier.code} · ${row.supplier.name}`} description={<>{row.legalEntity.code}{row.issueCount ? ` · ${row.issueCount} chứng từ cần kiểm tra` : ""}</>}
        status={row.provisional ? <Tag>Có tạm tính TERM</Tag> : undefined}
        moreLabel={`Xem công nợ ${row.supplier.code}`} detailsTitle="Công nợ nhà cung cấp"
        details={<><MobileListValues items={moneyKeys.map((key) => ({ label: labels[key], value: <><Amount value={row[key]} closing={key === "closing"} /> {currency}</> }))} /><Button size="small" type="link" onClick={() => setSelected(row)}>Xem chứng từ và các lần trả tiền</Button></>}>
        <MobileListValues items={[{ label: "Nợ cuối kỳ", value: <><Amount value={row.closing} closing /> {currency}</> }]} />
      </MobileListItem>)}</MobileList> : !query.isError && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có công nợ hoặc phát sinh trong kỳ" />}
      <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool} tools={[
        { key: "period", label: "Chọn kỳ báo cáo", icon: <CalendarOutlined />, active: true, content: periodPicker },
        { key: "search", label: "Tìm nhà cung cấp", icon: <SearchOutlined />, active: Boolean(keyword), content: <TextColumnFilter value={keyword} onApply={changeKeyword} label="Mã hoặc tên NCC" close={() => setActiveTool(null)} /> },
        { key: "filter", label: "Pháp nhân và loại tiền", icon: <FilterOutlined />, active: Boolean(legalEntityId) || currency !== "VND", content: <Space direction="vertical" style={{ width: "100%" }}>{entityPicker}{currencyPicker}</Space> },
      ]} actions={actions} summary={query.isPending ? "Đang tải…" : query.isError ? "Chưa tải được" : `${keyword || legalEntityId ? "Kết quả" : "Toàn bộ"}: ${report?.meta.total ?? 0} dòng`}
        pagination={report && report.meta.total > 30 ? <Pagination size="small" simple current={page} pageSize={30} total={report.meta.total} onChange={setPage} /> : null} />
    </> : <CommonTable<ReportRow> tableKey="supplier-payables-summary-v1" rowKey="key" size="small" loading={query.isFetching} columns={columns} dataSource={report?.rows ?? []}
      columnTools={{ supplier: { label: "Tìm nhà cung cấp", active: Boolean(keyword), render: (close) => <TextColumnFilter value={keyword} label="Mã hoặc tên NCC" onApply={changeKeyword} close={close} /> } }}
      toolbar={keyword || legalEntityId ? <FilterTags items={filters.filter((item) => item.key !== "period")} /> : undefined} summary={summary} scroll={{ x: 1145 }}
      pagination={{ size: "small", current: page, pageSize: 30, total: report?.meta.total ?? 0, hideOnSinglePage: true, showSizeChanger: false, onChange: setPage, showTotal: (total) => `${total} dòng` }}
      locale={{ emptyText: query.isError ? "Chưa tải được báo cáo" : "Không có công nợ hoặc phát sinh trong kỳ" }} />}

    <Drawer className="supplier-payables-drawer supplier-payables-issues" title="Chứng từ cần kiểm tra" width={mobile ? "100%" : 840} open={issuesOpen} onClose={() => setIssuesOpen(false)}>
      <Typography.Text type="secondary">{showDate(params.dateFrom)} – {showDate(params.dateTo)}</Typography.Text>
      {mobile ? <MobileList>{(report?.issues ?? []).map((issue, index) => <MobileListItem key={`${issue.documentNo}:${index}`} title={`${issue.supplier.code} · ${issue.documentNo}`} description={issue.message}
        moreLabel={`Xem chứng từ ${issue.documentNo}`} details={<Link to={issue.sourceHref}>Mở chứng từ</Link>} />)}</MobileList> : <CommonTable tableKey="supplier-payables-issues-v1" size="small" rowKey={(row) => `${row.legalEntity.id}:${row.documentNo}`} dataSource={report?.issues ?? []}
        columns={[{ title: "Nhà cung cấp / chứng từ", key: "doc", width: 250, render: (_, row) => <div className="supplier-payables-document-cell"><strong>{row.supplier.code}</strong><Link className="data-grid-clip" to={row.sourceHref}>{row.documentNo}</Link></div> }, { title: "Nội dung", dataIndex: "message", key: "message", width: 500, className: "supplier-payables-issue-message" }]}
        pagination={{ pageSize: 10, size: "small", hideOnSinglePage: true, showSizeChanger: false }} scroll={{ x: 750 }} />}
    </Drawer>
    <Drawer className="supplier-payables-drawer" title={selected ? `${selected.supplier.code} · ${selected.supplier.name}` : "Chi tiết công nợ"}
      width={mobile ? "100%" : 1120} open={Boolean(selected)} onClose={() => setSelected(null)}
      extra={<Button size="small" icon={<DownloadOutlined />} loading={downloading} disabled={!detail || detailQuery.isFetching || detailQuery.isError} onClick={() => download(true)}>Xuất Excel NCC này</Button>}>
      <Typography.Text type="secondary">{showDate(params.dateFrom)} – {showDate(params.dateTo)} · {selected?.legalEntity.code} · {currency}</Typography.Text>
      {detailQuery.isError ? <Alert type="error" message={extractApiError(detailQuery.error).message} /> : detailQuery.isPending ? <Spin /> : detail ? <>
        <div className="supplier-payables-totals"><span>Nợ đầu kỳ: <Amount value={detail.opening} closing /></span><span>Nợ cuối kỳ: <Amount value={detail.closing} closing /></span></div>
        {mobile ? <MobileList>{detail.movements.map((row) => <MobileListItem key={row.id} title={row.documentNo} description={<>{showDate(row.date)} · {row.description}</>}
          moreLabel={`Xem chứng từ ${row.documentNo}`} details={<>{row.sourceHref && <Link to={row.sourceHref}>Mở chứng từ</Link>}<BankLinks row={row} /></>}>
          <MobileListValues items={[{ label: "Tăng nợ", value: formatMoney(row.increase) }, { label: "Giảm nợ", value: formatMoney(row.decrease) }, { label: "Còn nợ", value: <Amount value={row.balance} closing /> }]} />
        </MobileListItem>)}</MobileList> : <CommonTable<Movement> tableKey="supplier-payables-movements-v1" size="small" rowKey="id" columns={detailColumns} dataSource={detail.movements} scroll={{ x: 1150 }} pagination={{ pageSize: 30, size: "small", showSizeChanger: false }} locale={{ emptyText: "Không có phát sinh trong kỳ; số dư chuyển từ kỳ trước" }} />}
        {detailQuery.data?.issues.map((issue) => <p className="supplier-payables-help" key={issue.documentNo}><Link to={issue.sourceHref}>{issue.documentNo}</Link>: {issue.message}</p>)}
      </> : <Empty description="Không có số liệu trong kỳ này" />}
    </Drawer>
  </div>;
}
