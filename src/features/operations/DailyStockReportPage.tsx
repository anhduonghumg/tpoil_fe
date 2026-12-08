import React, { useState } from "react";
import { Alert, App, Button, DatePicker, Empty, Segmented, Spin, Table, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CalendarOutlined, DownloadOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import { useSearchParams } from "react-router-dom";
import { http } from "../../shared/lib/http";
import { CommonTable } from "../../shared/ui/CommonTable";
import { RefreshButton } from "../../shared/ui/TableFilter";
import { MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../shared/ui/mobile";
import "../../shared/ui/data-grid.css";
import "../sales/sales.css";
import "./daily-stock-report.css";
import { WarehouseTanksView } from "./warehouse-tanks/WarehouseTanksView";

type Ref = { id: string; code: string; name: string };
type QtyByProduct = Record<string, number>;
type Product = Ref & { uom: string; shortName: string };
type ReleaseCode = "TP" | "NCC" | "NONE";
type OverviewRow = { productId: string; stockQty: number; consignedQty: number; remainingQty: number };
type StockRow = { key: string; supplier: Ref | null; warehouse: Ref; releaseCode: ReleaseCode; closing: QtyByProduct };
type CustomerRow = { key: string; customer: Ref; closing: QtyByProduct };
type CustomerSource = CustomerRow & { releaseCode: ReleaseCode };
type ReportAlert =
  | { type: "NEGATIVE_STOCK"; supplier: Ref | null; warehouse: Ref; product: Ref; closingQty: number }
  | { type: "CONSIGNMENT_SHORTAGE"; product: Ref; releaseCode: ReleaseCode; shortageQty: number }
  | { type: "UNCLASSIFIED_RELEASE"; warehouse: Ref; product: Ref; qty: number }
  | { type: "NEGATIVE_CONSIGNMENT"; customer: Ref; product: Ref; qty: number }
  | { type: "UNKNOWN_SUPPLIER"; warehouse: Ref; product: Ref; qty: number };
type DailyStockReport = {
  dateTo: string;
  generatedAt: string;
  isToday: boolean;
  products: Product[];
  overview: OverviewRow[];
  stock: { rows: StockRow[] };
  consignment: { rows: CustomerSource[]; customers: CustomerRow[]; total: QtyByProduct };
  alerts: ReportAlert[];
};

const show = (key: string) => dayjs(key).format("DD/MM/YYYY");
const CODE_LABEL: Record<ReleaseCode, string> = { TP: "Mã TP", NCC: "Mã NCC", NONE: "Chưa rõ mã" };
const qtyText = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 3 });

function Qty({ value = 0, strong = false }: { value?: number; strong?: boolean }) {
  const rounded = Math.round(value * 1000) / 1000;
  return <span className={`data-grid-num${strong ? " data-grid-strong" : ""}${rounded < 0 ? " daily-stock-negative" : ""}`}>
    {rounded < 0 ? `(${qtyText(-rounded)})` : rounded ? qtyText(rounded) : "-"}
  </span>;
}

function alertText(alert: ReportAlert): string | null {
  switch (alert.type) {
    case "NEGATIVE_STOCK":
      return alert.closingQty < 0 ? `Tồn âm tại ${alert.warehouse.name}: ${qtyText(alert.closingQty)} lít.` : null;
    case "CONSIGNMENT_SHORTAGE":
      return `Thiếu ${qtyText(alert.shortageQty)} lít ${CODE_LABEL[alert.releaseCode]} trả khách.`;
    case "NEGATIVE_CONSIGNMENT":
      return `${alert.customer.code}: khách rút quá lượng mua, cần đối soát.`;
    case "UNCLASSIFIED_RELEASE":
      return `${alert.warehouse.name}: có hàng chưa rõ mã TP/NCC.`;
    case "UNKNOWN_SUPPLIER":
      return `${alert.warehouse.name}: có hàng chưa gắn nhà cung cấp.`;
  }
}

async function blobErrorMessage(error: unknown) {
  const data = (error as { response?: { data?: unknown } })?.response?.data;
  if (data instanceof Blob) {
    try {
      const body = JSON.parse(await data.text());
      return body?.message ?? body?.error?.message ?? null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Tổng của khách/của mình, bên dưới là mỗi khách một dòng. */
function DailyStockTables({ switcher }: { switcher: React.ReactNode }) {
  const { message } = App.useApp();
  const isMobile = useIsMobile();
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [date, setDate] = useState<Dayjs>(() => dayjs());
  const [downloading, setDownloading] = useState(false);
  const params = { dateTo: date.format("YYYY-MM-DD") };
  const query = useQuery({
    queryKey: ["operations", "daily-stock-report", params],
    queryFn: async () => {
      const response = await http.get("/operations/daily-stock-report", { params });
      return (response.data?.data ?? response.data) as DailyStockReport;
    },
  });
  const report = query.data;
  const products = report?.products ?? [];
  const overview = report?.overview ?? [];
  const customers = report?.consignment.customers ?? [];
  const productById = new Map(products.map((product) => [product.id, product]));
  const notesByProduct = new Map<string, Set<string>>();
  for (const alert of report?.alerts ?? []) {
    const text = alertText(alert);
    if (!text) continue;
    const notes = notesByProduct.get(alert.product.id) ?? new Set<string>();
    notes.add(text);
    notesByProduct.set(alert.product.id, notes);
  }

  const download = async () => {
    setDownloading(true);
    try {
      const response = await http.get("/operations/daily-stock-report.xlsx", { params, responseType: "blob" });
      const url = URL.createObjectURL(response.data as Blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `bao-cao-ton-kho-${date.format("DD-MM-YYYY")}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      message.error((await blobErrorMessage(error)) ?? "Không tải được file báo cáo tồn.");
    } finally {
      setDownloading(false);
    }
  };

  const productDetails = (row: OverviewRow) => {
    const stock = (report?.stock.rows ?? []).filter((item) => Math.abs(item.closing[row.productId] ?? 0) >= 0.0005);
    return <div className="daily-stock-details">
      <div>Tổng tại kho: <Qty value={row.stockQty} strong /> lít</div>
      {stock.map((item) => <div className="daily-stock-source" key={item.key}>
        <div><strong>{item.warehouse.name}</strong><div className="data-grid-sub">{item.supplier?.code ?? "Chưa rõ NCC"} · {CODE_LABEL[item.releaseCode]}</div></div>
        <Qty value={item.closing[row.productId]} />
      </div>)}
      <div className="data-grid-sub">Của mình = Tổng tại kho − Của khách.</div>
    </div>;
  };
  const customerDetails = (row: CustomerRow) => <div className="daily-stock-details">
    {(report?.consignment.rows ?? []).filter((item) => item.customer.id === row.customer.id &&
      products.some((product) => Math.abs(item.closing[product.id] ?? 0) >= 0.0005)).map((source) => <div key={source.key}>
        <strong>{CODE_LABEL[source.releaseCode]}</strong>
        <MobileListValues items={products.filter((product) => Math.abs(source.closing[product.id] ?? 0) >= 0.0005)
          .map((product) => ({ label: product.shortName, value: <><Qty value={source.closing[product.id]} /> lít</> }))} />
      </div>)}
  </div>;
  const overviewColumns: ColumnsType<OverviewRow> = [
    {
      title: "Mặt hàng", key: "product", width: 260,
      render: (_, row) => {
        const product = productById.get(row.productId);
        return <div className="data-grid-stack">
          <Tooltip title={product?.name}><span className="data-grid-strong">{product?.shortName}</span></Tooltip>
          {[...(notesByProduct.get(row.productId) ?? [])].map((note) => <span className="daily-stock-note" key={note}>{note}</span>)}
        </div>;
      },
    },
    { title: "Tổng tại kho", dataIndex: "stockQty", key: "stockQty", width: 170, align: "right", render: (value) => <Qty value={value} /> },
    { title: "Của khách", dataIndex: "consignedQty", key: "consignedQty", width: 170, align: "right", render: (value) => <Qty value={value} strong /> },
    { title: "Của mình", dataIndex: "remainingQty", key: "remainingQty", width: 170, align: "right", className: "daily-stock-key-column", render: (value) => <Qty value={value} strong /> },
  ];
  const customerColumns: ColumnsType<CustomerRow> = [
    {
      title: "Khách hàng", key: "customer", width: 280,
      render: (_, row) => <div className="data-grid-stack"><span className="data-grid-strong">{row.customer.code}</span><span className="data-grid-sub">{row.customer.name}</span></div>,
    },
    ...products.map<ColumnsType<CustomerRow>[number]>((product) => ({
      title: <Tooltip title={product.name}>{product.shortName}</Tooltip>, key: product.id, width: 160, align: "right",
      render: (_, row) => <Qty value={row.closing[product.id]} />,
    })),
  ];
  const overviewSum = (pick: (row: OverviewRow) => number) => overview.reduce((total, row) => total + pick(row), 0);
  const overviewSummary = () => overview.length ? <Table.Summary.Row className="daily-stock-total">
    <Table.Summary.Cell index={0} colSpan={2}>Tổng cộng</Table.Summary.Cell>
    <Table.Summary.Cell index={2} align="right"><Qty value={overviewSum((row) => row.stockQty)} strong /></Table.Summary.Cell>
    <Table.Summary.Cell index={3} align="right"><Qty value={overviewSum((row) => row.consignedQty)} strong /></Table.Summary.Cell>
    <Table.Summary.Cell index={4} align="right" className="daily-stock-key-column"><Qty value={overviewSum((row) => row.remainingQty)} strong /></Table.Summary.Cell>
  </Table.Summary.Row> : null;
  const customerSummary = () => report ? <Table.Summary.Row className="daily-stock-total">
    <Table.Summary.Cell index={0} colSpan={2}>Tổng của khách</Table.Summary.Cell>
    {products.map((product, index) => <Table.Summary.Cell key={product.id} index={index + 2} align="right"><Qty value={report.consignment.total[product.id]} strong /></Table.Summary.Cell>)}
  </Table.Summary.Row> : null;

  const datePicker = <DatePicker size="small" format="DD/MM/YYYY" allowClear={false} value={date}
    disabledDate={(day) => day.isAfter(dayjs(), "day")}
    onChange={(value) => { if (value) { setDate(value); setActiveTool(null); } }} style={{ width: 130 }} />;
  const time = report ? new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" }).format(new Date(report.generatedAt)) : "";
  const caption = report
    ? `${report.isToday ? `Đến ${time} ngày` : "Đến hết ngày"} ${show(report.dateTo)} · Đơn vị: lít thực tế${report.isToday ? "" : ` · Cập nhật lúc ${time}`}`
    : query.isError ? "Chưa tải được số liệu." : "Đang tải số liệu…";
  const errorAlert = query.isError ? <Alert type="error" showIcon message="Không tải được báo cáo tồn." action={<Button size="small" onClick={() => void query.refetch()}>Thử lại</Button>} /> : null;
  const downloadDisabled = !report || query.isFetching || query.isError;

  if (isMobile) {
    return <div className="sales-orders-page daily-stock-page" style={{ padding: 10 }}>
      <div style={{ marginBottom: 8 }}>{switcher}</div>
      {errorAlert}
      <Typography.Text type="secondary" className="daily-stock-caption">{caption}</Typography.Text>
      <Spin spinning={query.isPending}>
        <div className="daily-stock-heading">Tồn theo mặt hàng</div>
        <MobileList>
          {overview.map((row) => <MobileListItem key={row.productId} title={productById.get(row.productId)?.shortName}
            description={[...(notesByProduct.get(row.productId) ?? [])].map((note) => <span className="daily-stock-note" key={note}>{note}</span>)}
            details={productDetails(row)} moreLabel={`Chi tiết tồn ${productById.get(row.productId)?.shortName}`}>
            <MobileListValues items={[
              { label: "Của mình", value: <><Qty value={row.remainingQty} strong /> lít</> },
              { label: "Của khách", value: <><Qty value={row.consignedQty} strong /> lít</> },
            ]} />
          </MobileListItem>)}
        </MobileList>
        {!query.isPending && !query.isError && !overview.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có tồn kho" /> : null}
        <div className="daily-stock-heading">Khách còn hàng chưa rút ({customers.length})</div>
        <MobileList>
          {customers.map((row) => <MobileListItem key={row.key} title={row.customer.code} description={<span>{row.customer.name}</span>}
            details={customerDetails(row)} moreLabel={`Chi tiết hàng của ${row.customer.code}`}>
            <MobileListValues items={products.filter((product) => Math.abs(row.closing[product.id] ?? 0) >= 0.0005)
              .map((product) => ({ label: product.shortName, value: <><Qty value={row.closing[product.id]} /> lít</> }))} />
          </MobileListItem>)}
        </MobileList>
        {!query.isPending && !query.isError && !customers.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có khách còn hàng" /> : null}
      </Spin>
      <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool}
        tools={[{ key: "date", label: "Chọn ngày", title: "Ngày báo cáo", icon: <CalendarOutlined />, content: datePicker }]}
        actions={<><Button size="small" type="text" aria-label="Tải file Excel" icon={<DownloadOutlined />} loading={downloading} disabled={downloadDisabled} onClick={download} /><RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} /></>}
        summary={query.isPending || query.isError ? mobileListSummary(query, customers.length, false) : `${customers.length} khách còn hàng`} />
    </div>;
  }

  return <div className="sales-orders-page daily-stock-page" style={{ padding: 10 }}>
    <div className="sales-orders-page-header daily-stock-header">
      <div className="daily-stock-tools"><Typography.Title level={4} style={{ margin: 0 }}>Kho <span className="sales-orders-page-separator">/</span> Báo cáo tồn hằng ngày</Typography.Title>{switcher}</div>
      <div className="daily-stock-tools"><span>Ngày báo cáo</span>{datePicker}<RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} /><Button size="small" type="primary" icon={<DownloadOutlined />} loading={downloading} disabled={downloadDisabled} onClick={download}>Tải Excel</Button></div>
    </div>
    <Typography.Text type="secondary" className="daily-stock-caption">{caption}</Typography.Text>
    {errorAlert}
    <div className="daily-stock-heading">Tồn theo mặt hàng</div>
    <CommonTable<OverviewRow> tableKey="operations:daily-stock-report:ownership" rowKey="productId" loading={query.isPending}
      columns={overviewColumns} dataSource={overview} pagination={false} scroll={{ x: 820 }}
      expandable={{ expandedRowRender: productDetails, columnWidth: 40 }}
      locale={{ emptyText: query.isError ? "Chưa tải được số liệu" : "Không có tồn kho" }} summary={overviewSummary} />
    <div className="daily-stock-formula">Của mình = Tổng tại kho − Của khách.</div>
    <div className="daily-stock-heading">Khách còn hàng chưa rút ({customers.length})</div>
    <CommonTable<CustomerRow> tableKey="operations:daily-stock-report:customer-balances" rowKey="key" loading={query.isPending}
      columns={customerColumns} dataSource={customers} pagination={false} scroll={{ x: 320 + products.length * 160 }}
      expandable={{ expandedRowRender: customerDetails, columnWidth: 40 }}
      locale={{ emptyText: query.isError ? "Chưa tải được số liệu" : "Không có khách còn hàng" }} summary={customerSummary} />
  </div>;
}

/** Hai cách xem cùng một kho: bảng theo ngày và bồn kho (số hiện tại). Cách đang xem nằm trên URL để gửi link được. */
export default function DailyStockReportPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "tanks" ? "tanks" : "report";
  const switcher = <Segmented size="small" aria-label="Cách xem" value={view}
    onChange={(value) => setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value === "tanks") next.set("view", "tanks");
      else next.delete("view");
      return next;
    }, { replace: true })}
    options={[{ value: "report", label: "Bảng tồn" }, { value: "tanks", label: "Bồn kho" }]} />;
  return view === "tanks" ? <WarehouseTanksView switcher={switcher} /> : <DailyStockTables switcher={switcher} />;
}
