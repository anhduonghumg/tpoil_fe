import { useEffect, useState } from "react";
import { Button, DatePicker, Input, InputNumber, Select, Space, Tabs, Tag, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs, { type Dayjs } from "dayjs";
import { CheckCircleOutlined, DownloadOutlined, MailOutlined, PrinterOutlined, ReloadOutlined, ScanOutlined, SearchOutlined, UploadOutlined } from "@ant-design/icons";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { EmployeeSelect } from "../../../shared/ui/EmployeeSelect";
import { FilterButton, FilterTags, RefreshButton } from "../../../shared/ui/TableFilter";
import type { ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { openPdfInNewTab } from "../../../shared/lib/pdfTab";
import { extractApiError } from "../../../shared/lib/httpError";
import { notify } from "../../../shared/lib/notification";
import "../sales.css";
import {
  type DocumentCheckKind,
  type DocumentCheckStatusFilter,
  type DocumentCheckTab,
  type DocumentSetRow,
  downloadDocumentSetsExcel,
  printDocumentSets,
  useConfirmSets,
  useDocumentSets,
  useMarkMailed,
  useMarkReceived,
  useRefreshDocumentSets,
} from "../documentCheckApi";
import { ConfirmSetsModal, DateNoteModal, DocumentCheckDrawer, KIND_LABEL } from "../ui/DocumentCheckDrawer";
import { DocumentCheckImportModal } from "../ui/DocumentCheckImportModal";
import { PaperReceiveModal } from "../ui/PaperReceiveModal";
import { useReprintGuard } from "../ui/ReprintGuard";

const STATUS_FILTER_LABEL: Record<DocumentCheckStatusFilter, string> = {
  unprinted: "Còn tờ chưa in",
  unmailed: "Đã in, chưa gửi thư",
  overdue: "Gửi thư quá hạn chưa nhận",
  stale: "Có tờ khác nội dung",
  reprinted: "Có tờ in lại nhiều lần",
  unconfirmed: "Chờ kế toán xác nhận",
  mismatch: "KT xác nhận khác hệ thống",
};
const REP_A_KEY = "tpoil:consignment-statement:rep-a";
const day = (value: string | null) => (value ? dayjs(value).format("DD/MM/YYYY") : "");
/** Kỳ mặc định: tháng trước → tháng này (đầu tháng vẫn đang thu chứng từ tháng trước). */
const defaultPeriod = (): [Dayjs, Dayjs] => [dayjs().subtract(1, "month").startOf("month"), dayjs().startOf("month")];

/** Ô tiến độ một loại chứng từ: "O" = không phát sinh, "đủ/tổng" tô màu, rê chuột xem chi tiết. */
function Progress({ row, kind, done, total }: { row: DocumentSetRow; kind: DocumentCheckKind; done: number; total: number }) {
  if (!total) {
    const legacy = row.legacy?.[kind === "LOT_ORDER" ? "lot" : kind === "RETAIL_ORDER" ? "retail" : "delivery"];
    return <span style={{ color: "#bfbfbf" }}>{legacy === "X" ? <Tooltip title="Theo file Excel cũ: có phát sinh">X</Tooltip> : "O"}</span>;
  }
  const b = row.breakdown[kind];
  const color = b.stale ? "#cf1322" : done === total ? "#389e0d" : "#d46b08";
  const parts = [
    b.paper && `${b.paper} đủ bằng giấy`,
    b.digital && `${b.digital} đủ bằng ký số`,
    b.waiting && `${b.waiting} đã gửi chờ nhận`,
    b.printed && `${b.printed} đã in chưa gửi`,
    b.unprinted && `${b.unprinted} chưa in`,
    b.stale && `${b.stale} khác nội dung`,
  ].filter(Boolean);
  return (
    <Tooltip title={`${KIND_LABEL[kind]}: ${parts.join(" · ")}`}>
      <span style={{ color, fontWeight: 600 }}>
        {done}/{total}
      </span>
    </Tooltip>
  );
}

function StatusCell({ row }: { row: DocumentSetRow }) {
  const value = row.accountantStatus ?? row.autoStatus;
  const tag = value === "COMPLETE" ? <Tag color="green">Đủ</Tag> : value === "INCOMPLETE" ? <Tag color="orange">Chưa đủ</Tag> : <Tag>Không phát sinh</Tag>;
  return (
    <Space size={2}>
      {tag}
      {row.staleCount > 0 && (
        <Tooltip title="Có tờ đã in / ký số rồi nhưng nội dung đã đổi — cần làm lại">
          <Tag color="red">{row.staleCount} đổi</Tag>
        </Tooltip>
      )}
    </Space>
  );
}

/**
 * Bán hàng → Theo dõi chứng từ (thay file Excel "Danh sách chứng từ"): mỗi dòng một bộ chứng từ khách × tháng gồm đơn lô,
 * đơn lẻ và bảng kê giao nhận. Hệ thống tự tính đủ / chưa đủ (bản giấy nhận về đúng bản đã in, hoặc khách ký số hợp lệ),
 * kế toán xác nhận lại; in bộ chứng từ, đánh dấu gửi thư / nhận thư theo loạt; xuất / nhập Excel.
 */
export default function DocumentCheckPage() {
  const { can } = useCan();
  const canTrack = can(PERMS.SALES_DOCUMENT_TRACK);
  const canConfirm = can(PERMS.SALES_DOCUMENT_CONFIRM);
  const [tab, setTab] = useState<DocumentCheckTab>("incomplete");
  const [period, setPeriod] = useState<[Dayjs, Dayjs] | null>(defaultPeriod);
  const [salesOwnerEmpId, setSalesOwnerEmpId] = useState<string | null>(null);
  const [accountingOwnerEmpId, setAccountingOwnerEmpId] = useState<string | null>(null);
  const [status, setStatus] = useState<DocumentCheckStatusFilter>();
  const [overdueDays, setOverdueDays] = useState(30);
  const [keyword, setKeyword] = useState("");
  const [searchText, setSearchText] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<string[]>([]);
  const [openSet, setOpenSet] = useState<string | null>(null);
  const [mark, setMark] = useState<"mailed" | "received" | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [paperOpen, setPaperOpen] = useState(false);
  const [printing, setPrinting] = useState(false);

  const filter = {
    monthFrom: period?.[0].format("YYYY-MM"),
    monthTo: period?.[1].format("YYYY-MM"),
    keyword: keyword || undefined,
    salesOwnerEmpId: salesOwnerEmpId ?? undefined,
    accountingOwnerEmpId: accountingOwnerEmpId ?? undefined,
    status,
    ...(status === "overdue" ? { overdueDays } : {}),
  };
  const list = useDocumentSets({ tab, ...filter, page, pageSize });
  const refresh = useRefreshDocumentSets();
  const mailed = useMarkMailed();
  const received = useMarkReceived();
  const confirm = useConfirmSets();
  const reprint = useReprintGuard();

  useEffect(() => setSelected([]), [tab, period, salesOwnerEmpId, accountingOwnerEmpId, status, keyword]);

  const rows = list.data?.items ?? [];
  const counts = list.data?.counts;
  const singleMonth = period && period[0].isSame(period[1], "month") ? period[0].format("YYYY-MM") : null;

  const printSets = async () => {
    let repA: Record<string, string> = {};
    try {
      repA = JSON.parse(window.localStorage.getItem(REP_A_KEY) || "{}");
    } catch {
      /* không có thì in dòng chấm */
    }
    setPrinting(true);
    try {
      await reprint.run((choice) =>
        openPdfInNewTab(
          () => printDocumentSets({ setIds: selected, repAName: repA.repAName?.trim() || undefined, repATitle: repA.repATitle?.trim() || undefined, ...choice }),
          `bộ chứng từ ${selected.length} khách`,
        ),
      );
      void list.refetch();
    } catch (error) {
      notify.error(extractApiError(error).message || "Không in được bộ chứng từ");
    } finally {
      setPrinting(false);
    }
  };

  const columns: ColumnsType<DocumentSetRow> = [
    {
      title: "Khách",
      key: "customer",
      width: 140,
      fixed: "left",
      render: (_, row) => (
        <Tooltip title={row.customer.name}>
          <a className="data-grid-strong" onClick={() => setOpenSet(row.id)}>
            {row.customer.code}
          </a>
        </Tooltip>
      ),
    },
    { title: "Tháng", key: "month", width: 72, render: (_, row) => dayjs(`${row.month}-01`).format("MM/YYYY") },
    { title: "Đơn lô", key: "lot", width: 70, align: "center", render: (_, row) => <Progress row={row} kind="LOT_ORDER" done={row.lotDone} total={row.lotTotal} /> },
    { title: "Đơn lẻ", key: "retail", width: 70, align: "center", render: (_, row) => <Progress row={row} kind="RETAIL_ORDER" done={row.retailDone} total={row.retailTotal} /> },
    {
      title: "Bảng kê",
      key: "statement",
      width: 70,
      align: "center",
      render: (_, row) => <Progress row={row} kind="DELIVERY_STATEMENT" done={row.statementDone} total={row.statementTotal} />,
    },
    { title: "Trạng thái", key: "status", width: 150, render: (_, row) => <StatusCell row={row} /> },
    {
      title: "KT xác nhận",
      key: "accountant",
      width: 150,
      render: (_, row) =>
        row.accountantStatus ? (
          <Tooltip title={`${row.accountantBy ?? ""} ${day(row.accountantAt)}: ${row.accountantNote ?? ""}`}>
            <span className="data-grid-clip" style={{ color: row.accountantStatus === "COMPLETE" ? "#389e0d" : "#d46b08" }}>
              {row.accountantStatus === "COMPLETE" ? "Đủ" : "Chưa đủ"} · {row.accountantNote}
            </span>
          </Tooltip>
        ) : (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>—</Typography.Text>
        ),
    },
    { title: "Người QL", key: "salesOwner", width: 130, ellipsis: true, render: (_, row) => row.salesOwner ?? "" },
    { title: "Kế toán", key: "accountingOwner", width: 130, ellipsis: true, render: (_, row) => row.accountingOwner ?? "" },
    {
      title: "Người in",
      key: "printers",
      width: 130,
      ellipsis: true,
      render: (_, row) => (
        <Tooltip title={row.reprints ? `In lại ${row.reprints} lần` : undefined}>
          <span>
            {row.printers.join(", ")}
            {row.reprints ? <span style={{ color: "#d46b08" }}> (+{row.reprints})</span> : null}
          </span>
        </Tooltip>
      ),
    },
    { title: "Gửi thư", key: "mailedAt", width: 88, render: (_, row) => day(row.mailedAt) },
    { title: "Nhận thư", key: "receivedAt", width: 88, render: (_, row) => day(row.receivedAt) },
    {
      title: "Ghi chú",
      key: "note",
      width: 200,
      render: (_, row) => (
        <Tooltip title={row.note}>
          <span className="data-grid-clip">{row.note}</span>
        </Tooltip>
      ),
    },
  ];

  const activeFilterCount = [period, salesOwnerEmpId, accountingOwnerEmpId, status].filter(Boolean).length;
  const filterTags = [
    period && {
      key: "period",
      label: `Tháng: ${period[0].format("MM/YYYY")}${period[1].isSame(period[0], "month") ? "" : ` – ${period[1].format("MM/YYYY")}`}`,
      onClear: () => { setPeriod(null); setPage(1); },
    },
    salesOwnerEmpId && { key: "sales", label: "Đang lọc theo người quản lý", onClear: () => { setSalesOwnerEmpId(null); setPage(1); } },
    accountingOwnerEmpId && { key: "acc", label: "Đang lọc theo kế toán", onClear: () => { setAccountingOwnerEmpId(null); setPage(1); } },
    status && {
      key: "status",
      label: status === "overdue" ? `Gửi thư quá ${overdueDays} ngày chưa nhận` : STATUS_FILTER_LABEL[status],
      onClear: () => { setStatus(undefined); setPage(1); },
    },
  ].filter(Boolean) as ActiveFilterTag[];

  const filterPanel = (
    <div className="table-filter-panel">
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Tháng</Typography.Text>
        <DatePicker.RangePicker
          size="small"
          picker="month"
          format="MM/YYYY"
          style={{ width: "100%" }}
          value={period}
          onChange={(v) => { setPeriod(v?.[0] && v[1] ? [v[0], v[1]] : null); setPage(1); }}
          presets={[
            { label: "Tháng này", value: [dayjs(), dayjs()] },
            { label: "Tháng trước", value: [dayjs().subtract(1, "month"), dayjs().subtract(1, "month")] },
            { label: "Năm nay", value: [dayjs().startOf("year"), dayjs()] },
          ]}
        />
      </div>
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Người quản lý (kinh doanh)</Typography.Text>
        <EmployeeSelect size="small" style={{ width: "100%" }} placeholder="Mọi người" value={salesOwnerEmpId} onChange={(v) => { setSalesOwnerEmpId(v ? String(v) : null); setPage(1); }} />
      </div>
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Kế toán phụ trách</Typography.Text>
        <EmployeeSelect departmentCode="TCKT" size="small" style={{ width: "100%" }} placeholder="Mọi người" value={accountingOwnerEmpId} onChange={(v) => { setAccountingOwnerEmpId(v ? String(v) : null); setPage(1); }} />
      </div>
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Tình trạng</Typography.Text>
        <Select
          size="small"
          allowClear
          style={{ width: "100%" }}
          placeholder="Tất cả"
          value={status}
          onChange={(v) => { setStatus(v); setPage(1); }}
          options={(Object.keys(STATUS_FILTER_LABEL) as DocumentCheckStatusFilter[]).map((value) => ({ value, label: STATUS_FILTER_LABEL[value] }))}
        />
        {status === "overdue" && (
          <Space size={4} style={{ marginTop: 6, fontSize: 12 }}>
            Quá
            <InputNumber size="small" min={1} max={365} value={overdueDays} onChange={(v) => { setOverdueDays(v ?? 30); setPage(1); }} style={{ width: 70 }} />
            ngày
          </Space>
        )}
      </div>
      <div style={{ textAlign: "right" }}>
        <Button size="small" onClick={() => { setPeriod(null); setSalesOwnerEmpId(null); setAccountingOwnerEmpId(null); setStatus(undefined); setPage(1); }}>
          Xóa lọc
        </Button>
      </div>
    </div>
  );

  const tabExtra = (
    <div className="sales-orders-tabs-extra">
      <Input
        allowClear
        size="small"
        style={{ width: 200 }}
        prefix={<SearchOutlined />}
        placeholder="Tìm mã khách"
        value={searchText}
        onChange={(event) => {
          setSearchText(event.target.value);
          if (!event.target.value) { setKeyword(""); setPage(1); }
        }}
        onPressEnter={() => { setKeyword(searchText.trim()); setPage(1); }}
      />
      <FilterButton count={activeFilterCount} open={filterOpen} onOpenChange={setFilterOpen} content={filterPanel} />
      <RefreshButton loading={list.isFetching} onClick={() => list.refetch()} />
    </div>
  );

  const toolbar = (
    <Space wrap size={6}>
      <Tooltip title="In gộp một file mọi tờ chưa đủ của các bộ đã chọn (đơn lô, đơn lẻ, bảng kê)">
        <Button size="small" type="primary" icon={<PrinterOutlined />} disabled={!selected.length} loading={printing} onClick={() => void printSets()}>
          In bộ chứng từ{selected.length ? ` (${selected.length})` : ""}
        </Button>
      </Tooltip>
      {canTrack && (
        <>
          <Button size="small" icon={<MailOutlined />} disabled={!selected.length} onClick={() => setMark("mailed")}>
            Đánh dấu đã gửi thư
          </Button>
          <Button size="small" icon={<CheckCircleOutlined />} disabled={!selected.length} onClick={() => setMark("received")}>
            Đánh dấu đã nhận
          </Button>
        </>
      )}
      {canConfirm && (
        <Button size="small" disabled={!selected.length} onClick={() => setConfirmOpen(true)}>
          Kế toán xác nhận
        </Button>
      )}
      <Tooltip title={singleMonth ? "Lập lại danh sách tờ của mọi khách trong tháng (hệ thống vẫn tự làm mới mỗi phút và mỗi đêm)" : "Chọn một tháng để làm mới"}>
        <Button size="small" icon={<ReloadOutlined />} disabled={!singleMonth} loading={refresh.isPending} onClick={() => singleMonth && refresh.mutate({ month: singleMonth })}>
          Làm mới tháng
        </Button>
      </Tooltip>
    </Space>
  );

  const total = list.data?.total ?? 0;
  const tabItems = [
    { key: "incomplete", label: counts?.incomplete ? <span className="sales-tab-attention">Chưa đủ ({counts.incomplete})</span> : "Chưa đủ (0)" },
    { key: "complete", label: `Đủ (${counts?.complete ?? 0})` },
    { key: "all", label: `Tất cả (${counts?.all ?? 0})` },
  ];

  return (
    <div className="sales-orders-page" style={{ padding: 10 }}>
      <div
        className="sales-orders-page-header"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 12, flexWrap: "wrap" }}
      >
        <Typography.Title level={4} style={{ margin: 0 }}>
          Bán hàng <span className="sales-orders-page-separator">/</span> Theo dõi chứng từ
        </Typography.Title>
        <Space size={6}>
          {canTrack && (
            <Button size="small" type="primary" icon={<ScanOutlined />} onClick={() => setPaperOpen(true)}>
              Nhận bản giấy
            </Button>
          )}
          {canConfirm && (
            <Button size="small" icon={<UploadOutlined />} onClick={() => setImportOpen(true)}>
              Nhập Excel cũ
            </Button>
          )}
          <Button size="small" icon={<DownloadOutlined />} onClick={() => void downloadDocumentSetsExcel({ tab, ...filter })}>
            Xuất Excel
          </Button>
        </Space>
      </div>

      <div className="sales-orders-tabs">
        <Tabs activeKey={tab} items={tabItems} onChange={(next) => { setTab(next as DocumentCheckTab); setPage(1); }} tabBarExtraContent={{ right: tabExtra }} />
      </div>

      <FilterTags items={filterTags} />

      <CommonTable<DocumentSetRow>
        tableKey="sales-document-check"
        className="sales-grid"
        size="small"
        rowKey="id"
        loading={list.isLoading}
        columns={columns}
        dataSource={rows}
        toolbar={toolbar}
        scroll={{ x: 1400 }}
        rowSelection={{ selectedRowKeys: selected, onChange: (keys) => setSelected(keys as string[]) }}
        onRow={(row) => ({ onDoubleClick: () => setOpenSet(row.id) })}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          pageSizeOptions: [20, 50, 100, 200],
          showTotal: (count) => `${count} bộ chứng từ`,
          onChange: (p, size) => { setPage(p); setPageSize(size); },
        }}
        locale={{
          emptyText:
            keyword || activeFilterCount > 1 || status
              ? "Không có bộ chứng từ nào khớp bộ lọc"
              : tab === "incomplete"
                ? "Không còn bộ chứng từ nào chưa đủ"
                : "Chưa có bộ chứng từ — bấm “Làm mới tháng” để lập",
        }}
      />

      <DocumentCheckDrawer setId={openSet} onClose={() => setOpenSet(null)} />
      <DateNoteModal
        open={!!mark}
        title={mark === "mailed" ? `Đánh dấu đã gửi thư (${selected.length} bộ)` : `Đánh dấu đã nhận bản giấy (${selected.length} bộ)`}
        hint={mark === "mailed" ? "Áp cho mọi tờ đã in mà chưa nhận về của các bộ đã chọn." : "Áp cho mọi tờ đã in mà chưa nhận đúng bản đã in của các bộ đã chọn."}
        loading={mailed.isPending || received.isPending}
        onCancel={() => setMark(null)}
        onOk={(value) => (mark === "mailed" ? mailed : received).mutate({ setIds: selected, ...value }, { onSuccess: () => setMark(null) })}
      />
      <ConfirmSetsModal
        open={confirmOpen}
        count={selected.length}
        onClose={(payload) => {
          if (!payload) return setConfirmOpen(false);
          confirm.mutate({ setIds: selected, ...payload }, { onSuccess: () => { setConfirmOpen(false); setSelected([]); } });
        }}
      />
      <DocumentCheckImportModal open={importOpen} onClose={() => setImportOpen(false)} />
      <PaperReceiveModal open={paperOpen} onClose={() => setPaperOpen(false)} />
      {reprint.modal}
    </div>
  );
}
