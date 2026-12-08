import React, { useMemo, useState } from "react";
import { Alert, Button, DatePicker, Form, Input, Popover, Space, Table, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CalendarOutlined, EyeOutlined, PrinterOutlined, UserOutlined } from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { CommonDrawer } from "../../../shared/ui/CommonDrawer";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import { openPdfInNewTab } from "../../../shared/lib/pdfTab";
import { extractApiError } from "../../../shared/lib/httpError";
import { notify } from "../../../shared/lib/notification";
import { fetchPdf, useReprintGuard } from "../ui/ReprintGuard";
import { useConsignmentStatements } from "../hooks";
import type { ConsignmentStatementDeliveryRow, ConsignmentStatementRow, ConsignmentStatementSummaryRow } from "../types";
import "../../../shared/ui/page-shell.css";

/** Đại diện bên A dùng chung với modal in từng khách ở màn Tồn kho của khách. */
const REP_A_KEY = "tpoil:consignment-statement:rep-a";
type RepA = { repAName?: string; repATitle?: string };

function loadRepA(): RepA {
  try {
    return JSON.parse(window.localStorage.getItem(REP_A_KEY) || "{}");
  } catch {
    return {};
  }
}

const qty = (value: number) => <span className="data-grid-num">{Math.round(value).toLocaleString("vi-VN")}</span>;
const qtyText = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} L`;

/** Khách chỉ mua lẻ không có hàng gửi: các cột hàng gửi để trống. */
const consigned = (row: ConsignmentStatementRow, node: React.ReactNode) => (row.hasConsignment ? node : <span className="data-grid-sub">—</span>);
const tripTotal = (row: ConsignmentStatementRow) => row.deliveries.reduce((sum, item) => sum + item.qty, 0);

/** Kỳ mặc định: đầu tháng (1–5) là lúc chốt bảng kê của tháng trước. */
const defaultMonth = () => dayjs().subtract(dayjs().date() <= 5 ? 1 : 0, "month").startOf("month");

/**
 * Chạy bảng kê chi tiết giao nhận hàng kiêm đối chiếu hàng gửi cuối tháng cho mọi khách có phát sinh
 * (giao đơn lẻ, rút hàng lô hoặc còn hàng gửi); khách chỉ mua lẻ thì bảng kê chỉ có phần kê chuyến giao.
 * xem số liệu từng khách, in riêng hoặc chọn nhiều khách in gộp một file.
 */
export default function ConsignmentStatementsPage() {
  const isMobile = useIsMobile();
  const [month, setMonth] = useState<Dayjs>(defaultMonth);
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<ConsignmentStatementRow | null>(null);
  const [repA, setRepA] = useState<RepA>(loadRepA);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const reprint = useReprintGuard();
  const monthKey = month.format("YYYY-MM");
  const query = useConsignmentStatements(monthKey);
  const rows = query.data?.rows ?? [];

  const saveRepA = (next: RepA) => {
    setRepA(next);
    try {
      window.localStorage.setItem(REP_A_KEY, JSON.stringify(next));
    } catch {
      /* Không lưu được thì chỉ mất ghi nhớ cho lần sau. */
    }
  };

  const repParams = () => ({ month: monthKey, repAName: repA.repAName?.trim(), repATitle: repA.repATitle?.trim() });
  // In giấy được ghi lại: bảng kê đã in / đã gửi khách thì hỏi lý do in lại.
  const printPdf = (url: string, params: Record<string, string | undefined>, title: string) =>
    void reprint
      .run((choice) => openPdfInNewTab(() => fetchPdf(url, { ...params, ...choice }), title))
      .catch((error) => notify.error(extractApiError(error).message || "Không in được bảng kê"));
  const printOne = (customerPartyId: string) =>
    printPdf("/sales-customer-stock/statement.pdf", { ...repParams(), customerPartyId }, "bảng kê giao nhận");
  const printMany = (customerPartyIds: string[]) => {
    if (!customerPartyIds.length) return;
    printPdf("/sales-customer-stock/statements.pdf", { ...repParams(), customerPartyIds: customerPartyIds.join(",") }, `bảng kê ${customerPartyIds.length} khách`);
  };

  const totals = useMemo(
    () =>
      rows.reduce(
        (sum, row) => ({
          opening: sum.opening + row.openingQty,
          purchased: sum.purchased + row.purchasedQty,
          delivered: sum.delivered + row.deliveredQty,
          closing: sum.closing + row.closingQty,
        }),
        { opening: 0, purchased: 0, delivered: 0, closing: 0 },
      ),
    [rows],
  );

  const repAForm = (
    <Form layout="vertical" size="small" style={{ width: 260 }}>
      <Form.Item label="Họ tên đại diện bên A">
        <Input value={repA.repAName} placeholder="VD: Ông Đỗ Sỹ Sơn" onChange={(event) => saveRepA({ ...repA, repAName: event.target.value })} />
      </Form.Item>
      <Form.Item label="Chức vụ" style={{ marginBottom: 0 }}>
        <Input value={repA.repATitle} placeholder="VD: Trưởng phòng kinh doanh" onChange={(event) => saveRepA({ ...repA, repATitle: event.target.value })} />
      </Form.Item>
    </Form>
  );
  const monthPicker = (
    <DatePicker
      picker="month"
      size="small"
      format="MM/YYYY"
      allowClear={false}
      value={month}
      onChange={(value) => {
        if (!value) return;
        setMonth(value.startOf("month"));
        setSelected([]);
        setActiveTool(null);
      }}
      style={{ width: 120 }}
    />
  );

  const columns: ColumnsType<ConsignmentStatementRow> = [
    {
      title: "Khách hàng",
      key: "customer",
      width: 260,
      render: (_, row) => (
        <div className="data-grid-stack">
          <a className="data-grid-strong data-grid-clip" onClick={() => setPreview(row)}>{row.customer.code}</a>
          <Tooltip title={row.customer.name}>
            <span className="data-grid-sub data-grid-clip">{row.customer.name}</span>
          </Tooltip>
        </div>
      ),
    },
    { title: "Tồn đầu kỳ (L)", dataIndex: "openingQty", width: 130, align: "right", render: (value, row) => consigned(row, qty(value)) },
    { title: "Mua bán (L)", dataIndex: "purchasedQty", width: 130, align: "right", render: (value, row) => consigned(row, qty(value)) },
    { title: "Rút hàng gửi (L)", dataIndex: "deliveredQty", width: 130, align: "right", render: (value, row) => consigned(row, qty(value)) },
    {
      title: "Gửi lại (L)",
      dataIndex: "closingQty",
      width: 130,
      align: "right",
      render: (value, row) => consigned(row, <span className="data-grid-strong">{qty(value)}</span>),
    },
    { title: "Số chuyến giao", dataIndex: "deliveryCount", width: 110, align: "right", render: qty },
    {
      title: "",
      key: "actions",
      width: 80,
      align: "center",
      render: (_, row) => (
        <Space size={0}>
          <Tooltip title="Xem bảng kê">
            <Button size="small" type="text" aria-label={`Xem bảng kê ${row.customer.code}`} icon={<EyeOutlined />} onClick={() => setPreview(row)} />
          </Tooltip>
          <Tooltip title="In bảng kê">
            <Button size="small" type="text" aria-label={`In bảng kê ${row.customer.code}`} icon={<PrinterOutlined />} onClick={() => printOne(row.customer.id)} />
          </Tooltip>
        </Space>
      ),
    },
  ];

  const errorAlert = query.isError ? (
    <Alert
      type="error"
      showIcon
      style={{ marginBottom: 8 }}
      message="Không tải được bảng kê giao nhận"
      action={<Button size="small" onClick={() => void query.refetch()}>Thử lại</Button>}
    />
  ) : null;

  return (
    <div className="page-shell">
      <PageHeader
        title="Bán hàng / Bảng kê giao nhận"
        subtitle={`Bảng kê chi tiết giao nhận hàng kiêm đối chiếu hàng gửi tháng ${month.format("MM/YYYY")}`}
        actions={
          isMobile ? undefined : (
            <Space size={6}>
              {monthPicker}
              <Popover trigger="click" placement="bottomRight" title="Đại diện bên A trên bảng kê" content={repAForm}>
                <Button size="small" icon={<UserOutlined />}>{repA.repAName?.trim() || "Đại diện bên A"}</Button>
              </Popover>
              <Button size="small" type="primary" icon={<PrinterOutlined />} disabled={!selected.length} onClick={() => printMany(selected)}>
                In đã chọn{selected.length ? ` (${selected.length})` : ""}
              </Button>
              <RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} />
            </Space>
          )
        }
      />
      {errorAlert}

      {isMobile ? (
        <>
          <MobileList>
            {rows.map((row) => (
              <MobileListItem
                key={row.customer.id}
                title={row.customer.code}
                description={<span>{row.customer.name}</span>}
                detailsTitle={row.customer.code}
                moreLabel={`Thao tác bảng kê ${row.customer.code}`}
                details={
                  <Space direction="vertical" size={4} style={{ alignItems: "flex-start" }}>
                    <Button size="small" type="text" icon={<EyeOutlined />} onClick={() => setPreview(row)}>Xem bảng kê</Button>
                    <Button size="small" type="text" icon={<PrinterOutlined />} onClick={() => printOne(row.customer.id)}>In bảng kê</Button>
                  </Space>
                }
              >
                <MobileListValues
                  items={
                    row.hasConsignment
                      ? [
                          { label: "Tồn đầu", value: qtyText(row.openingQty) },
                          { label: "Mua bán", value: qtyText(row.purchasedQty) },
                          { label: "Rút hàng gửi", value: qtyText(row.deliveredQty) },
                          { label: "Gửi lại", value: qtyText(row.closingQty) },
                        ]
                      : [
                          { label: "Số chuyến giao", value: String(row.deliveryCount) },
                          { label: "Lượng giao", value: qtyText(tripTotal(row)) },
                        ]
                  }
                />
              </MobileListItem>
            ))}
          </MobileList>
          {!rows.length && query.data ? <Typography.Text type="secondary">Không có khách nào phát sinh giao nhận trong tháng này.</Typography.Text> : null}
          <MobileListToolbar
            openTool={activeTool}
            onToolChange={setActiveTool}
            tools={[
              { key: "month", label: "Chọn tháng", title: "Tháng bảng kê", icon: <CalendarOutlined />, content: monthPicker },
              { key: "rep", label: "Đại diện bên A", title: "Đại diện bên A trên bảng kê", icon: <UserOutlined />, content: repAForm, active: Boolean(repA.repAName?.trim()) },
            ]}
            actions={
              <>
                <Button size="small" type="text" aria-label="In bảng kê tất cả khách" icon={<PrinterOutlined />} disabled={!rows.length} onClick={() => printMany(rows.map((row) => row.customer.id))} />
                <RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} />
              </>
            }
            summary={mobileListSummary(query, rows.length, false)}
          />
        </>
      ) : (
        <CommonTable<ConsignmentStatementRow>
          tableKey="consignment-statements"
          rowKey={(row) => row.customer.id}
          loading={query.isPending}
          columns={columns}
          dataSource={rows}
          pagination={false}
          rowSelection={{ selectedRowKeys: selected, onChange: (keys) => setSelected(keys as string[]) }}
          locale={{ emptyText: "Không có khách nào phát sinh giao nhận trong tháng này" }}
          summary={() =>
            rows.length > 1 ? (
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={2}><b>Tổng {rows.length} khách</b></Table.Summary.Cell>
                <Table.Summary.Cell index={2} align="right"><b>{qty(totals.opening)}</b></Table.Summary.Cell>
                <Table.Summary.Cell index={3} align="right"><b>{qty(totals.purchased)}</b></Table.Summary.Cell>
                <Table.Summary.Cell index={4} align="right"><b>{qty(totals.delivered)}</b></Table.Summary.Cell>
                <Table.Summary.Cell index={5} align="right"><b>{qty(totals.closing)}</b></Table.Summary.Cell>
                <Table.Summary.Cell index={6} colSpan={2} />
              </Table.Summary.Row>
            ) : null
          }
        />
      )}

      <CommonDrawer
        title={preview ? `Bảng kê tháng ${month.format("MM/YYYY")} · ${preview.customer.code}` : ""}
        open={!!preview}
        onClose={() => setPreview(null)}
        size="lg"
        maskClosable
        extra={
          preview ? (
            <Button size="small" type="primary" icon={<PrinterOutlined />} onClick={() => printOne(preview.customer.id)}>
              In bảng kê
            </Button>
          ) : null
        }
      >
        {preview ? <StatementPreview row={preview} /> : null}
      </CommonDrawer>
      {reprint.modal}
    </div>
  );
}

/** Xem trước hai phần của bảng kê đúng như bản in. */
function StatementPreview({ row }: { row: ConsignmentStatementRow }) {
  const summaryColumns: ColumnsType<ConsignmentStatementSummaryRow> = [
    { title: "Chủng loại", dataIndex: "productName", width: 200, render: (value) => <span className="data-grid-clip">{value}</span> },
    { title: "Tồn đầu kỳ", dataIndex: "openingQty", width: 110, align: "right", render: qty },
    { title: "Mua bán", dataIndex: "purchasedQty", width: 110, align: "right", render: qty },
    { title: "Giao nhận", dataIndex: "deliveredQty", width: 110, align: "right", render: qty },
    { title: "Gửi lại", dataIndex: "closingQty", width: 110, align: "right", render: (value) => <span className="data-grid-strong">{qty(value)}</span> },
  ];
  const deliveryColumns: ColumnsType<ConsignmentStatementDeliveryRow & { key: number }> = [
    { title: "Ngày", dataIndex: "date", width: 95, render: (value) => <span className="data-grid-num">{dayjs(value).format("DD/MM/YYYY")}</span> },
    { title: "Số đơn", dataIndex: "orderNo", width: 170, render: (value) => <span className="data-grid-clip">{value}</span> },
    { title: "Phương tiện", dataIndex: "vehiclePlate", width: 110 },
    { title: "Lái xe", dataIndex: "driverName", width: 150, render: (value) => <span className="data-grid-clip">{value}</span> },
    { title: "Kho nhận hàng", dataIndex: "warehouseName", width: 130, render: (value) => <span className="data-grid-clip">{value}</span> },
    { title: "Chủng loại", dataIndex: "productName", width: 170, render: (value) => <span className="data-grid-clip">{value}</span> },
    { title: "Số lượng", dataIndex: "qty", width: 100, align: "right", render: qty },
  ];
  return (
    <div>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{row.customer.name}</Typography.Text>
      {row.hasConsignment ? (
        <>
          <div style={{ fontWeight: 600, margin: "8px 0 6px" }}>I. Hàng gửi theo chủng loại</div>
          <CommonTable<ConsignmentStatementSummaryRow>
            tableKey="consignment-statement-summary"
            rowKey="productName"
            columns={summaryColumns}
            dataSource={row.summary}
            pagination={false}
            locale={{ emptyText: "Không có phát sinh" }}
          />
        </>
      ) : null}
      <div style={{ fontWeight: 600, margin: "12px 0 6px" }}>
        {row.hasConsignment ? "II" : "I"}. Chi tiết giao nhận hàng ({row.deliveries.length} chuyến · {qtyText(tripTotal(row))})
      </div>
      <CommonTable<ConsignmentStatementDeliveryRow & { key: number }>
        tableKey="consignment-statement-deliveries"
        rowKey="key"
        columns={deliveryColumns}
        dataSource={row.deliveries.map((item, index) => ({ ...item, key: index }))}
        pagination={false}
        locale={{ emptyText: "Không có chuyến giao hàng trong kỳ" }}
      />
    </div>
  );
}
