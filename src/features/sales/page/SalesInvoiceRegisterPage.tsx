import React, { useMemo, useState } from "react";
import { Alert, Button, Checkbox, DatePicker, Input, Select, Space, Table, Tag, Tooltip, Typography } from "antd";
import { CalendarOutlined, DownloadOutlined, FilterOutlined, SearchOutlined } from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import { Link } from "react-router-dom";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { FilterButton, FilterTags, RefreshButton } from "../../../shared/ui/TableFilter";
import type { ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import { exportExcelWorkbook } from "../../../shared/utils/exportExcelExcelJS";
import { useProductSelect } from "../../products/hooks";
import { useSalesInvoiceRegister } from "../hooks";
import type { SalesInvoiceRegisterRow, SalesInvoiceRegisterStatus } from "../types";
import { SalesInvoiceDrawer } from "../ui/SalesInvoiceDrawer";
import "../../../shared/ui/page-shell.css";

const STATUS_OPTIONS: Array<{ value: SalesInvoiceRegisterStatus; label: string }> = [
  { value: "ISSUED", label: "Đã phát hành (kể cả bị thay thế)" },
  { value: "CANCELLED", label: "Đã hủy" },
  { value: "ALL", label: "Đã phát hành và đã hủy" },
];
const TAX_OPTIONS = ["0%", "5%", "8%", "10%", "KCT", "KKKNT"];

const money = (value: number, digits = 0) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: digits }).format(value);
const num = (value: number, digits = 0) => <span className="data-grid-num" style={{ color: value < 0 ? "#dc2626" : undefined }}>{money(value, digits)}</span>;

function docLabel(row: SalesInvoiceRegisterRow) {
  if (row.status === "CANCELLED") return { color: "red", text: "Đã hủy" };
  if (row.rowKind === "REPLACED_REVERSAL") return { color: "magenta", text: "Ghi giảm (bị thay thế)" };
  if (row.status === "REPLACED" && row.documentType !== "REPLACEMENT") return { color: "default", text: "Bị thay thế" };
  if (row.documentType === "ADJUSTMENT") return row.adjustmentDirection === "DECREASE" ? { color: "orange", text: "Điều chỉnh giảm" } : { color: "blue", text: "Điều chỉnh tăng" };
  if (row.documentType === "REPLACEMENT") return { color: "purple", text: "Thay thế" };
  return { color: "green", text: "Đã phát hành" };
}

/**
 * "Cộng gộp theo từng hóa đơn" như MISA: các dòng cùng hóa đơn (cùng loại dòng, cùng thuế suất —
 * kê khai tách theo thuế suất) thành một dòng; mặt hàng nối tên, số lượng cộng các dòng có tính lượng.
 */
function mergeByInvoice(rows: SalesInvoiceRegisterRow[]): SalesInvoiceRegisterRow[] {
  const merged = new Map<string, SalesInvoiceRegisterRow>();
  for (const row of rows) {
    const key = `${row.invoiceId}|${row.rowKind}|${row.taxLabel}`;
    const current = merged.get(key);
    if (!current) {
      merged.set(key, { ...row, id: key, qty: row.countsQty ? row.qty : 0, unitPrice: 0 });
      continue;
    }
    if (!current.description.split("; ").includes(row.description)) current.description = `${current.description}; ${row.description}`;
    if (current.uom !== row.uom) current.uom = "";
    current.qty += row.countsQty ? row.qty : 0;
    current.netAmount += row.netAmount;
    current.taxAmount += row.taxAmount;
    current.lineTotal += row.lineTotal;
  }
  return [...merged.values()];
}

type RegisterColumn = {
  key: string;
  title: string;
  width: number;
  excelWidth: number;
  align?: "right" | "center";
  /** Giá trị ghi ra Excel; số giữ dạng số để kế toán cộng lại được. */
  value: (row: SalesInvoiceRegisterRow) => string | number;
  render?: (row: SalesInvoiceRegisterRow) => React.ReactNode;
  /** Cột cộng ở dòng tổng. */
  total?: "qty" | "netAmount" | "taxAmount" | "lineTotal";
  numFmt?: string;
  qtyPrice?: boolean;
};

/**
 * Bảng kê hóa đơn bán ra theo mẫu MISA (Báo cáo → Thuế → Bảng kê hóa đơn, chứng từ HHDV bán ra):
 * xem chi tiết từng dòng hàng hoặc cộng gộp theo hóa đơn, tổng theo thuế suất (chỉ hóa đơn còn
 * hiệu lực), xuất Excel để kế toán đối chiếu khi kê khai.
 */
export default function SalesInvoiceRegisterPage() {
  const isMobile = useIsMobile();
  const [dates, setDates] = useState<[Dayjs, Dayjs]>(() => [dayjs().startOf("month"), dayjs().endOf("month")]);
  const [keyword, setKeyword] = useState<string>();
  const [draftKeyword, setDraftKeyword] = useState("");
  const [customerPartyId, setCustomerPartyId] = useState<string>();
  const [productId, setProductId] = useState<string>();
  const [productLabel, setProductLabel] = useState<string>();
  const [productKeyword, setProductKeyword] = useState("");
  const [status, setStatus] = useState<SalesInvoiceRegisterStatus>("ISSUED");
  const [taxRateName, setTaxRateName] = useState<string>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [mergeInvoices, setMergeInvoices] = useState(false);
  const [showQtyPrice, setShowQtyPrice] = useState(true);
  const [invoiceId, setInvoiceId] = useState<string>();
  const productsQuery = useProductSelect(productKeyword);

  const query = useSalesInvoiceRegister({
    dateFrom: dates[0].format("YYYY-MM-DD"),
    dateTo: dates[1].format("YYYY-MM-DD"),
    customerPartyId,
    productId,
    status,
    taxRateName,
    keyword,
  });
  const result = query.data;
  const rows = useMemo(() => (mergeInvoices ? mergeByInvoice(result?.rows ?? []) : result?.rows ?? []), [mergeInvoices, result]);
  // Gộp theo hóa đơn thì đơn giá không còn nghĩa; số lượng vẫn cộng được nhưng MISA ẩn cả nhóm này.
  const withQtyPrice = showQtyPrice && !mergeInvoices;
  const filterCount = Number(Boolean(customerPartyId)) + Number(Boolean(productId)) + Number(status !== "ISSUED") + Number(Boolean(taxRateName));
  const filtered = filterCount > 0 || Boolean(keyword);

  const clearFilters = () => {
    setCustomerPartyId(undefined);
    setProductId(undefined);
    setProductLabel(undefined);
    setStatus("ISSUED");
    setTaxRateName(undefined);
  };
  const filterTags: ActiveFilterTag[] = [
    keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => { setKeyword(undefined); setDraftKeyword(""); } } : null,
    customerPartyId ? { key: "customer", label: "Đã lọc khách hàng", onClear: () => setCustomerPartyId(undefined) } : null,
    productId ? { key: "product", label: `Mặt hàng: ${productLabel ?? "đã chọn"}`, onClear: () => { setProductId(undefined); setProductLabel(undefined); } } : null,
    status !== "ISSUED" ? { key: "status", label: STATUS_OPTIONS.find((item) => item.value === status)?.label ?? status, onClear: () => setStatus("ISSUED") } : null,
    taxRateName ? { key: "tax", label: `Thuế suất: ${taxRateName}`, onClear: () => setTaxRateName(undefined) } : null,
  ].filter(Boolean) as ActiveFilterTag[];

  const rangePicker = (
    <DatePicker.RangePicker
      size="small"
      format="DD/MM/YYYY"
      allowClear={false}
      value={dates}
      onChange={(value) => {
        if (value?.[0] && value?.[1]) setDates([value[0], value[1]]);
      }}
      presets={[
        { label: "Tháng này", value: [dayjs().startOf("month"), dayjs().endOf("month")] },
        { label: "Tháng trước", value: [dayjs().subtract(1, "month").startOf("month"), dayjs().subtract(1, "month").endOf("month")] },
        { label: "Quý này", value: [dayjs().startOf("quarter" as dayjs.OpUnitType), dayjs().endOf("quarter" as dayjs.OpUnitType)] },
      ]}
    />
  );
  const searchBox = (
    <Input.Search
      size="small"
      allowClear
      placeholder="Số HĐ, mã đơn, tên hoặc MST người mua"
      value={draftKeyword}
      onChange={(event) => setDraftKeyword(event.target.value)}
      onSearch={(value) => {
        setKeyword(value.trim() || undefined);
        setActiveTool(null);
      }}
      style={{ width: isMobile ? "100%" : 240 }}
    />
  );
  const filterPanel = (
    <div className="page-shell-filter-panel" style={{ display: "grid", gap: 8, width: isMobile ? "min(300px, calc(100vw - 48px))" : 300 }}>
      <label style={{ display: "grid", gap: 2, fontSize: 12, color: "#64748b" }}>
        Khách hàng
        <PartySelect partyRole="CUSTOMER" size="small" allowClear placeholder="Mọi khách hàng" value={customerPartyId} onChange={(value) => setCustomerPartyId(value ?? undefined)} />
      </label>
      <label style={{ display: "grid", gap: 2, fontSize: 12, color: "#64748b" }}>
        Mặt hàng
        <Select
          size="small"
          allowClear
          showSearch
          filterOption={false}
          placeholder="Mọi mặt hàng"
          value={productId}
          loading={productsQuery.isFetching}
          onSearch={setProductKeyword}
          onChange={(value: string | undefined) => {
            setProductId(value);
            setProductLabel(productsQuery.data?.find((product) => product.id === value)?.code);
            setProductKeyword("");
          }}
          options={(productsQuery.data ?? []).map((product) => ({ value: product.id, label: `${product.code} - ${product.name}` }))}
        />
      </label>
      <label style={{ display: "grid", gap: 2, fontSize: 12, color: "#64748b" }}>
        Trạng thái
        <Select size="small" value={status} onChange={setStatus} options={STATUS_OPTIONS} />
      </label>
      <label style={{ display: "grid", gap: 2, fontSize: 12, color: "#64748b" }}>
        Thuế suất
        <Select size="small" allowClear placeholder="Mọi thuế suất" value={taxRateName} onChange={setTaxRateName} options={TAX_OPTIONS.map((value) => ({ value, label: value }))} />
      </label>
      <Space style={{ justifyContent: "flex-end" }}>
        <Button size="small" disabled={!filterCount} onClick={clearFilters}>Xóa bộ lọc</Button>
        <Button size="small" type="primary" onClick={() => { setFilterOpen(false); setActiveTool(null); }}>Đóng</Button>
      </Space>
    </div>
  );

  const optionsBox = (
    <Space size={10} wrap>
      <Checkbox checked={mergeInvoices} onChange={(event) => setMergeInvoices(event.target.checked)}>Cộng gộp theo từng hóa đơn</Checkbox>
      <Checkbox checked={withQtyPrice} disabled={mergeInvoices} onChange={(event) => setShowQtyPrice(event.target.checked)}>Lấy ĐVT, số lượng, đơn giá</Checkbox>
    </Space>
  );

  // Thứ tự và tên cột theo bảng kê bán ra của MISA; thêm Tổng thanh toán, Trạng thái, Ghi chú để đối chiếu.
  const allColumns: RegisterColumn[] = [
    { key: "templateNo", title: "Ký hiệu mẫu HĐ", width: 100, excelWidth: 10, align: "center", value: (row) => row.templateNo ?? "" },
    { key: "serial", title: "Ký hiệu HĐ", width: 90, excelWidth: 12, value: (row) => row.serial ?? "" },
    {
      key: "invoiceNo", title: "Số hóa đơn", width: 95, excelWidth: 11, value: (row) => row.invoiceNo,
      render: (row) => <Button type="link" size="small" style={{ padding: 0, height: "auto" }} onClick={() => setInvoiceId(row.invoiceId)}>{row.invoiceNo}</Button>,
    },
    { key: "invoiceDate", title: "Ngày hóa đơn", width: 105, excelWidth: 12, value: (row) => dayjs(row.invoiceDate).format("DD/MM/YYYY"), render: (row) => <span className="data-grid-num">{dayjs(row.invoiceDate).format("DD/MM/YYYY")}</span> },
    {
      key: "orderNo", title: "Số chứng từ", width: 170, excelWidth: 24, value: (row) => row.orderNo,
      render: (row) => <Link className="data-grid-clip" to={`/sales/orders/${row.salesOrderId}`}>{row.orderNo}</Link>,
    },
    { key: "buyerName", title: "Tên người mua", width: 230, excelWidth: 38, value: (row) => row.buyerName, render: (row) => <Tooltip title={`${row.customer.code} · ${row.buyerName}`}><span className="data-grid-clip">{row.buyerName}</span></Tooltip> },
    { key: "buyerTaxCode", title: "Mã số thuế người mua", width: 130, excelWidth: 16, value: (row) => row.buyerTaxCode ?? "" },
    { key: "description", title: "Mặt hàng", width: 200, excelWidth: 32, value: (row) => row.description, render: (row) => <Tooltip title={row.description}><span className="data-grid-clip">{row.description}</span></Tooltip> },
    { key: "uom", title: "Đơn vị tính", width: 70, excelWidth: 8, align: "center", qtyPrice: true, value: (row) => row.uom },
    { key: "qty", title: "Số lượng", width: 105, excelWidth: 13, align: "right", qtyPrice: true, total: "qty", numFmt: "#,##0.000;[Red]-#,##0.000", value: (row) => row.qty, render: (row) => num(row.qty, 3) },
    { key: "unitPrice", title: "Đơn giá", width: 95, excelWidth: 13, align: "right", qtyPrice: true, numFmt: "#,##0.00;[Red]-#,##0.00", value: (row) => row.unitPrice, render: (row) => num(row.unitPrice, 2) },
    { key: "netAmount", title: "Doanh số bán chưa có thuế GTGT", width: 140, excelWidth: 18, align: "right", total: "netAmount", numFmt: "#,##0;[Red]-#,##0", value: (row) => row.netAmount, render: (row) => num(row.netAmount) },
    { key: "taxLabel", title: "Thuế suất", width: 75, excelWidth: 9, align: "center", value: (row) => row.taxLabel },
    { key: "taxAmount", title: "Thuế GTGT", width: 120, excelWidth: 15, align: "right", total: "taxAmount", numFmt: "#,##0;[Red]-#,##0", value: (row) => row.taxAmount, render: (row) => num(row.taxAmount) },
    { key: "lineTotal", title: "Tổng thanh toán", width: 135, excelWidth: 18, align: "right", total: "lineTotal", numFmt: "#,##0;[Red]-#,##0", value: (row) => row.lineTotal, render: (row) => <span className="data-grid-strong">{num(row.lineTotal)}</span> },
    {
      key: "status", title: "Trạng thái", width: 120, excelWidth: 18, value: (row) => docLabel(row).text,
      render: (row) => { const label = docLabel(row); return <Tag color={label.color} style={{ marginInlineEnd: 0 }}>{label.text}</Tag>; },
    },
    { key: "related", title: "Ghi chú", width: 220, excelWidth: 40, value: (row) => row.related ?? "", render: (row) => (row.related ? <Tooltip title={row.related}><span className="data-grid-sub data-grid-clip">{row.related}</span></Tooltip> : "") },
  ];
  const visibleColumns = allColumns.filter((column) => withQtyPrice || !column.qtyPrice);
  const firstTotal = visibleColumns.findIndex((column) => column.total);

  const exportExcel = async () => {
    if (!result) return;
    setExporting(true);
    try {
      await exportExcelWorkbook(`bang-ke-hoa-don-ban-ra_${dates[0].format("YYYYMMDD")}-${dates[1].format("YYYYMMDD")}`, (workbook) => {
        const columnCount = visibleColumns.length + 1;
        const headerAt = 7;
        const sheet = workbook.addWorksheet("Bảng kê hóa đơn", { views: [{ state: "frozen", ySplit: headerAt }] });
        const line = (row: number, text: string, options: { bold?: boolean; size?: number; center?: boolean; italic?: boolean } = {}) => {
          sheet.mergeCells(row, 1, row, columnCount);
          const cell = sheet.getCell(row, 1);
          cell.value = text;
          cell.font = { bold: options.bold, italic: options.italic, size: options.size };
          if (options.center) cell.alignment = { horizontal: "center" };
        };
        line(1, `Người nộp thuế: ${result.company.name}`, { bold: true });
        line(2, `Mã số thuế: ${result.company.taxCode}`);
        line(3, `Địa chỉ: ${result.company.address}`);
        line(4, "BẢNG KÊ HÓA ĐƠN, CHỨNG TỪ HÀNG HÓA, DỊCH VỤ BÁN RA", { bold: true, size: 14, center: true });
        line(5, `Từ ngày ${dates[0].format("DD/MM/YYYY")} đến ngày ${dates[1].format("DD/MM/YYYY")}${mergeInvoices ? " · Cộng gộp theo từng hóa đơn" : ""}`, { italic: true, center: true });
        const headerRow = sheet.getRow(headerAt);
        [["STT", 6] as const, ...visibleColumns.map((column) => [column.title, column.excelWidth] as const)].forEach(([title, width], index) => {
          headerRow.getCell(index + 1).value = title;
          sheet.getColumn(index + 1).width = width;
        });
        headerRow.font = { bold: true };
        headerRow.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        headerRow.height = 32;
        const border = { style: "thin" as const, color: { argb: "FF9CA3AF" } };
        headerRow.eachCell((cell) => {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
          cell.border = { top: border, bottom: border, left: border, right: border };
        });
        rows.forEach((row, index) => {
          const added = sheet.addRow([index + 1, ...visibleColumns.map((column) => column.value(row))]);
          added.eachCell({ includeEmpty: true }, (cell) => (cell.border = { top: border, bottom: border, left: border, right: border }));
        });
        const totalCells = (label: string, values: Partial<Record<NonNullable<RegisterColumn["total"]>, number>>, taxLabel?: string) => [
          "", ...visibleColumns.map((column, index) => (index === 0 ? label : column.total ? values[column.total] ?? "" : column.key === "taxLabel" && taxLabel ? taxLabel : "")),
        ];
        const totalRow = sheet.addRow(totalCells("Tổng cộng (không gồm hóa đơn hủy)", result.totals));
        totalRow.font = { bold: true };
        for (const tax of result.byTaxRate) sheet.addRow(totalCells(`Thuế suất ${tax.taxLabel}`, tax, tax.taxLabel)).font = { italic: true };
        visibleColumns.forEach((column, index) => {
          if (column.numFmt) sheet.getColumn(index + 2).numFmt = column.numFmt;
        });
        sheet.autoFilter = { from: { row: headerAt, column: 1 }, to: { row: headerAt, column: columnCount } };
        // Chỗ ký như mẫu MISA.
        const signAt = (sheet.lastRow?.number ?? headerAt) + 2;
        const third = Math.max(1, Math.floor(columnCount / 3));
        sheet.mergeCells(signAt, columnCount - third + 1, signAt, columnCount);
        sheet.getCell(signAt, columnCount - third + 1).value = `Ngày ${dayjs().format("DD")} tháng ${dayjs().format("MM")} năm ${dayjs().format("YYYY")}`;
        sheet.getCell(signAt, columnCount - third + 1).alignment = { horizontal: "center" };
        [["Người lập biểu", 1], ["Kế toán trưởng", third + 1], ["Giám đốc", columnCount - third + 1]].forEach(([title, start]) => {
          const from = Number(start);
          const to = Math.min(columnCount, from + third - 1);
          sheet.mergeCells(signAt + 1, from, signAt + 1, to);
          sheet.mergeCells(signAt + 2, from, signAt + 2, to);
          const titleCell = sheet.getCell(signAt + 1, from);
          titleCell.value = String(title);
          titleCell.font = { bold: true };
          titleCell.alignment = { horizontal: "center" };
          const hint = sheet.getCell(signAt + 2, from);
          hint.value = "(Ký, họ tên)";
          hint.font = { italic: true };
          hint.alignment = { horizontal: "center" };
        });
      });
    } finally {
      setExporting(false);
    }
  };

  const summaryLine = result ? (
    <div style={{ fontSize: 12, color: "#475569", margin: "4px 0 8px", display: "flex", gap: 12, flexWrap: "wrap" }}>
      <span><b>{result.totals.invoiceCount}</b> hóa đơn hiệu lực{result.totals.cancelledCount ? <> · <b>{result.totals.cancelledCount}</b> hóa đơn hủy (không cộng tổng)</> : null}</span>
      <span>Chưa thuế <b>{money(result.totals.netAmount)}</b></span>
      <span>Thuế <b>{money(result.totals.taxAmount)}</b></span>
      <span>Tổng thanh toán <b>{money(result.totals.lineTotal)}</b></span>
    </div>
  ) : null;

  return (
    <div className="page-shell">
      <PageHeader
        title="Bán hàng / Bảng kê hóa đơn bán ra"
        subtitle={`Từ ${dates[0].format("DD/MM/YYYY")} đến ${dates[1].format("DD/MM/YYYY")}`}
        actions={
          isMobile ? undefined : (
            <Space size={6}>
              {rangePicker}
              {searchBox}
              <FilterButton count={filterCount} open={filterOpen} onOpenChange={setFilterOpen} content={filterPanel} />
              <Button size="small" icon={<DownloadOutlined />} loading={exporting} disabled={!rows.length} onClick={exportExcel}>Xuất Excel</Button>
              <RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} />
            </Space>
          )
        }
      />
      {isMobile ? <MobileActiveFilters items={filterTags} /> : <FilterTags items={filterTags} />}
      {query.isError ? (
        <Alert type="error" showIcon style={{ marginBottom: 8 }} message="Không tải được bảng kê hóa đơn" action={<Button size="small" onClick={() => void query.refetch()}>Thử lại</Button>} />
      ) : null}
      {result?.truncated ? (
        <Alert type="warning" showIcon style={{ marginBottom: 8 }} message="Khoảng ngày quá rộng, chỉ hiển thị 10.000 dòng đầu. Hãy thu hẹp khoảng ngày." />
      ) : null}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        {summaryLine}
        {optionsBox}
      </div>

      {isMobile ? (
        <>
          <MobileList>
            {rows.map((row) => {
              const label = docLabel(row);
              return (
                <MobileListItem
                  key={row.id}
                  title={`${row.serial ?? ""} ${row.invoiceNo}`.trim()}
                  status={<Tag color={label.color}>{label.text}</Tag>}
                  description={
                    <>
                      <span>{dayjs(row.invoiceDate).format("DD/MM/YYYY")}</span>
                      <span>{row.orderNo}</span>
                      <span>{row.customer.code}</span>
                      <span>{row.productCode}</span>
                      {row.related ? <span>{row.related}</span> : null}
                    </>
                  }
                >
                  <MobileListValues
                    items={[
                      { label: "Số lượng", value: `${money(row.qty, 3)} ${row.uom}` },
                      { label: "Chưa thuế", value: `${money(row.netAmount)} đ` },
                      { label: `Thuế ${row.taxLabel}`, value: `${money(row.taxAmount)} đ` },
                      { label: "Tổng TT", value: `${money(row.lineTotal)} đ` },
                    ]}
                  />
                </MobileListItem>
              );
            })}
          </MobileList>
          {result && !rows.length ? <Typography.Text type="secondary">Không có hóa đơn trong khoảng ngày này.</Typography.Text> : null}
          <MobileListToolbar
            openTool={activeTool}
            onToolChange={setActiveTool}
            tools={[
              { key: "dates", label: "Chọn khoảng ngày", title: "Khoảng ngày hóa đơn", icon: <CalendarOutlined />, content: rangePicker },
              { key: "search", label: "Mở tìm kiếm", icon: <SearchOutlined />, content: searchBox, active: Boolean(keyword) },
              { key: "filter", label: "Mở bộ lọc", icon: <FilterOutlined />, content: filterPanel, active: filterCount > 0 },
            ]}
            actions={
              <>
                <Button size="small" type="text" aria-label="Xuất Excel bảng kê hóa đơn" icon={<DownloadOutlined />} loading={exporting} disabled={!rows.length} onClick={exportExcel} />
                <RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} />
              </>
            }
            summary={mobileListSummary(query, rows.length, filtered)}
          />
        </>
      ) : (
        <CommonTable<SalesInvoiceRegisterRow>
          tableKey="sales-invoice-register-v2"
          rowKey="id"
          loading={query.isPending}
          columns={visibleColumns.map((column, index) => ({
            key: column.key,
            title: column.title,
            width: column.width,
            align: column.align,
            fixed: index < 3 ? ("left" as const) : undefined,
            render: (_: unknown, row: SalesInvoiceRegisterRow) => (column.render ? column.render(row) : column.value(row) || "—"),
          }))}
          dataSource={rows}
          pagination={rows.length > 100 ? { pageSize: 100, size: "small", showSizeChanger: false } : false}
          locale={{ emptyText: "Không có hóa đơn trong khoảng ngày này" }}
          summary={() => {
            if (!result || !rows.length) return null;
            const cells = (values: Partial<Record<NonNullable<RegisterColumn["total"]>, number>>, strong: boolean, taxLabel?: string) =>
              visibleColumns.slice(firstTotal).map((column, offset) => {
                const index = firstTotal + offset;
                const value = column.total ? values[column.total] : undefined;
                return (
                  <Table.Summary.Cell key={column.key} index={index} align={column.align}>
                    {value !== undefined ? (strong ? <b>{num(value, column.total === "qty" ? 3 : 0)}</b> : num(value)) : column.key === "taxLabel" ? taxLabel : null}
                  </Table.Summary.Cell>
                );
              });
            return (
              <>
                <Table.Summary.Row>
                  <Table.Summary.Cell index={0} colSpan={firstTotal}><b>Tổng cộng</b> <span className="data-grid-sub-inline">(không gồm hóa đơn hủy)</span></Table.Summary.Cell>
                  {cells(result.totals, true)}
                </Table.Summary.Row>
                {result.byTaxRate.map((tax) => (
                  <Table.Summary.Row key={tax.taxLabel}>
                    <Table.Summary.Cell index={0} colSpan={firstTotal}><span className="data-grid-sub-inline">Thuế suất {tax.taxLabel}</span></Table.Summary.Cell>
                    {cells(tax, false, tax.taxLabel)}
                  </Table.Summary.Row>
                ))}
              </>
            );
          }}
        />
      )}
      <SalesInvoiceDrawer id={invoiceId} open={Boolean(invoiceId)} onClose={() => setInvoiceId(undefined)} />
    </div>
  );
}
