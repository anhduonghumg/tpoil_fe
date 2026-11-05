import React, { useState } from "react";
import { Alert, Button, DatePicker, Input, Select, Space, Table, Tag, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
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
 * Bảng kê hóa đơn bán ra: mỗi dòng hàng của hóa đơn một dòng, tổng cộng và tổng theo thuế suất
 * (chỉ hóa đơn còn hiệu lực), xuất Excel để kế toán đối chiếu khi kê khai.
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
  const rows = result?.rows ?? [];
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

  const exportExcel = async () => {
    if (!result) return;
    setExporting(true);
    try {
      await exportExcelWorkbook(`bang-ke-hoa-don-ban-ra_${dates[0].format("YYYYMMDD")}-${dates[1].format("YYYYMMDD")}`, (workbook) => {
        const sheet = workbook.addWorksheet("Bảng kê hóa đơn", { views: [{ state: "frozen", ySplit: 3 }] });
        sheet.mergeCells("A1:S1");
        sheet.getCell("A1").value = `BẢNG KÊ HÓA ĐƠN BÁN RA (Từ ngày ${dates[0].format("DD/MM/YYYY")} đến ngày ${dates[1].format("DD/MM/YYYY")})`;
        sheet.getCell("A1").font = { bold: true, size: 13 };
        sheet.getCell("A1").alignment = { horizontal: "center" };
        const headers = [
          ["STT", 6], ["Mẫu số", 9], ["Ký hiệu", 11], ["Số HĐ", 11], ["Ngày HĐ", 12], ["Mã đơn", 26], ["Mã KH", 16], ["Tên người mua", 36], ["MST", 16],
          ["Mặt hàng", 30], ["ĐVT", 7], ["Số lượng", 13], ["Đơn giá", 13], ["Doanh thu chưa thuế", 18], ["Thuế suất", 10], ["Tiền thuế", 15], ["Tổng thanh toán", 18], ["Trạng thái", 18], ["Liên quan", 40],
        ] as const;
        const headerRow = sheet.getRow(3);
        headers.forEach(([title, width], index) => {
          headerRow.getCell(index + 1).value = title;
          sheet.getColumn(index + 1).width = width;
        });
        headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
        headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF21418F" } };
        headerRow.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        headerRow.height = 30;
        rows.forEach((row, index) => {
          sheet.addRow([
            index + 1, row.templateNo ?? "", row.serial ?? "", row.invoiceNo, dayjs(row.invoiceDate).format("DD/MM/YYYY"), row.orderNo, row.customer.code, row.buyerName, row.buyerTaxCode ?? "",
            row.description, row.uom, row.qty, row.unitPrice, row.netAmount, row.taxLabel, row.taxAmount, row.lineTotal, docLabel(row).text, row.related ?? "",
          ]);
        });
        const totalRow = sheet.addRow(["", "", "", "", "", "", "", "TỔNG CỘNG (không gồm hóa đơn hủy)", "", "", "", result.totals.qty, "", result.totals.netAmount, "", result.totals.taxAmount, result.totals.lineTotal, "", ""]);
        totalRow.font = { bold: true };
        for (const tax of result.byTaxRate) {
          const row = sheet.addRow(["", "", "", "", "", "", "", `Thuế suất ${tax.taxLabel}`, "", "", "", "", "", tax.netAmount, tax.taxLabel, tax.taxAmount, tax.lineTotal, "", ""]);
          row.font = { italic: true };
        }
        [12, 13, 14, 16, 17].forEach((column) => (sheet.getColumn(column).numFmt = "#,##0;[Red]-#,##0"));
        sheet.autoFilter = { from: "A3", to: "S3" };
      });
    } finally {
      setExporting(false);
    }
  };

  const columns: ColumnsType<SalesInvoiceRegisterRow> = [
    {
      title: "Số HĐ",
      key: "invoice",
      width: 140,
      fixed: "left",
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-strong data-grid-clip">{row.invoiceNo}</span>
          <span className="data-grid-sub data-grid-clip">{[row.templateNo, row.serial].filter(Boolean).join(" · ") || "—"}</span>
        </div>
      ),
    },
    { title: "Ngày HĐ", dataIndex: "invoiceDate", width: 95, render: (value) => <span className="data-grid-num">{dayjs(value).format("DD/MM/YYYY")}</span> },
    {
      title: "Mã đơn",
      dataIndex: "orderNo",
      width: 190,
      render: (value, row) => <Link className="data-grid-clip" to={`/sales/orders/${row.salesOrderId}`}>{value}</Link>,
    },
    {
      title: "Người mua",
      key: "buyer",
      width: 220,
      render: (_, row) => (
        <Tooltip title={row.buyerName}>
          <div className="data-grid-stack">
            <span className="data-grid-strong data-grid-clip">{row.customer.code}</span>
            <span className="data-grid-sub data-grid-clip">MST {row.buyerTaxCode || "—"}</span>
          </div>
        </Tooltip>
      ),
    },
    {
      title: "Mặt hàng",
      key: "product",
      width: 130,
      render: (_, row) => (
        <Tooltip title={row.description}>
          <span className="data-grid-clip">{row.productCode}</span>
        </Tooltip>
      ),
    },
    { title: "Số lượng", dataIndex: "qty", width: 110, align: "right", render: (value) => num(value, 3) },
    { title: "Đơn giá", dataIndex: "unitPrice", width: 100, align: "right", render: (value) => num(value, 2) },
    { title: "Chưa thuế (đ)", dataIndex: "netAmount", width: 140, align: "right", render: (value) => num(value) },
    { title: "Thuế suất", dataIndex: "taxLabel", width: 80, align: "center" },
    { title: "Tiền thuế (đ)", dataIndex: "taxAmount", width: 120, align: "right", render: (value) => num(value) },
    { title: "Tổng TT (đ)", dataIndex: "lineTotal", width: 140, align: "right", render: (value) => <span className="data-grid-strong">{num(value)}</span> },
    {
      title: "Trạng thái",
      key: "status",
      width: 120,
      render: (_, row) => {
        const label = docLabel(row);
        return <Tag color={label.color} style={{ marginInlineEnd: 0 }}>{label.text}</Tag>;
      },
    },
    {
      title: "Liên quan",
      key: "related",
      width: 240,
      render: (_, row) =>
        row.related ? (
          <Tooltip title={row.related}>
            <span className="data-grid-sub data-grid-clip">{row.related}</span>
          </Tooltip>
        ) : (
          "—"
        ),
    },
  ];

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
      {summaryLine}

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
          tableKey="sales-invoice-register"
          rowKey="id"
          loading={query.isPending}
          columns={columns}
          dataSource={rows}
          pagination={rows.length > 100 ? { pageSize: 100, size: "small", showSizeChanger: false } : false}
          locale={{ emptyText: "Không có hóa đơn trong khoảng ngày này" }}
          summary={() =>
            result && rows.length ? (
              <>
                <Table.Summary.Row>
                  <Table.Summary.Cell index={0} colSpan={5}><b>Tổng cộng</b> <span className="data-grid-sub-inline">(không gồm hóa đơn hủy)</span></Table.Summary.Cell>
                  <Table.Summary.Cell index={5} align="right"><b>{num(result.totals.qty, 3)}</b></Table.Summary.Cell>
                  <Table.Summary.Cell index={6} />
                  <Table.Summary.Cell index={7} align="right"><b>{num(result.totals.netAmount)}</b></Table.Summary.Cell>
                  <Table.Summary.Cell index={8} />
                  <Table.Summary.Cell index={9} align="right"><b>{num(result.totals.taxAmount)}</b></Table.Summary.Cell>
                  <Table.Summary.Cell index={10} align="right"><b>{num(result.totals.lineTotal)}</b></Table.Summary.Cell>
                  <Table.Summary.Cell index={11} />
                </Table.Summary.Row>
                {result.byTaxRate.map((tax) => (
                  <Table.Summary.Row key={tax.taxLabel}>
                    <Table.Summary.Cell index={0} colSpan={5}><span className="data-grid-sub-inline">Thuế suất {tax.taxLabel}</span></Table.Summary.Cell>
                    <Table.Summary.Cell index={5} />
                    <Table.Summary.Cell index={6} />
                    <Table.Summary.Cell index={7} align="right">{num(tax.netAmount)}</Table.Summary.Cell>
                    <Table.Summary.Cell index={8} align="center">{tax.taxLabel}</Table.Summary.Cell>
                    <Table.Summary.Cell index={9} align="right">{num(tax.taxAmount)}</Table.Summary.Cell>
                    <Table.Summary.Cell index={10} align="right">{num(tax.lineTotal)}</Table.Summary.Cell>
                    <Table.Summary.Cell index={11} />
                  </Table.Summary.Row>
                ))}
              </>
            ) : null
          }
        />
      )}
    </div>
  );
}
