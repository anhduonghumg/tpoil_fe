import React, { useState } from "react";
import { Alert, Button, Empty, Pagination, Select, Skeleton, Space, Tabs, Tag, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { FilterOutlined, SearchOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { EmployeeSelect } from "../../../shared/ui/EmployeeSelect";
import { FilterTags, RefreshButton } from "../../../shared/ui/TableFilter";
import type { ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { CommonTable, DateColumnFilter, TextColumnFilter } from "../../../shared/ui/CommonTable";
import type { CommonColumnTool } from "../../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import "../../../shared/ui/page-shell.css";
import "../sales.css";
import { useSalesPaymentPlans } from "../hooks";
import type { SalesPaymentPlanRow, SalesPaymentPlanStatus } from "../types";
import { formatMoney } from "../ui/labels";

const PAGE_SIZE = 20;

type PlanTab = "ALL" | SalesPaymentPlanStatus;

const TABS: Array<{ key: PlanTab; label: string }> = [
  { key: "ALL", label: "Tất cả" },
  { key: "OVERDUE", label: "Quá hạn" },
  { key: "DUE_SOON", label: "Sắp đến hạn" },
  { key: "UPCOMING", label: "Chưa đến hạn" },
  { key: "PAID", label: "Đã thu đủ" },
];

const STATUS_TAGS: Record<SalesPaymentPlanStatus, { label: string; color: string }> = {
  OVERDUE: { label: "Quá hạn", color: "red" },
  DUE_SOON: { label: "Sắp đến hạn", color: "orange" },
  UPCOMING: { label: "Chưa đến hạn", color: "blue" },
  PAID: { label: "Đã thu đủ", color: "green" },
};

const INVOICE_STATES: Record<SalesPaymentPlanRow["invoiceState"], string> = {
  NONE: "Chưa xuất HĐ",
  PARTIAL: "Xuất một phần",
  FULL: "Đã xuất đủ",
};

const INVOICE_MODES: Record<string, string> = {
  ON_CONFIRMATION: "Một hóa đơn cho cả lô",
  ON_WITHDRAWAL: "Theo tiến độ rút hàng",
};

const dateText = (value: string) => dayjs(value).format("DD/MM/YYYY");
const num = (value: unknown) => <span className="data-grid-num">{formatMoney(value as string)}</span>;

function dueText(row: SalesPaymentPlanRow) {
  if (row.status === "PAID") return "đã thu đủ";
  if (row.daysToDue < 0) return `quá ${-row.daysToDue} ngày`;
  return row.daysToDue === 0 ? "hôm nay" : `còn ${row.daysToDue} ngày`;
}

const installmentText = (row: SalesPaymentPlanRow) =>
  `${row.installmentNo}/${row.installmentCount}${row.percent ? ` · ${Number(row.percent)}%` : ""}`;

const StatusTag: React.FC<{ status: SalesPaymentPlanStatus }> = ({ status }) => (
  <Tag color={STATUS_TAGS[status].color}>{STATUS_TAGS[status].label}</Tag>
);

/**
 * Kế hoạch thanh toán của các đơn lô đã duyệt: mỗi đợt trong lịch là một dòng, kèm số đã xuất
 * hóa đơn và đã thu. Đợt vẫn hiện (và báo quá hạn) khi chưa xuất hóa đơn — màn Công nợ phải thu
 * chỉ có khoản đã ra hóa đơn. Màn này chỉ đọc: lịch sửa ở đơn bán, tiền ghi nhận ở Thu tiền.
 */
export default function SalesPaymentPlansPage() {
  const mobile = useIsMobile();
  const navigate = useNavigate();
  const [tab, setTab] = useState<PlanTab>("ALL");
  const [keyword, setKeyword] = useState<string>();
  const [customerPartyId, setCustomerPartyId] = useState<string>();
  const [accountingOwnerEmpId, setAccountingOwnerEmpId] = useState<string>();
  const [due, setDue] = useState<{ from?: string; to?: string }>({});
  const [page, setPage] = useState(1);
  const [activeTool, setActiveTool] = useState<string | null>(null);

  const query = useSalesPaymentPlans({
    status: tab === "ALL" ? undefined : tab,
    keyword,
    customerPartyId,
    accountingOwnerEmpId,
    dueFrom: due.from,
    dueTo: due.to,
    page,
    limit: PAGE_SIZE,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const totals = query.data?.totals;

  /** Mọi thay đổi điều kiện đều về trang 1. */
  const apply = (change: () => void) => {
    change();
    setPage(1);
  };
  const changeTab = (key: string) => apply(() => setTab(key as PlanTab));
  const openOrder = (row: SalesPaymentPlanRow) => navigate(`/sales/orders/${row.salesOrderId}`);

  // Ô chọn chỉ trả về id; mã khách trên thẻ điều kiện lấy từ dữ liệu đang hiện.
  const selectedCustomer = rows.find((row) => row.customer.id === customerPartyId)?.customer;
  const customerLabel = selectedCustomer?.code ?? selectedCustomer?.name;

  const filterTags = [
    keyword && { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => apply(() => setKeyword(undefined)) },
    customerPartyId && { key: "customer", label: `Khách: ${customerLabel ?? "đã chọn"}`, onClear: () => apply(() => setCustomerPartyId(undefined)) },
    (due.from || due.to) && {
      key: "due",
      label: `Hạn: ${due.from ? dateText(due.from) : "…"} → ${due.to ? dateText(due.to) : "…"}`,
      onClear: () => apply(() => setDue({})),
    },
    accountingOwnerEmpId && { key: "accountant", label: "Đang lọc theo kế toán phụ trách", onClear: () => apply(() => setAccountingOwnerEmpId(undefined)) },
  ].filter(Boolean) as ActiveFilterTag[];
  const resetFilters = () =>
    apply(() => {
      setKeyword(undefined);
      setCustomerPartyId(undefined);
      setAccountingOwnerEmpId(undefined);
      setDue({});
    });

  const tools: Record<string, CommonColumnTool> = {
    orderNo: {
      label: "Tìm số đơn hoặc khách",
      active: Boolean(keyword),
      render: (close) => <TextColumnFilter label="Số đơn, mã hoặc tên khách" value={keyword} onApply={(value) => apply(() => setKeyword(value))} close={close} />,
    },
    customer: {
      label: "Lọc khách hàng",
      active: Boolean(customerPartyId),
      render: (close) => (
        <PartySelect
          partyRole="CUSTOMER"
          size="small"
          displayMode="code"
          optionDisplayMode="code"
          allowClear
          value={customerPartyId}
          placeholder="Mọi khách hàng"
          onChange={(value) => {
            apply(() => setCustomerPartyId(value ?? undefined));
            close();
          }}
        />
      ),
    },
    dueDate: {
      label: "Lọc hạn thanh toán",
      active: Boolean(due.from || due.to),
      render: (close) => <DateColumnFilter from={due.from} to={due.to} onApply={(from, to) => apply(() => setDue({ from, to }))} close={close} />,
    },
    accountant: {
      label: "Lọc kế toán phụ trách",
      active: Boolean(accountingOwnerEmpId),
      render: (close) => (
        <EmployeeSelect departmentCode="TCKT"
          size="small"
          allowClear
          value={accountingOwnerEmpId}
          placeholder="Mọi kế toán"
          onChange={(value) => {
            apply(() => setAccountingOwnerEmpId(value ?? undefined));
            close();
          }}
        />
      ),
    },
  };

  const columns: ColumnsType<SalesPaymentPlanRow> = [
    {
      title: "Hạn thanh toán",
      key: "dueDate",
      width: 125,
      fixed: "left",
      render: (_, row) => (
        <span className="data-grid-stack">
          <span>{dateText(row.dueDate)}</span>
          <span className={`data-grid-sub${row.status === "OVERDUE" ? " sales-grid-danger" : ""}`}>{dueText(row)}</span>
        </span>
      ),
    },
    {
      title: "Khách hàng",
      key: "customer",
      width: 130,
      render: (_, row) => (
        <Tooltip title={row.customer.name}>
          <span className="data-grid-clip data-grid-strong">{row.customer.code ?? row.customer.name}</span>
        </Tooltip>
      ),
    },
    {
      title: "Đơn lô",
      key: "orderNo",
      width: 150,
      render: (_, row) => (
        <span className="data-grid-stack">
          <Button type="link" size="small" style={{ padding: 0, height: "auto" }} onClick={() => openOrder(row)}>
            {row.orderNo}
          </Button>
          <span className="data-grid-sub">{dateText(row.orderDate)}</span>
        </span>
      ),
    },
    { title: "Đợt", key: "installment", width: 90, render: (_, row) => installmentText(row) },
    { title: "Phải thu (gồm VAT)", key: "expected", dataIndex: "expectedAmount", width: 145, align: "right", render: num },
    {
      title: "Đã xuất HĐ",
      key: "invoiced",
      width: 135,
      align: "right",
      render: (_, row) => (
        <span className="data-grid-stack" style={{ alignItems: "flex-end" }}>
          {num(row.invoicedAmount)}
          <Tooltip title={row.lotInvoiceMode ? INVOICE_MODES[row.lotInvoiceMode] : undefined}>
            <span className="data-grid-sub">{INVOICE_STATES[row.invoiceState]}</span>
          </Tooltip>
        </span>
      ),
    },
    { title: "Đã thu", key: "collected", dataIndex: "collectedAmount", width: 125, align: "right", render: num },
    {
      title: "Còn phải thu",
      key: "remaining",
      dataIndex: "remainingAmount",
      width: 135,
      align: "right",
      render: (value) => <strong>{num(value)}</strong>,
    },
    { title: "Trạng thái", key: "status", width: 120, render: (_, row) => <StatusTag status={row.status} /> },
    {
      title: "Kế toán phụ trách",
      key: "accountant",
      width: 150,
      render: (_, row) => <span className="data-grid-clip">{row.accountant?.fullName ?? "Chưa gán"}</span>,
    },
  ];

  const summary = (
    <div className="receivables-summary">
      <div>
        <span>Phải thu (gồm VAT)</span>
        <strong>{formatMoney(totals?.expectedAmount)}</strong>
      </div>
      <div>
        <span>Đã thu</span>
        <strong>{formatMoney(totals?.collectedAmount)}</strong>
      </div>
      <div className="is-outstanding">
        <span>Còn phải thu</span>
        <strong>{formatMoney(totals?.remainingAmount)}</strong>
      </div>
    </div>
  );

  const empty = (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={filterTags.length ? "Không có đợt thanh toán phù hợp với bộ lọc." : "Chưa có đợt thanh toán trong mục này."}
    />
  );
  const tabLabel = (item: (typeof TABS)[number]) => `${item.label} (${query.data?.counts[item.key] ?? 0})`;
  const closeTool = () => setActiveTool(null);

  const mobileFilterPanel = (
    <div style={{ display: "grid", gap: 8 }}>
      <Typography.Text type="secondary">Khách hàng</Typography.Text>
      {tools.customer.render(closeTool)}
      <Typography.Text type="secondary">Kế toán phụ trách</Typography.Text>
      {tools.accountant.render(closeTool)}
      <Typography.Text type="secondary">Hạn thanh toán</Typography.Text>
      {tools.dueDate.render(closeTool)}
      <Button
        size="small"
        disabled={!filterTags.length}
        onClick={() => {
          resetFilters();
          closeTool();
        }}
      >
        Xóa tất cả bộ lọc
      </Button>
    </div>
  );

  const mobileRow = (row: SalesPaymentPlanRow) => (
    <MobileListItem
      key={row.id}
      title={row.customer.code ?? row.customer.name}
      status={<StatusTag status={row.status} />}
      description={
        <>
          <span>{row.orderNo}</span>
          <span>Đợt {installmentText(row)}</span>
          <span>
            {dateText(row.dueDate)} ({dueText(row)})
          </span>
        </>
      }
      moreLabel={`Chi tiết đợt thanh toán của ${row.orderNo}`}
      detailsTitle={row.orderNo}
      details={
        <dl>
          <div><dt>Khách hàng</dt><dd>{row.customer.name}</dd></div>
          <div><dt>Ngày đặt hàng</dt><dd>{dateText(row.orderDate)}</dd></div>
          <div><dt>Xuất hóa đơn</dt><dd>{row.lotInvoiceMode ? INVOICE_MODES[row.lotInvoiceMode] : "—"}</dd></div>
          <div><dt>Đã xuất HĐ</dt><dd>{formatMoney(row.invoicedAmount)} đ · {INVOICE_STATES[row.invoiceState]}</dd></div>
          <div><dt>Đã thu</dt><dd>{formatMoney(row.collectedAmount)} đ</dd></div>
          <div><dt>Kế toán phụ trách</dt><dd>{row.accountant?.fullName ?? "Chưa gán"}</dd></div>
          <Button size="small" onClick={() => openOrder(row)}>Mở đơn bán</Button>
        </dl>
      }
    >
      <MobileListValues
        items={[
          { label: "Phải thu (gồm VAT)", value: `${formatMoney(row.expectedAmount)} đ` },
          { label: "Còn phải thu", value: `${formatMoney(row.remainingAmount)} đ` },
        ]}
      />
    </MobileListItem>
  );

  return (
    <div className="page-shell sales-payment-plans-page">
      {mobile ? (
        <Select
          size="small"
          aria-label="Nhóm đợt thanh toán"
          value={tab}
          onChange={changeTab}
          options={TABS.map((item) => ({ value: item.key, label: tabLabel(item) }))}
        />
      ) : (
        <Tabs
          size="small"
          className="sales-status-tabs"
          activeKey={tab}
          onChange={changeTab}
          tabBarExtraContent={{
            right: (
              <Space>
                {/* Cùng điều kiện với phễu lọc ở cột Khách hàng; để ngoài vì là bộ lọc hay dùng nhất. */}
                <PartySelect
                  partyRole="CUSTOMER"
                  size="small"
                  displayMode="code"
                  optionDisplayMode="code"
                  allowClear
                  aria-label="Lọc theo khách hàng"
                  style={{ width: 190 }}
                  placeholder="Mọi khách hàng"
                  value={customerPartyId}
                  onChange={(value) => apply(() => setCustomerPartyId(value ?? undefined))}
                />
                <RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} />
                <Button size="small" type="primary" onClick={() => navigate("/sales/receipts")}>
                  Thu tiền & đối soát
                </Button>
              </Space>
            ),
          }}
          items={TABS.map((item) => ({ key: item.key, label: tabLabel(item) }))}
        />
      )}

      {mobile ? <MobileActiveFilters items={filterTags} /> : null}

      {query.isError ? (
        <Alert
          type={query.data ? "warning" : "error"}
          showIcon
          message={query.data ? "Chưa làm mới được; đang hiển thị dữ liệu lần trước." : "Không tải được kế hoạch thanh toán."}
          action={
            <Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : null}

      {!query.data && query.isPending ? (
        <Skeleton active paragraph={{ rows: 5 }} />
      ) : query.data ? (
        mobile ? (
          rows.length ? <MobileList>{rows.map(mobileRow)}</MobileList> : empty
        ) : (
          <>
            {summary}
            <CommonTable<SalesPaymentPlanRow>
              tableKey="sales-payment-plans"
              toolbar={
                filterTags.length ? (
                  <>
                    <FilterTags items={filterTags} />
                    <Button size="small" type="text" onClick={resetFilters}>
                      Xóa lọc
                    </Button>
                  </>
                ) : undefined
              }
              columnTools={tools}
              rowKey="id"
              size="small"
              bordered
              loading={query.isFetching}
              columns={columns}
              dataSource={rows}
              pagination={{
                current: page,
                pageSize: PAGE_SIZE,
                total,
                showSizeChanger: false,
                showTotal: (count) => `${count} đợt thanh toán`,
                onChange: setPage,
              }}
              locale={{ emptyText: empty }}
            />
          </>
        )
      ) : null}

      {mobile ? (
        <MobileListToolbar
          openTool={activeTool}
          onToolChange={setActiveTool}
          tools={[
            {
              key: "search",
              label: "Mở tìm kiếm",
              icon: <SearchOutlined />,
              active: Boolean(keyword),
              content: tools.orderNo.render(closeTool),
            },
            {
              key: "filter",
              label: "Mở bộ lọc",
              icon: <FilterOutlined />,
              active: Boolean(customerPartyId || accountingOwnerEmpId || due.from || due.to),
              content: mobileFilterPanel,
            },
          ]}
          actions={<RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} />}
          summary={mobileListSummary(query, total, Boolean(filterTags.length) || tab !== "ALL")}
          pagination={
            total > PAGE_SIZE ? (
              <Pagination
                size="small"
                simple
                current={page}
                pageSize={PAGE_SIZE}
                total={total}
                showSizeChanger={false}
                disabled={query.isFetching}
                onChange={setPage}
              />
            ) : null
          }
        />
      ) : null}
    </div>
  );
}
