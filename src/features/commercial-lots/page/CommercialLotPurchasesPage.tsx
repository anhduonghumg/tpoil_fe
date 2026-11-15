import React, { useMemo, useState } from "react";
import { Button, Empty, Input, Pagination, Popconfirm, Tabs, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CalendarOutlined, PlusOutlined, SearchOutlined, ShopOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CommonTable, DateColumnFilter, type CommonColumnTool } from "../../../shared/ui/CommonTable";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { FilterTags, RefreshButton, type ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import { useApproveCommercialLot, useCommercialLotList } from "../hooks";
import type { CommercialLotListQuery, CommercialLotPurchase } from "../types";
import { formatMoney, formatQty, LifecycleTag } from "../ui/labels";
import { LotQtyBar, LotQtyLegend, nextActionOf, waitText } from "../ui/lotDisplay";
import "../commercial-lots.css";

type TabKey = NonNullable<CommercialLotListQuery["lifecycle"]>;

/** Tab đầu là việc của phòng mình; "Tất cả" để cuối. */
const TABS: { key: TabKey; label: string }[] = [
  { key: "MINE", label: "Cần xử lý" },
  { key: "PENDING_APPROVAL", label: "Chờ duyệt" },
  { key: "PENDING_PAYMENT", label: "Chờ thanh toán" },
  { key: "PENDING_INVOICE", label: "Chờ hóa đơn" },
  { key: "WITHDRAW", label: "Rút lô" },
  { key: "COMPLETED", label: "Hoàn tất" },
  { key: "CANCELLED", label: "Đã hủy" },
  { key: "ALL", label: "Tất cả" },
];
const TAB_KEYS = new Set<string>(TABS.map((tab) => tab.key));

/** Đọc tab từ URL; giữ được link cũ (?lifecycle=…, ?lifecycleGroup=working). */
function tabFromUrl(params: URLSearchParams): TabKey {
  const value = params.get("tab") ?? params.get("lifecycle");
  if (value === "READY_TO_WITHDRAW" || value === "WITHDRAWING") return "WITHDRAW";
  if (value && TAB_KEYS.has(value)) return value as TabKey;
  return "MINE";
}

const PAGE_SIZE = 20;

export default function CommercialLotPurchasesPage() {
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = tabFromUrl(searchParams);
  const [searchText, setSearchText] = useState("");
  const [keyword, setKeyword] = useState("");
  const [supplierId, setSupplierId] = useState<string>();
  const [dateFrom, setDateFrom] = useState<string>();
  const [dateTo, setDateTo] = useState<string>();
  const [page, setPage] = useState(1);
  const [mobileTool, setMobileTool] = useState<string | null>(null);

  const query = useCommercialLotList({
    keyword: keyword.trim() || undefined,
    supplierCustomerId: supplierId,
    lifecycle: tab,
    dateFrom,
    dateTo,
    page,
    limit: PAGE_SIZE,
  });
  const approve = useApproveCommercialLot();
  const items = query.data?.items ?? [];
  const counts = query.data?.counts ?? {};
  const supplierCode = supplierId ? items.find((order) => order.supplier.id === supplierId)?.supplier.code : undefined;
  const open = (order: CommercialLotPurchase) => navigate(`/commercial-purchases/lots/${order.id}`);

  const changeTab = (key: string) => {
    setSearchParams(key === "MINE" ? {} : { tab: key });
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
    <DateColumnFilter
      from={dateFrom}
      to={dateTo}
      close={close}
      onApply={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }}
    />
  );
  const columnTools: Record<string, CommonColumnTool> = {
    supplier: { label: "Lọc nhà cung cấp", active: Boolean(supplierId), render: (close) => supplierFilter(close) },
    order: { label: "Lọc ngày đặt", active: Boolean(dateFrom || dateTo), render: dateFilter },
  };

  const columns = useMemo<ColumnsType<CommercialLotPurchase>>(
    () => [
      {
        title: "Số đơn",
        key: "order",
        width: 168,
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
        width: 112,
        render: (_, order) => (
          <div className="data-grid-stack">
            <Tooltip title={order.supplier.name}>
              <span className="data-grid-clip data-grid-strong">{order.supplier.code}</span>
            </Tooltip>
            <Tooltip title={order.contract?.code}>
              <span className="data-grid-sub data-grid-clip">{order.contract?.code ?? "Chưa có HĐ mua"}</span>
            </Tooltip>
          </div>
        ),
      },
      {
        title: "Hàng",
        key: "product",
        width: 96,
        render: (_, order) => {
          const codes = [...new Set(order.lines.map((line) => line.product?.code).filter(Boolean))].join(", ");
          const names = [...new Set(order.lines.map((line) => line.product?.name).filter(Boolean))].join(", ");
          return (
            <div className="data-grid-stack">
              <Tooltip title={names}>
                <span className="data-grid-clip">{codes || "-"}</span>
              </Tooltip>
              <span className="data-grid-sub">Mã rút {order.releaseCode ?? "-"}</span>
            </div>
          );
        },
      },
      {
        title: "Lượng",
        key: "qty",
        width: 196,
        render: (_, order) => (
          <div className="lot-qty-cell">
            <div className="lot-qty-cell-head">
              <span className="data-grid-num data-grid-strong">{formatQty(order.quantities.orderedQty)}</span>
              <span className="data-grid-sub">
                {order.quantities.remainingToWithdraw > 0 ? `còn rút ${formatQty(order.quantities.remainingToWithdraw)}` : "đã rút hết"}
              </span>
            </div>
            <LotQtyBar quantities={order.quantities} />
          </div>
        ),
      },
      {
        title: "Tiền",
        key: "money",
        width: 132,
        align: "right",
        render: (_, order) => {
          const { payableAmount, outstandingAmount, unappliedPrepaidAmount } = order.payment;
          return (
            <div className="data-grid-stack">
              <span className="data-grid-num">{formatMoney(payableAmount)}</span>
              {outstandingAmount > 0 ? (
                <span className="data-grid-sub lot-money-due">còn nợ {formatMoney(outstandingAmount)}</span>
              ) : unappliedPrepaidAmount > 0 ? (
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
        render: (_, order) => <LifecycleTag value={order.lifecycle} />,
      },
      {
        title: "Việc tiếp theo",
        key: "next",
        width: 214,
        render: (_, order) => (
          <NextActionCell order={order} onGo={navigate} onApprove={(target) => approve.mutateAsync(target.id)} />
        ),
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

  const toolbar = (
    <div className="lot-tabs-extra">
      <Input
        allowClear
        size="small"
        className="page-shell-search"
        prefix={<SearchOutlined />}
        placeholder="Tìm số đơn, mã NCC, mã hàng"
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
      ? "Phòng bạn không có đơn lô nào cần xử lý"
      : "Chưa có đơn mua lô";

  const createButton = (
    <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => navigate("/commercial-purchases/lots/create")}>
      Tạo đơn mua lô
    </Button>
  );

  if (mobile) {
    return (
      <div className="page-shell">
        <Tabs size="small" activeKey={tab} items={tabItems} onChange={changeTab} />
        <MobileActiveFilters items={filterTags} />
        {query.data && (items.length ? (
          <MobileList>
            {items.map((order) => {
              const task = order.openTasks?.[0];
              const action = task ? nextActionOf(order, task) : null;
              return (
                <MobileListItem
                  key={order.id}
                  title={<a onClick={() => open(order)}>{order.orderNo}</a>}
                  status={<LifecycleTag value={order.lifecycle} />}
                  description={`${order.supplier.code} · ${dayjs(order.orderDate).format("DD/MM/YY")}${action ? ` · ${action.department}: ${task!.title}` : ""}`}
                  details={action ? <Button size="small" type="primary" onClick={() => navigate(action.path)}>{action.label}</Button> : undefined}
                >
                  <MobileListValues
                    items={[
                      { label: "Đặt", value: formatQty(order.quantities.orderedQty) },
                      { label: "Còn rút", value: formatQty(order.quantities.remainingToWithdraw) },
                      { label: "Còn nợ", value: `${formatMoney(order.payment.outstandingAmount)} đ` },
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
          actions={<Button size="small" type="primary" icon={<PlusOutlined />} aria-label="Tạo đơn mua lô" onClick={() => navigate("/commercial-purchases/lots/create")} />}
          summary={mobileListSummary(query, query.data?.total ?? 0, filterTags.length > 0)}
          pagination={(query.data?.total ?? 0) > PAGE_SIZE ? <Pagination size="small" simple current={page} pageSize={PAGE_SIZE} total={query.data?.total ?? 0} onChange={setPage} /> : null}
        />
      </div>
    );
  }

  return (
    <div className="page-shell">
      <PageHeader title="Mua thương mại / Lô" actions={createButton} />
      <div className="page-shell-tabs lot-tabs">
        <Tabs size="small" activeKey={tab} items={tabItems} onChange={changeTab} tabBarExtraContent={{ right: toolbar }} />
      </div>
      <FilterTags items={filterTags} />
      <CommonTable<CommercialLotPurchase>
        tableKey="commercial-lots:list:v2"
        rowKey="id"
        loading={query.isLoading}
        columns={columns}
        columnTools={columnTools}
        dataSource={items}
        toolbar={<LotQtyLegend />}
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
    </div>
  );
}

/** Việc đang mở đầu tiên của đơn: bấm để làm ngay; dòng dưới là phòng phụ trách và thời gian chờ. */
function NextActionCell({ order, onGo, onApprove }: { order: CommercialLotPurchase; onGo: (path: string) => void; onApprove: (order: CommercialLotPurchase) => Promise<unknown> }) {
  const tasks = order.openTasks ?? [];
  if (!tasks.length) {
    return <span className="data-grid-sub">{order.lifecycle === "COMPLETED" || order.lifecycle === "CANCELLED" ? "—" : "Đang cập nhật…"}</span>;
  }
  const action = nextActionOf(order, tasks[0]);
  const wait = waitText(tasks[0]);
  const others = tasks.slice(1).map((task) => nextActionOf(order, task));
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
