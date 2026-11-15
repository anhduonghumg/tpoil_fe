import React, { useMemo, useState } from "react";
import { Button, Empty, Input, Modal, Pagination, Popconfirm, Space, Tabs, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CalendarOutlined, PlusOutlined, PrinterOutlined, SearchOutlined, ShopOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CommonTable, DateColumnFilter, type CommonColumnTool } from "../../../shared/ui/CommonTable";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { FilterTags, RefreshButton, type ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import PrintBatchModal from "../ui/PrintBatchModal";
import { SalesOrderCreateModal } from "../../sales/ui/SalesOrderCreateModal";
import { SalesOrdersPendingPanel } from "../../sales/ui/SalesOrdersPendingPanel";
import {
  useApproveManyPurchaseOrders,
  useApprovePurchaseOrder,
  useCancelManyPurchaseOrders,
  usePurchaseOrderPrintBatch,
  usePurchaseOrderPrintBatchStatus,
  useRetailPurchaseList,
} from "../hooks";
import type { UUID } from "../types";
import type { RetailPurchaseListItem, RetailPurchaseListQuery } from "../retail-detail.types";
import { notify } from "../../../shared/lib/notification";
import { openPdfPreviewByPost } from "../../../shared/lib/helper";
import { LotQtyBar, LotQtyLegend, nextActionOf, RETAIL_QTY_LABELS, waitText } from "../../commercial-lots/ui/lotDisplay";
import { formatMoney, formatQty, RetailLifecycleTag, retailQtyValues } from "../ui/retailLabels";
import "../../commercial-lots/commercial-lots.css";

type ListTab = NonNullable<RetailPurchaseListQuery["lifecycle"]>;
const SALES_ORDERS_TAB = "SALES_ORDERS";

/** Tab đầu là việc của phòng mình; "Đơn khách đặt" là danh sách đơn bán chờ mua; "Tất cả" để cuối. */
const TABS: { key: ListTab | typeof SALES_ORDERS_TAB; label: string }[] = [
  { key: "MINE", label: "Cần xử lý" },
  { key: SALES_ORDERS_TAB, label: "Đơn khách đặt" },
  { key: "PENDING_APPROVAL", label: "Chờ duyệt" },
  { key: "PENDING_PAYMENT", label: "Chờ thanh toán" },
  { key: "PENDING_INVOICE", label: "Chờ hóa đơn" },
  { key: "RECEIVE", label: "Nhập kho" },
  { key: "COMPLETED", label: "Hoàn tất" },
  { key: "CANCELLED", label: "Đã hủy" },
  { key: "ALL", label: "Tất cả" },
];
const TAB_KEYS = new Set<string>(TABS.map((tab) => tab.key));

/** Đọc tab từ URL; giữ được link cũ (?lifecycle=…, ?lifecycleGroup=working, ?tab=sales-orders). */
function tabFromUrl(params: URLSearchParams): string {
  const value = params.get("tab") ?? params.get("lifecycle");
  if (value === "sales-orders") return SALES_ORDERS_TAB;
  if (value === "READY_TO_RECEIVE" || value === "RECEIVING") return "RECEIVE";
  if (value && TAB_KEYS.has(value)) return value;
  return "MINE";
}

const PAGE_SIZE = 20;

export default function PurchaseOrdersPage() {
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = tabFromUrl(searchParams);
  const salesTab = tab === SALES_ORDERS_TAB;
  const [searchText, setSearchText] = useState("");
  const [keyword, setKeyword] = useState("");
  const [supplierId, setSupplierId] = useState<string>();
  const [dateFrom, setDateFrom] = useState<string>();
  const [dateTo, setDateTo] = useState<string>();
  const [page, setPage] = useState(1);
  const [mobileTool, setMobileTool] = useState<string | null>(null);

  const [salesOrderOpen, setSalesOrderOpen] = useState(false);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printStatus, setPrintStatus] = useState<string | null>(null);
  const [printMetrics, setPrintMetrics] = useState<any>(null);

  const approve = useApprovePurchaseOrder();
  const approveManyMut = useApproveManyPurchaseOrders();
  const cancelManyMut = useCancelManyPurchaseOrders();
  const printBatchMut = usePurchaseOrderPrintBatch();
  const printBatchStatusMut = usePurchaseOrderPrintBatchStatus();

  const query = useRetailPurchaseList({
    keyword: keyword.trim() || undefined,
    supplierCustomerId: supplierId,
    lifecycle: salesTab ? "ALL" : (tab as ListTab),
    dateFrom,
    dateTo,
    page,
    limit: PAGE_SIZE,
  });
  const items = query.data?.items ?? [];
  const counts = query.data?.counts ?? {};
  const supplierCode = supplierId ? items.find((order) => order.supplier.id === supplierId)?.supplier.code : undefined;
  const open = (order: RetailPurchaseListItem) => navigate(`/purchase-orders/${order.id}`);

  const changeTab = (key: string) => {
    setSearchParams(key === "MINE" ? {} : { tab: key === SALES_ORDERS_TAB ? "sales-orders" : key });
    setSelectedRowKeys([]);
    setPage(1);
  };
  const applySearch = (value: string) => {
    setKeyword(value);
    setPage(1);
  };

  const filterTags: ActiveFilterTag[] = [
    keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => { setSearchText(""); applySearch(""); } } : null,
    supplierId ? { key: "supplier", label: `NCC: ${supplierCode ?? "đã chọn"}`, onClear: () => { setSupplierId(undefined); setPage(1); } } : null,
    dateFrom || dateTo
      ? {
          key: "date",
          label: `Ngày đặt: ${dateFrom ? dayjs(dateFrom).format("DD/MM/YY") : "…"} – ${dateTo ? dayjs(dateTo).format("DD/MM/YY") : "…"}`,
          onClear: () => { setDateFrom(undefined); setDateTo(undefined); setPage(1); },
        }
      : null,
  ].filter(Boolean) as ActiveFilterTag[];

  const supplierFilter = (close?: () => void) => (
    <PartySelect
      partyRole="SUPPLIER"
      displayMode="code"
      optionDisplayMode="code"
      placeholder="Chọn nhà cung cấp"
      value={supplierId}
      style={{ width: 220 }}
      onChange={(value) => {
        setSupplierId(value ?? undefined);
        setPage(1);
        close?.();
      }}
    />
  );
  const dateFilter = (close: () => void) => (
    <DateColumnFilter from={dateFrom} to={dateTo} close={close} onApply={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }} />
  );
  const columnTools: Record<string, CommonColumnTool> = {
    supplier: { label: "Lọc nhà cung cấp", active: Boolean(supplierId), render: (close) => supplierFilter(close) },
    order: { label: "Lọc ngày đặt", active: Boolean(dateFrom || dateTo), render: dateFilter },
  };

  // ---- In hàng loạt ----
  const pollPrintStatus = async (runId: UUID) => {
    const data = await printBatchStatusMut.mutateAsync(runId);
    setPrintStatus(data.status);
    setPrintMetrics(data.metrics ?? null);
    if (data.status === "SUCCESS") {
      window.open(`/api/purchase-orders/print-batch/${runId}/download`, "_blank");
      setTimeout(() => setPrintModalOpen(false), 300);
      return;
    }
    if (data.status === "FAILED") {
      notify.error(data.error || "Tạo bản in thất bại");
      setPrintModalOpen(false);
      return;
    }
    setTimeout(() => void pollPrintStatus(runId), 1000);
  };
  const handlePrintBatch = async () => {
    const ids = selectedRowKeys as UUID[];
    if (!ids.length) return notify.warning("Vui lòng chọn ít nhất 1 đơn");
    try {
      const result = await printBatchMut.mutateAsync(ids);
      setPrintModalOpen(true);
      setPrintStatus(result.status);
      setPrintMetrics(null);
      void pollPrintStatus(result.runId);
    } catch {
      notify.error("Không thể tạo job in");
    }
  };
  const handlePrintPaymentRequests = async () => {
    const ids = selectedRowKeys as UUID[];
    if (!ids.length) return notify.warning("Vui lòng chọn ít nhất 1 đơn");
    try {
      await openPdfPreviewByPost("/api/purchase-orders/print-payment-request-batch-sync", { ids });
    } catch {
      notify.error("Không thể mở phiếu đề nghị thanh toán");
    }
  };

  const columns = useMemo<ColumnsType<RetailPurchaseListItem>>(
    () => [
      {
        title: "Số đơn",
        key: "order",
        width: 160,
        fixed: "left",
        render: (_, order) => (
          <div className="data-grid-stack">
            <Tooltip title={order.orderNo}>
              <Button type="link" className="page-cell-link data-grid-clip" onClick={() => open(order)}>
                {order.orderNo}
              </Button>
            </Tooltip>
            <span className="data-grid-sub">{dayjs(order.orderDate).format("DD/MM/YYYY")}</span>
          </div>
        ),
      },
      {
        title: "NCC",
        key: "supplier",
        width: 108,
        render: (_, order) => (
          <div className="data-grid-stack">
            <Tooltip title={order.supplier.name}>
              <span className="data-grid-clip data-grid-strong">{order.supplier.code}</span>
            </Tooltip>
            <span className="data-grid-sub">Mã rút {order.releaseCode ?? "-"}</span>
          </div>
        ),
      },
      {
        title: "Hàng / khách",
        key: "product",
        width: 112,
        render: (_, order) => {
          const codes = [...new Set((order.lines ?? []).map((line) => line.product?.code).filter(Boolean))].join(", ");
          const names = [...new Set((order.lines ?? []).map((line) => line.product?.name).filter(Boolean))].join(", ");
          const customer = order.salesOrder?.customer;
          return (
            <div className="data-grid-stack">
              <Tooltip title={names}>
                <span className="data-grid-clip">{codes || "-"}</span>
              </Tooltip>
              <Tooltip title={order.salesOrder ? `Đơn khách ${order.salesOrder.orderNo}${customer ? ` · ${customer.name}` : ""}` : undefined}>
                <span className="data-grid-sub data-grid-clip">{order.salesOrder ? `KH ${customer?.code ?? order.salesOrder.orderNo}` : "Không theo đơn khách"}</span>
              </Tooltip>
            </div>
          );
        },
      },
      {
        title: "Lượng",
        key: "qty",
        width: 180,
        render: (_, order) => (
          <div className="lot-qty-cell">
            <div className="lot-qty-cell-head">
              <span className="data-grid-num data-grid-strong">{formatQty(order.quantities.orderedQty)}</span>
              <span className="data-grid-sub">
                {order.quantities.remainingToReceive > 0 ? `còn nhập ${formatQty(order.quantities.remainingToReceive)}` : "đã nhập đủ"}
              </span>
            </div>
            <LotQtyBar quantities={retailQtyValues(order.quantities)} labels={RETAIL_QTY_LABELS} />
          </div>
        ),
      },
      {
        title: "Tiền",
        key: "money",
        width: 128,
        align: "right",
        render: (_, order) => {
          const pay = order.payment;
          return (
            <div className="data-grid-stack">
              <span className="data-grid-num">{formatMoney(pay?.payableAmount ?? order.orderValue)}</span>
              {pay && pay.outstandingAmount > 0 ? (
                <span className="data-grid-sub lot-money-due">còn nợ {formatMoney(pay.outstandingAmount)}</span>
              ) : pay && pay.unappliedPrepaidAmount > 0 ? (
                <span className="data-grid-sub">trả trước, chờ HĐ</span>
              ) : (
                <span className="data-grid-sub lot-money-paid">đã trả đủ</span>
              )}
            </div>
          );
        },
      },
      {
        title: "Trạng thái",
        key: "lifecycle",
        width: 112,
        render: (_, order) => <RetailLifecycleTag value={order.lifecycle} />,
      },
      {
        title: "Việc tiếp theo",
        key: "next",
        width: 200,
        render: (_, order) => <NextActionCell order={order} onGo={navigate} onApprove={(target) => approve.mutateAsync(target.id)} />,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate],
  );

  const tabItems = TABS.map((item) => ({
    key: item.key,
    label: (
      <span className={item.key === "MINE" && (counts.MINE ?? 0) > 0 ? "lot-tab-attention" : undefined}>
        {item.label}
        {counts[item.key] != null ? <span className="lot-tab-count">{counts[item.key]}</span> : null}
      </span>
    ),
  }));

  const toolbar = salesTab ? null : (
    <div className="lot-tabs-extra">
      <Input
        allowClear
        size="small"
        className="page-shell-search"
        prefix={<SearchOutlined />}
        placeholder="Tìm số đơn, NCC, đơn khách"
        value={searchText}
        onChange={(event) => {
          setSearchText(event.target.value);
          if (!event.target.value) applySearch("");
        }}
        onPressEnter={() => applySearch(searchText)}
      />
      <RefreshButton loading={query.isFetching} onClick={() => query.refetch()} />
    </div>
  );

  const emptyText = keyword || filterTags.length
    ? "Không có đơn nào khớp bộ lọc"
    : tab === "MINE"
      ? "Phòng bạn không có đơn mua lẻ nào cần xử lý"
      : "Chưa có đơn mua lẻ";

  const actions = (
    <>
      <Button size="small" icon={<PlusOutlined />} onClick={() => setSalesOrderOpen(true)}>
        Tạo đơn đặt hàng (KD)
      </Button>
      <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => navigate("/commercial-purchases/retail/create")}>
        Tạo đơn mua lẻ
      </Button>
    </>
  );

  const batchBar = selectedRowKeys.length ? (
    <Space wrap size={6} className="lot-batch-bar">
      <Typography.Text>Đã chọn {selectedRowKeys.length} đơn</Typography.Text>
      <Button size="small" icon={<PrinterOutlined />} loading={printBatchMut.isPending} onClick={handlePrintBatch}>
        In
      </Button>
      <Button size="small" icon={<PrinterOutlined />} onClick={handlePrintPaymentRequests}>
        In phiếu đề nghị thanh toán
      </Button>
      <Button
        size="small"
        type="primary"
        loading={approveManyMut.isPending}
        onClick={() =>
          Modal.confirm({
            title: "Duyệt các đơn đã chọn",
            content: `Bạn có chắc muốn duyệt ${selectedRowKeys.length} đơn đã chọn không?`,
            okButtonProps: { size: "small" },
            cancelButtonProps: { size: "small" },
            onOk: async () => {
              const res = await approveManyMut.mutateAsync(selectedRowKeys as string[]);
              if (res.successIds.length > 0) setSelectedRowKeys([]);
            },
          })
        }
      >
        Duyệt hàng loạt
      </Button>
      <Button
        size="small"
        danger
        loading={cancelManyMut.isPending}
        onClick={() =>
          Modal.confirm({
            title: "Hủy các đơn đã chọn",
            content: `Bạn có chắc muốn hủy ${selectedRowKeys.length} đơn đã chọn không?`,
            okButtonProps: { size: "small", danger: true },
            cancelButtonProps: { size: "small" },
            onOk: async () => {
              const res = await cancelManyMut.mutateAsync(selectedRowKeys as string[]);
              if (res.successIds.length > 0) setSelectedRowKeys([]);
            },
          })
        }
      >
        Hủy hàng loạt
      </Button>
      <Button size="small" onClick={() => setSelectedRowKeys([])}>
        Bỏ chọn
      </Button>
    </Space>
  ) : (
    <LotQtyLegend labels={RETAIL_QTY_LABELS} />
  );

  const modals = (
    <>
      <SalesOrderCreateModal open={salesOrderOpen} onClose={() => setSalesOrderOpen(false)} />
      <PrintBatchModal open={printModalOpen} metrics={printMetrics} status={printStatus} onClose={() => setPrintModalOpen(false)} />
    </>
  );

  if (mobile) {
    return (
      <div className="page-shell">
        <Tabs size="small" activeKey={tab} items={tabItems} onChange={changeTab} />
        {salesTab ? (
          <SalesOrdersPendingPanel />
        ) : (
          <>
            <MobileActiveFilters items={filterTags} />
            {query.data && (items.length ? (
              <MobileList>
                {items.map((order) => {
                  const task = order.openTasks?.[0];
                  const action = task ? nextActionOf(order, task, "retail") : null;
                  return (
                    <MobileListItem
                      key={order.id}
                      title={<a onClick={() => open(order)}>{order.orderNo}</a>}
                      status={<RetailLifecycleTag value={order.lifecycle} />}
                      description={`${order.supplier.code} · ${dayjs(order.orderDate).format("DD/MM/YY")}${action ? ` · ${action.department}: ${task!.title}` : ""}`}
                      details={action ? <Button size="small" type="primary" onClick={() => navigate(action.path)}>{action.label}</Button> : undefined}
                    >
                      <MobileListValues
                        items={[
                          { label: "Đặt", value: formatQty(order.quantities.orderedQty) },
                          { label: "Còn nhập", value: formatQty(order.quantities.remainingToReceive) },
                          { label: "Còn nợ", value: `${formatMoney(order.payment?.outstandingAmount)} đ` },
                        ]}
                      />
                    </MobileListItem>
                  );
                })}
              </MobileList>
            ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />)}
            <MobileListToolbar
              openTool={mobileTool}
              onToolChange={setMobileTool}
              tools={[
                {
                  key: "search",
                  label: "Tìm đơn",
                  icon: <SearchOutlined />,
                  active: Boolean(keyword),
                  content: <Input.Search size="small" allowClear aria-label="Tìm đơn" value={searchText} onChange={(event) => setSearchText(event.target.value)} onSearch={(value) => { applySearch(value); setMobileTool(null); }} />,
                },
                { key: "supplier", label: "Lọc nhà cung cấp", icon: <ShopOutlined />, active: Boolean(supplierId), content: supplierFilter(() => setMobileTool(null)) },
                { key: "date", label: "Lọc ngày đặt", icon: <CalendarOutlined />, active: Boolean(dateFrom || dateTo), content: dateFilter(() => setMobileTool(null)) },
              ]}
              actions={<Button size="small" type="primary" icon={<PlusOutlined />} aria-label="Tạo đơn mua lẻ" onClick={() => navigate("/commercial-purchases/retail/create")} />}
              summary={mobileListSummary(query, query.data?.total ?? 0, filterTags.length > 0)}
              pagination={(query.data?.total ?? 0) > PAGE_SIZE ? <Pagination size="small" simple current={page} pageSize={PAGE_SIZE} total={query.data?.total ?? 0} onChange={setPage} /> : null}
            />
          </>
        )}
        {modals}
      </div>
    );
  }

  return (
    <div className="page-shell">
      <PageHeader title="Mua thương mại / Lẻ" actions={actions} />
      <div className="page-shell-tabs lot-tabs">
        <Tabs size="small" activeKey={tab} items={tabItems} onChange={changeTab} tabBarExtraContent={toolbar ? { right: toolbar } : undefined} />
      </div>
      {salesTab ? (
        <SalesOrdersPendingPanel />
      ) : (
        <>
          <FilterTags items={filterTags} />
          <CommonTable<RetailPurchaseListItem>
            tableKey="commercial-retail:list:v2"
            rowKey="id"
            loading={query.isLoading}
            columns={columns}
            columnTools={columnTools}
            dataSource={items}
            toolbar={batchBar}
            rowSelection={{ selectedRowKeys, onChange: setSelectedRowKeys, columnWidth: 32 }}
            rowClassName={(order) => {
              const task = order.openTasks?.[0];
              return task && waitText(task).late ? "lot-row-late" : "";
            }}
            onRow={(order) => ({ onDoubleClick: () => open(order) })}
            locale={{ emptyText }}
            pagination={{
              current: page,
              pageSize: PAGE_SIZE,
              total: query.data?.total ?? 0,
              showSizeChanger: false,
              showTotal: (total) => `${total} đơn`,
              onChange: setPage,
            }}
          />
        </>
      )}
      {modals}
    </div>
  );
}

/** Việc đang mở đầu tiên của đơn: bấm để làm ngay; dòng dưới là phòng phụ trách và thời gian chờ. */
function NextActionCell({ order, onGo, onApprove }: { order: RetailPurchaseListItem; onGo: (path: string) => void; onApprove: (order: RetailPurchaseListItem) => Promise<unknown> }) {
  const tasks = order.openTasks ?? [];
  if (!tasks.length) {
    return <span className="data-grid-sub">{order.lifecycle === "COMPLETED" || order.lifecycle === "CANCELLED" ? "—" : "Đang cập nhật…"}</span>;
  }
  const action = nextActionOf(order, tasks[0], "retail");
  const wait = waitText(tasks[0]);
  const others = tasks.slice(1).map((task) => nextActionOf(order, task, "retail"));
  return (
    <div className="data-grid-stack">
      <span className="lot-next-line">
        {tasks[0].stepKey === "approve" ? (
          // Duyệt đơn làm ngay trên danh sách, có hỏi lại cho chắc.
          <Popconfirm title={`Duyệt đơn ${order.orderNo}?`} okText="Duyệt" cancelText="Đóng" okButtonProps={{ size: "small" }} cancelButtonProps={{ size: "small" }} onConfirm={() => onApprove(order)}>
            <Button type="link" className="page-cell-link data-grid-clip">{action.label} →</Button>
          </Popconfirm>
        ) : (
          <Tooltip title={tasks[0].note ? `${tasks[0].title} — ${tasks[0].note}` : tasks[0].title}>
            <Button type="link" className="page-cell-link data-grid-clip" onClick={() => onGo(action.path)}>
              {action.label} →
            </Button>
          </Tooltip>
        )}
        {others.length ? (
          <Tooltip title={others.map((item) => `${item.department}: ${item.task.title}`).join("\n")}>
            <span className="lot-next-more">+{others.length}</span>
          </Tooltip>
        ) : null}
      </span>
      <span className={`data-grid-sub data-grid-clip${wait.late ? " lot-money-due" : ""}`}>
        {action.department} · {wait.text}
      </span>
    </div>
  );
}
