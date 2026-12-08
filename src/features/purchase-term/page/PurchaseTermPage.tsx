import React, { useMemo, useState } from "react";
import {
  Button,
  DatePicker,
  Dropdown,
  Form,
  Input,
  message,
  Select,
  Space,
  Tabs,
  Tag,
  Tooltip,
} from "antd";
import type { MenuProps } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CheckOutlined,
  EyeOutlined,
  MoreOutlined,
  PlusOutlined,
  PrinterOutlined,
} from "@ant-design/icons";
import dayjs, { Dayjs } from "dayjs";
import { useNavigate, useSearchParams } from "react-router-dom";

import { PartySelect } from "../../../shared/ui/PartySelect";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { CommonTable } from "../../../shared/ui/CommonTable";
import {
  FilterButton,
  FilterTags,
  RefreshButton,
} from "../../../shared/ui/TableFilter";
import type { ActiveFilterTag } from "../../../shared/ui/TableFilter";
import "../ui/term-orders-list.css";

import type {
  PaymentMode,
  TermKeyDocs,
  TermListScope,
  TermPurchaseOrderListItem,
  TermPurchaseOrderListQuery,
} from "../types";
import { usePrintTermOrderDocuments, useTermPurchaseOrderList } from "../hooks";
import { openTermOrderDocumentsPrint } from "../lib/printTermOrderDocuments";
import { deptColor, deptLabel, LONG_OPEN_DAYS, relativeDue } from "../../workflow/lib";

const { RangePicker } = DatePicker;

type FilterValues = {
  paymentMode?: PaymentMode;
  supplierCustomerId?: string | null;
  dateRange?: [Dayjs, Dayjs] | null;
};

const SCOPES: { key: TermListScope; label: string }[] = [
  { key: "OPEN", label: "Đang chạy" },
  { key: "COMPLETED", label: "Hoàn tất" },
  { key: "CANCELLED", label: "Đã hủy" },
  { key: "ALL", label: "Tất cả" },
];
const parseScope = (v: string | null): TermListScope => SCOPES.find((x) => x.key === v?.toUpperCase())?.key ?? "OPEN";

/** 6 mục chính của bộ hồ sơ 17 mục: sáng khi đủ, xám khi chưa, gạch ngang khi không cần. */
const KEY_DOCS: { key: keyof TermKeyDocs; label: string; full: string; tab: string }[] = [
  { key: "payL1", label: "TT L1", full: "Thanh toán L1", tab: "payment" },
  { key: "delivery", label: "Giao nhận", full: "Giao nhận tại kho", tab: "ship" },
  { key: "invoiceL1", label: "HĐ L1", full: "Hóa đơn L1", tab: "payment" },
  { key: "pricing", label: "Bảng giá", full: "Bảng giá", tab: "pricing" },
  { key: "invoiceAdj", label: "HĐ đ/c", full: "Hóa đơn điều chỉnh", tab: "payment" },
  { key: "settlement", label: "Quyết toán", full: "Biên bản quyết toán", tab: "payment" },
];

const EMPTY = <span className="data-grid-empty">—</span>;

const STATUS_TEXT: Record<string, { text: string; color?: string }> = {
  COMPLETED: { text: "Hoàn tất", color: "green" },
  CANCELLED: { text: "Đã hủy", color: "red" },
};

const PAYMENT_MODE_OPTIONS: { value: PaymentMode; label: string }[] = [
  { value: "PREPAID", label: "Trả trước" },
  { value: "POSTPAID", label: "Trả sau" },
];

function money(value?: number | null) {
  if (value === null || value === undefined) return EMPTY;
  return (
    <span className="data-grid-num">
      {new Intl.NumberFormat("vi-VN").format(Math.round(Number(value)))}
    </span>
  );
}

function qty(value?: number | null) {
  if (value === null || value === undefined) return EMPTY;
  return (
    <span className="data-grid-num">
      {`${new Intl.NumberFormat("vi-VN").format(Number(value))} L`}
    </span>
  );
}

function dateText(value?: string | null) {
  return value ? dayjs(value).format("DD/MM/YYYY") : "—";
}

const vnd = (v: number) => new Intl.NumberFormat("vi-VN").format(Math.round(v));
const ty = (v: number) => `${(v / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ`;

/** Ô hai dòng theo chuẩn .data-grid: nội dung chính + dòng phụ mờ, cao bằng nhau. */
const stack = (main: React.ReactNode, sub: React.ReactNode) => (
  <div className="data-grid-stack">
    <span className="data-grid-clip">{main || "—"}</span>
    <span className="data-grid-clip data-grid-sub">{sub || "—"}</span>
  </div>
);

export default function TermPurchaseOrdersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [keyword, setKeyword] = useState<string>();
  const [filter, setFilter] = useState<FilterValues>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterForm] = Form.useForm<FilterValues>();
  const [activeTab, setActiveTab] = useState<TermListScope>(parseScope(searchParams.get("tab")));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const query = useMemo<TermPurchaseOrderListQuery>(
    () => ({
      keyword: keyword || undefined,
      scope: activeTab,
      paymentMode: filter.paymentMode,
      supplierCustomerId: filter.supplierCustomerId || undefined,
      fromDate: filter.dateRange?.[0]?.format("YYYY-MM-DD"),
      toDate: filter.dateRange?.[1]?.format("YYYY-MM-DD"),
      page,
      pageSize,
    }),
    [activeTab, filter, keyword, page, pageSize],
  );

  const listQuery = useTermPurchaseOrderList(query);
  const printDocuments = usePrintTermOrderDocuments();

  const rows = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const counts = listQuery.data?.counts;

  const printOrders = async (ids: string[]) => {
    if (!ids.length) {
      message.warning("Chọn ít nhất một đơn để in.");
      return;
    }

    const result = await printDocuments.mutateAsync({ ids, autoGenerate: true });

    if (result.skipped?.length) {
      message.warning(`Có ${result.skipped.length} đơn chưa đủ dữ liệu để in.`);
    }

    if (!result.items?.length) {
      message.warning("Không có đơn đặt hàng nào đủ dữ liệu để in.");
      return;
    }

    openTermOrderDocumentsPrint(result.items);
  };

  const open = (id: string, tab?: string) => navigate(`/purchase-terms/${id}${tab ? `?tab=${tab}` : ""}`);

  const columns: ColumnsType<TermPurchaseOrderListItem> = [
    {
      /* Mã + ngày đơn + số ngày đã mở: TERM thường xong ~3 tuần, quá thì nhắc nhẹ bằng màu cam. */
      title: "Hồ sơ",
      width: "12%",
      render: (_, row) => {
        const age = dayjs().startOf("day").diff(dayjs(row.orderDate).startOf("day"), "day");
        const running = row.status !== "COMPLETED" && row.status !== "CANCELLED";
        return (
          <div className="data-grid-stack">
            <Button type="link" className="page-cell-link" title={row.orderNo} onClick={() => open(row.id)}>
              <span className="data-grid-clip data-grid-strong">{row.orderNo}</span>
            </Button>
            <span className="data-grid-clip data-grid-sub">
              {dateText(row.orderDate)}
              {running ? <span className={age > LONG_OPEN_DAYS ? "term-list-late" : undefined}> · {age} ngày</span> : null}
            </span>
          </div>
        );
      },
    },
    {
      title: "NCC / hàng",
      width: "10%",
      render: (_, row) => stack(
        <span title={row.supplierName || undefined}>{row.supplierCode?.trim() || row.orderNo.match(/^TE\d+-(.+)$/i)?.[1]?.trim() || "—"}</span>,
        row.productSummary,
      ),
    },
    {
      title: "Lượng",
      dataIndex: "totalQty",
      width: "8%",
      align: "right",
      render: qty,
    },
    {
      /* Phải trả theo bảng giá mới nhất + thanh % ngân hàng đã chi. */
      title: "Đã trả NCC",
      width: "11%",
      render: (_, row) => {
        const payable = row.payable ?? null;
        const paid = row.netPaid ?? 0;
        if (!payable) return <span className="data-grid-sub">{paid ? ty(paid) : "Chưa có bảng giá"}</span>;
        const pct = Math.max(0, Math.min(100, Math.round((paid / payable) * 100)));
        return (
          <Tooltip title={`Đã chi ${vnd(paid)} / ${vnd(payable)} đ (${pct}%)`}>
            <div className="data-grid-stack">
              <span className="data-grid-clip data-grid-num">
                {paid ? ty(paid) : "Chưa chi"} <span className="term-list-muted">/ {ty(payable)}</span>
              </span>
              <span className="term-list-bar">
                <i style={{ width: `${pct}%` }} className={pct >= 100 ? "is-full" : undefined} />
              </span>
            </div>
          </Tooltip>
        );
      },
    },
    {
      title: "Bộ hồ sơ",
      key: "keyDocs",
      children: KEY_DOCS.map((doc) => ({
        title: <span className="term-list-doc-head">{doc.label}</span>,
        key: doc.key,
        width: "6%",
        align: "center" as const,
        render: (_: unknown, row: TermPurchaseOrderListItem) => {
          const item = row.keyDocs?.[doc.key];
          if (!item) return EMPTY;
          if (item.state === "na") {
            return (
              <Tooltip title={`${doc.full}: ${item.hint}`}>
                <span className="term-list-doc is-na">–</span>
              </Tooltip>
            );
          }
          return (
            <Tooltip title={`${doc.full} · ${item.state === "ok" ? "Đủ" : "Chưa"}: ${item.hint}`}>
              <button
                type="button"
                className={`term-list-doc ${item.state === "ok" ? "is-ok" : ""}`}
                aria-label={`${doc.full}: ${item.hint}`}
                onClick={() => open(row.id, doc.tab)}
              >
                <CheckOutlined />
              </button>
            </Tooltip>
          );
        },
      })),
    },
    {
      /* Đang chờ phòng nào, việc gì: lấy từ hộp việc. */
      title: "Đang chờ",
      width: "15%",
      render: (_, row) => {
        const closed = STATUS_TEXT[row.status];
        if (closed) return <Tag color={closed.color}>{closed.text}</Tag>;
        const tasks = row.waiting ?? [];
        if (!tasks.length) return EMPTY;
        const first = tasks[0];
        const due = relativeDue(first.expectedAt);
        return (
          <Tooltip title={tasks.map((t) => `${deptLabel(t.departmentKey)}: ${t.title}`).join(" · ")}>
            <div className="data-grid-stack">
              <span className="data-grid-clip">
                <span className="term-list-dept" style={{ background: deptColor(first.departmentKey) }} />
                {first.label}
                {tasks.length > 1 ? <span className="term-list-muted"> +{tasks.length - 1}</span> : null}
              </span>
              <span className={`data-grid-clip data-grid-sub ${due.tone === "late" ? "term-list-late" : ""}`}>
                {deptLabel(first.departmentKey)} · {due.text}
              </span>
            </div>
          </Tooltip>
        );
      },
    },
    {
      title: "",
      key: "actions",
      width: "3%",
      align: "center",
      render: (_, row) => {
        const items: MenuProps["items"] = [
          {
            key: "view",
            icon: <EyeOutlined />,
            label: "Xem chi tiết",
            onClick: () => navigate(`/purchase-terms/${row.id}`),
          },
          {
            key: "print",
            icon: <PrinterOutlined />,
            label: "In đơn đặt hàng",
            onClick: () => printOrders([row.id]),
          },
        ];
        return (
          <Dropdown menu={{ items }} trigger={["click"]} placement="bottomRight">
            <Button
              size="small"
              type="text"
              icon={<MoreOutlined />}
              aria-label={`Thao tác đơn ${row.orderNo}`}
            />
          </Dropdown>
        );
      },
    },
  ];

  const activeFilterCount =
    Number(Boolean(filter.paymentMode)) +
    Number(Boolean(filter.supplierCustomerId)) +
    Number(Boolean(filter.dateRange));

  const clearFilterField = (patch: Partial<FilterValues>) => {
    filterForm.setFieldsValue(patch as any);
    setFilter((current) => ({ ...current, ...patch }));
    setPage(1);
  };

  /* Tên NCC tra ngược từ dữ liệu đang hiện trên bảng: PartySelect chỉ trả về id. */
  const supplierLabel =
    rows.find((row) => row.supplierCustomerId === filter.supplierCustomerId)?.supplierName ??
    "đã chọn";

  const filterTags: ActiveFilterTag[] = [
    filter.supplierCustomerId
      ? {
          key: "supplier",
          label: `Nhà cung cấp: ${supplierLabel}`,
          onClear: () => clearFilterField({ supplierCustomerId: null }),
        }
      : null,
    filter.paymentMode
      ? {
          key: "paymentMode",
          label: `Thanh toán: ${
            PAYMENT_MODE_OPTIONS.find((o) => o.value === filter.paymentMode)?.label
          }`,
          onClear: () => clearFilterField({ paymentMode: undefined }),
        }
      : null,
    filter.dateRange
      ? {
          key: "dateRange",
          label: `Ngày đơn: ${filter.dateRange[0].format("DD/MM/YYYY")} – ${filter.dateRange[1].format("DD/MM/YYYY")}`,
          onClear: () => clearFilterField({ dateRange: null }),
        }
      : null,
  ].filter(Boolean) as ActiveFilterTag[];

  const filterPanel = (
    <Form
      className="page-shell-filter-panel"
      form={filterForm}
      layout="vertical"
      size="small"
      onFinish={(values) => {
        setFilter(values);
        setPage(1);
        setFilterOpen(false);
      }}
    >
      <Form.Item name="supplierCustomerId" label="Nhà cung cấp">
        <PartySelect partyRole="SUPPLIER" placeholder="Tất cả NCC" style={{ width: "100%" }} />
      </Form.Item>
      <Form.Item name="paymentMode" label="Hình thức thanh toán">
        <Select allowClear placeholder="Tất cả" options={PAYMENT_MODE_OPTIONS} />
      </Form.Item>
      <Form.Item name="dateRange" label="Khoảng ngày đơn">
        <RangePicker format="DD/MM/YYYY" style={{ width: "100%" }} />
      </Form.Item>
      <Space style={{ width: "100%", justifyContent: "flex-end" }}>
        <Button
          size="small"
          onClick={() => {
            filterForm.resetFields();
            setFilter({});
            setPage(1);
            setFilterOpen(false);
          }}
        >
          Đặt lại
        </Button>
        <Button size="small" type="primary" htmlType="submit">
          Áp dụng
        </Button>
      </Space>
    </Form>
  );

  return (
    <div className="page-shell">
      <PageHeader
        title="Mua kỳ hạn"
        actions={
          <Space size={6}>
            <Button
              size="small"
              icon={<PrinterOutlined />}
              disabled={!selectedRowKeys.length}
              loading={printDocuments.isPending}
              onClick={() => printOrders(selectedRowKeys.map(String))}
            >
              {selectedRowKeys.length
                ? `In đơn đặt hàng (${selectedRowKeys.length})`
                : "In đơn đặt hàng"}
            </Button>
            <Dropdown
              trigger={["click"]}
              placement="bottomRight"
              menu={{
                items: [
                  {
                    key: "estimate",
                    label: "Có bảng giá tạm tính (theo MOPS)",
                    onClick: () => navigate("/purchase-terms/create"),
                  },
                  {
                    key: "hai-linh",
                    label: "Đề nghị mua hàng – Hải Linh (giá bán lẻ − CK)",
                    onClick: () => navigate("/purchase-terms/create?ncc=HAILINH"),
                  },
                ],
              }}
            >
              <Button size="small" type="primary" icon={<PlusOutlined />}>
                Thêm đơn mua kỳ hạn
              </Button>
            </Dropdown>
          </Space>
        }
      />

      <Tabs
        className="page-shell-tabs"
        activeKey={activeTab}
        onChange={(key) => {
          setActiveTab(key as TermListScope);
          setSearchParams(key === "OPEN" ? {} : { tab: key.toLowerCase() });
          setPage(1);
          setSelectedRowKeys([]);
        }}
        items={SCOPES.map((scope) => ({
          key: scope.key,
          label: counts ? `${scope.label} (${counts[scope.key]})` : scope.label,
        }))}
        tabBarExtraContent={{
          right: (
            <Space size={6}>
              <Input.Search
                size="small"
                allowClear
                className="page-shell-search"
                placeholder="Mã đơn, NCC hoặc sản phẩm"
                onSearch={(value) => {
                  setKeyword(value.trim() || undefined);
                  setPage(1);
                }}
              />
              <FilterButton
                count={activeFilterCount}
                open={filterOpen}
                onOpenChange={(open) => {
                  setFilterOpen(open);
                  if (open) filterForm.setFieldsValue(filter);
                }}
                content={filterPanel}
              />
              <RefreshButton
                loading={listQuery.isFetching}
                onClick={() => listQuery.refetch()}
              />
            </Space>
          ),
        }}
      />

      <FilterTags items={filterTags} />

      <CommonTable<TermPurchaseOrderListItem>
        tableKey="purchase-term-orders"
        className="data-grid term-orders-grid"
        rowKey="id"
        size="small"
        bordered
        tableLayout="fixed"
        rowSelection={{
          selectedRowKeys,
          onChange: setSelectedRowKeys,
          preserveSelectedRowKeys: true,
          columnWidth: "3%",
        }}
        columns={columns}
        dataSource={rows}
        loading={listQuery.isLoading || listQuery.isFetching}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (value) => `${value} hồ sơ`,
          onChange: (nextPage, nextSize) => {
            setPage(nextPage);
            setPageSize(nextSize);
          },
        }}
      />
    </div>
  );
}
