import { useMemo, useState } from "react";
import { Alert, Button, DatePicker, Dropdown, Empty, Modal, Select, Skeleton, Tabs, Tag, Tooltip, Upload, message } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CloseOutlined, DownloadOutlined, EyeOutlined, LinkOutlined, MoreOutlined, UploadOutlined } from "@ant-design/icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import { extractApiError } from "../../shared/lib/httpError";
import { CommonTable } from "../../shared/ui/CommonTable";
import { RefreshButton } from "../../shared/ui/TableFilter";
import {
  discrepancySummary, downloadBlob, ledgerFileId, misaReconApi, qtyText,
  type CardSummary, type LedgerFile, type MatchStatus,
} from "./misa-reconciliation/api";
import DiscrepancyTable from "./misa-reconciliation/DiscrepancyTable";
import MisaCardDrawer from "./misa-reconciliation/MisaCardDrawer";
import "../../shared/ui/data-grid.css";
import "../sales/sales.css";
import "./misa-reconciliation/misa-reconciliation.css";

const count = (card: CardSummary, status: MatchStatus) => card.statusCounts[status] ?? 0;
const num = (value: number) => (value ? <span>{value}</span> : <span className="ncc-muted">0</span>);
/** Chỉ nhớ cách ghép mã hàng MISA → hàng của mình (trên trình duyệt này), không nhớ file sổ. */
const MAPPING_STORE = "misa-reconciliation:mapping";
const readMapping = (): Record<string, string | null> => {
  try {
    return JSON.parse(localStorage.getItem(MAPPING_STORE) ?? "{}") as Record<string, string | null>;
  } catch {
    return {};
  }
};

/**
 * Đối soát hệ thống – MISA theo tháng: chọn file "Sổ chi tiết vật tư hàng hóa" tải từ MISA, hệ thống ghép với chứng từ
 * kho và hóa đơn của mình rồi dựng thẻ kho theo NCC × kho (xuất Excel như file kế toán vẫn làm tay).
 * File MISA chỉ nằm trên trình duyệt, gửi kèm mỗi lần đối soát; hệ thống không lưu.
 */
export default function MisaReconciliationPage() {
  const queryClient = useQueryClient();
  const [month, setMonthState] = useState<Dayjs>(() => dayjs().subtract(dayjs().date() <= 10 ? 1 : 0, "month"));
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Record<string, string | null>>(readMapping);
  const [tab, setTab] = useState<string>();
  const [cardKey, setCardKey] = useState<string>();
  const [checking, setChecking] = useState(false);
  const [mappingOpen, setMappingOpen] = useState(false);
  const [mappingDraft, setMappingDraft] = useState<Record<string, string | null>>({});
  const [exporting, setExporting] = useState<string>();
  const monthKey = month.format("YYYY-MM");
  const ledger: LedgerFile = file ? { file, mapping } : null;
  const queryKeyOf = (target: LedgerFile) => ["misa-reconciliation", monthKey, ledgerFileId(target)];

  const query = useQuery({ queryKey: queryKeyOf(ledger), queryFn: () => misaReconApi.overview(monthKey, ledger) });
  const data = query.data;
  const unmapped = (data?.mapping ?? []).filter((item) => !item.productId);
  const issues = data?.discrepancies ?? [];
  // Có lệch thì mở thẳng tab cảnh báo; người dùng đã chọn tab thì giữ.
  const activeTab = tab ?? (data?.ledger && issues.length ? "issues" : "cards");
  const productOptions = useMemo(
    () => (data?.products ?? []).map((product) => ({ value: product.id, label: product.code, title: product.name, search: `${product.code} ${product.name}` })),
    [data?.products],
  );

  // Đổi tháng thì bỏ sổ đang chọn (sổ MISA là của một tháng).
  const setMonth = (value: Dayjs) => {
    setMonthState(value);
    setFile(null);
    setTab(undefined);
  };
  const choose = async (picked: File) => {
    setChecking(true);
    try {
      const next: LedgerFile = { file: picked, mapping };
      const result = await misaReconApi.overview(monthKey, next);
      queryClient.setQueryData(queryKeyOf(next), result);
      setFile(picked);
      setTab(undefined);
      if (result.mapping.some((item) => !item.productId)) openMapping(result.mapping);
    } catch (error) {
      message.error(extractApiError(error).message);
    } finally {
      setChecking(false);
    }
  };
  const openMapping = (list = data?.mapping ?? []) => {
    setMappingDraft(Object.fromEntries(list.map((item) => [item.code, item.productId])));
    setMappingOpen(true);
  };
  const saveMapping = () => {
    const next = { ...mapping, ...mappingDraft };
    localStorage.setItem(MAPPING_STORE, JSON.stringify(next));
    setMapping(next);
    setMappingOpen(false);
  };
  const exportCard = async (card: CardSummary) => {
    setExporting(card.key);
    try {
      const { blob, fileName } = await misaReconApi.cardExcel(monthKey, card.key, ledger);
      downloadBlob(blob, fileName);
    } catch (error) {
      message.error(extractApiError(error).message);
    } finally {
      setExporting(undefined);
    }
  };

  const cardColumns: ColumnsType<CardSummary> = [
    {
      title: "NCC", key: "supplier", width: 150,
      render: (_, card) => <Tooltip title={card.supplier.name}><Button size="small" type="link" style={{ padding: 0 }} onClick={() => setCardKey(card.key)}>{card.supplier.code || card.supplier.name}</Button></Tooltip>,
    },
    { title: "Kho", key: "warehouse", width: 150, render: (_, card) => <Tooltip title={card.warehouse.name}><span>{card.warehouse.code || card.warehouse.name}</span></Tooltip> },
    {
      title: "Mặt hàng", key: "products", width: 240,
      render: (_, card) => <Tooltip title={card.products.map((item) => `${item.productName}: đầu ${qtyText(item.opening)} · nhập ${qtyText(item.inQty)} · xuất ${qtyText(item.outQty)} · cuối ${qtyText(item.closing)}`).join("\n")}>
        <span>{card.products.map((item) => item.productName).join(", ")}</span>
      </Tooltip>,
    },
    {
      title: "Chỗ lệch", key: "issues", width: 84, align: "right",
      render: (_, card) => (card.discrepancyCount ? <Tag color="red" style={{ marginInlineEnd: 0 }}>{card.discrepancyCount}</Tag> : num(0)),
    },
    { title: "Số dòng", key: "rowCount", width: 80, align: "right", render: (_, card) => card.rowCount },
    { title: "Khớp", key: "matched", width: 70, align: "right", render: (_, card) => num(count(card, "MATCHED")) },
    { title: "Lệch", key: "variance", width: 70, align: "right", render: (_, card) => count(card, "VARIANCE") ? <Tag color="gold">{count(card, "VARIANCE")}</Tag> : num(0) },
    { title: "Chưa có MISA", key: "missing", width: 100, align: "right", render: (_, card) => count(card, "NOT_IN_MISA") ? <Tag color="red">{count(card, "NOT_IN_MISA")}</Tag> : num(0) },
    { title: "Chưa xuất HĐ", key: "noInvoice", width: 112, align: "right", render: (_, card) => count(card, "NO_INVOICE") ? <Tag color="volcano">{count(card, "NO_INVOICE")}</Tag> : num(0) },
    {
      title: "", key: "actions", width: 44, fixed: "right",
      render: (_, card) => <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items: [
        { key: "view", icon: <EyeOutlined />, label: "Xem thẻ kho", onClick: () => setCardKey(card.key) },
        { key: "excel", icon: <DownloadOutlined />, label: "Xuất Excel", disabled: exporting === card.key, onClick: () => void exportCard(card) },
      ] }}><Button size="small" type="text" icon={<MoreOutlined />} aria-label={`Thao tác thẻ kho ${card.supplier.code}`} /></Dropdown>,
    },
  ];
  const ledgerText = data?.ledger
    ? <span className="ncc-muted">Sổ MISA: <b>{data.ledger.fileName}</b> · {data.ledger.rowCount.toLocaleString("vi-VN")} dòng · chỉ đọc để đối soát, không lưu lên hệ thống</span>
    : data ? <span className="ncc-muted">Chọn file sổ MISA tháng {month.format("MM/YYYY")} để đối soát (file không lưu lên hệ thống). Chưa có sổ: thẻ kho chỉ có số liệu hệ thống.</span> : null;

  return <div className="page-shell">
    <div className="table-filter-toolbar">
      <div className="table-filter-toolbar-left" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <DatePicker size="small" picker="month" format="MM/YYYY" allowClear={false} value={month} onChange={(value) => value && setMonth(value)} aria-label="Tháng đối soát" />
        {ledgerText}
      </div>
      <div className="table-filter-toolbar-right">
        <RefreshButton loading={query.isFetching} onClick={() => query.refetch()} />
        {data?.ledger ? <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items: [
          { key: "mapping", icon: <LinkOutlined />, label: "Ghép mã hàng MISA", onClick: () => openMapping() },
          { key: "clear", icon: <CloseOutlined />, label: "Bỏ sổ MISA đang chọn", onClick: () => { setFile(null); setTab(undefined); } },
        ] }}><Button size="small" type="text" icon={<MoreOutlined />} aria-label="Thao tác sổ MISA" /></Dropdown> : null}
        <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={(picked) => { void choose(picked); return false; }}>
          <Button size="small" type="primary" loading={checking} icon={<UploadOutlined />}>{data?.ledger ? "Chọn sổ MISA khác" : "Chọn sổ MISA"}</Button>
        </Upload>
      </div>
    </div>
    {unmapped.length ? <Alert type="warning" showIcon style={{ marginBottom: 8 }} message={<>Mã hàng MISA chưa ghép: {unmapped.map((item) => item.code).join(", ")}. <a onClick={() => openMapping()}>Ghép mã hàng</a></>} /> : null}
    {data?.ledger ? (issues.length
      ? <Alert type="error" showIcon style={{ marginBottom: 8 }} message={<>
        Có <b>{issues.length}</b> chỗ lệch với sổ MISA tháng {month.format("MM/YYYY")}: {discrepancySummary(data.discrepancyCounts)}.{" "}
        {activeTab !== "issues" ? <a onClick={() => setTab("issues")}>Xem lệch ở đâu</a> : null}
      </>} />
      : <Alert type="success" showIcon style={{ marginBottom: 8 }} message={`Đã đối soát tháng ${month.format("MM/YYYY")} với sổ MISA: không có chỗ lệch.`} />) : null}
    {query.isError ? <Alert type="error" showIcon message={extractApiError(query.error).message} action={<Button size="small" onClick={() => query.refetch()}>Thử lại</Button>} /> : null}

    {!data && query.isPending ? <Skeleton active paragraph={{ rows: 5 }} /> : data ? <Tabs size="small" activeKey={activeTab} onChange={setTab} items={[
      ...(data.ledger ? [{
        key: "issues",
        label: <span style={issues.length ? { color: "#cf1322", fontWeight: 600 } : undefined}>Cảnh báo lệch ({issues.length})</span>,
        children: <DiscrepancyTable tableKey="operations:misa-reconciliation:issues" data={issues} loading={query.isFetching} onOpenCard={setCardKey}
          emptyText="Không có chỗ lệch: hệ thống và sổ MISA khớp nhau" />,
      }] : []),
      {
        key: "cards", label: `Thẻ kho NCC × kho (${data.cards.length})`,
        children: <CommonTable<CardSummary> tableKey="operations:misa-reconciliation:cards" rowKey="key" size="small" columns={cardColumns} dataSource={data.cards}
          loading={query.isFetching} pagination={false} onRow={(card) => ({ onDoubleClick: () => setCardKey(card.key) })}
          rowClassName={(card) => (card.discrepancyCount ? "sales-row-attention" : "")}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Tháng này không có nhập / xuất ở kho NCC nào" /> }} />,
      },
    ]} /> : null}

    <MisaCardDrawer month={monthKey} cardKey={cardKey} ledger={ledger} onClose={() => setCardKey(undefined)} />
    <Modal open={mappingOpen} title="Ghép mã hàng MISA" width={520} onCancel={() => setMappingOpen(false)} onOk={saveMapping}
      okText="Lưu" cancelText="Đóng" okButtonProps={{ size: "small" }} cancelButtonProps={{ size: "small" }}>
      {(data?.mapping ?? []).map((item) => <div key={item.code} style={{ display: "grid", gridTemplateColumns: "1fr 200px", gap: 8, alignItems: "center", marginBottom: 6, fontSize: 12 }}>
        <span><b>{item.code}</b> <span className="ncc-muted">{item.name}</span></span>
        <Select size="small" showSearch allowClear placeholder="Chọn hàng" optionFilterProp="search" options={productOptions}
          value={mappingDraft[item.code] ?? undefined} onChange={(value) => setMappingDraft((current) => ({ ...current, [item.code]: value ?? null }))} />
      </div>)}
    </Modal>
  </div>;
}
