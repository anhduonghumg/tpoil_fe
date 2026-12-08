import React, { useEffect, useMemo, useState } from "react";
import { Button, Dropdown, Select, Space, Tag, Tooltip } from "antd";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import type { ColumnsType } from "antd/es/table";
import type { MenuProps } from "antd";
import type { MoitSendStatus, PriceBulletinItemLite, PriceBulletinListItem, PriceBulletinListQuery, PriceBulletinStatus } from "../types";
import type { ActionKey } from "../../../shared/ui/CommonActionMenu";
import { CommonTable, DateColumnFilter, type CommonColumnTool } from "../../../shared/ui/CommonTable";
import { FilterTags, type ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { PriceBulletinsApi } from "../api";
import {
  CheckOutlined,
  CopyOutlined,
  EditOutlined,
  EllipsisOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  MailOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { PERMS } from "../../../shared/authz/perms";
import { useCan } from "../../../shared/authz/useCan";
import "../price-bulletins.css";

const statusTag = (s: PriceBulletinStatus) => {
  if (s === "PUBLISHED") return <Tag color="green">Đã phát hành</Tag>;
  if (s === "VOID") return <Tag color="red">Hủy bỏ</Tag>;
  return <Tag color="gold">Nháp</Tag>;
};

const pad = (n: number) => String(n).padStart(2, "0");
const fmtDate = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const fmtTime = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};
const fmtMoney = (n?: number | null) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("vi-VN"));

/** Mỗi dòng con của một bảng giá là một mặt hàng; giá từng vùng nằm ở cột vùng tương ứng. */
type ProductLine = { productId: string; name: string; code: string; prices: Map<string, number> };

/** Gom các mức giá (mặt hàng × vùng) thành dòng mặt hàng, giữ thứ tự xuất hiện. */
function productLines(items: PriceBulletinItemLite[] = []): ProductLine[] {
  const byProduct = new Map<string, ProductLine>();
  for (const it of items) {
    const line = byProduct.get(it.product.id) ?? { productId: it.product.id, name: it.product.name, code: it.product.code, prices: new Map() };
    line.prices.set(it.region.id, Number(it.price));
    byProduct.set(it.product.id, line);
  }
  return [...byProduct.values()];
}

/** Ô nhiều dòng: mọi cột dùng cùng thứ tự và chiều cao dòng để mặt hàng và giá thẳng hàng. */
function lineCells<T>(lines: T[], render: (line: T) => React.ReactNode) {
  if (!lines.length) return "—";
  return <div className="pb-line-cells">{lines.map((line, i) => <div className="pb-line-cell" key={i}>{render(line)}</div>)}</div>;
}

/** Lọc theo mặt hàng: chọn nhiều, danh sách đúng các mặt hàng được lên bảng giá. */
function ProductColumnFilter({ value, onApply, close }: { value?: string[]; onApply: (ids: string[]) => void; close: () => void }) {
  const products = useProductOptions();
  const [draft, setDraft] = useState<string[]>(value ?? []);
  useEffect(() => setDraft(value ?? []), [value]);
  return (
    <div className="common-table-filter-fields">
      <Select
        size="small"
        mode="multiple"
        allowClear
        showSearch
        optionFilterProp="label"
        placeholder="Chọn mặt hàng"
        aria-label="Lọc mặt hàng"
        style={{ width: 260 }}
        loading={products.isLoading}
        value={draft}
        onChange={setDraft}
        options={(products.data ?? []).map((p) => ({ value: p.id, label: p.code ? `${p.code} — ${p.name}` : p.name }))}
      />
      <Space>
        <Button size="small" type="primary" onClick={() => { onApply(draft); close(); }}>Áp dụng</Button>
        <Button size="small" onClick={() => { setDraft([]); onApply([]); close(); }}>Xóa lọc</Button>
      </Space>
    </div>
  );
}

const MOIT_STATUS_OPTIONS: { value: MoitSendStatus; label: string }[] = [
  { value: "SENT", label: "Đã gửi" },
  { value: "FAILED", label: "Gửi lỗi" },
  { value: "NOT_SENT", label: "Chưa gửi" },
];

/** Lọc theo trạng thái gửi Bộ: một lựa chọn, áp dụng ngay khi chọn. */
function MoitStatusColumnFilter({ value, onApply, close }: { value?: MoitSendStatus; onApply: (v?: MoitSendStatus) => void; close: () => void }) {
  return (
    <div className="common-table-filter-fields">
      <Select
        size="small"
        allowClear
        placeholder="Trạng thái gửi Bộ"
        aria-label="Lọc trạng thái gửi Bộ"
        style={{ width: 180 }}
        value={value}
        options={MOIT_STATUS_OPTIONS}
        onChange={(v) => { onApply(v); close(); }}
      />
    </div>
  );
}

const useProductOptions = () =>
  useQuery({ queryKey: ["priceBulletins", "products-select"], queryFn: PriceBulletinsApi.productsSelect, staleTime: 5 * 60_000 });

type ListFilters = Pick<PriceBulletinListQuery, "dateFrom" | "dateTo" | "productIds" | "moitStatus">;

export const PriceBulletinsTable: React.FC<{
  filters: ListFilters;
  onFilter: (next: ListFilters) => void;
  loading?: boolean;
  items: PriceBulletinListItem[];
  total: number;
  page: number;
  pageSize: number;
  onChangePage: (page: number, pageSize: number) => void;
  onAction: (id: string, action: ActionKey) => void;
}> = ({ filters, onFilter, loading, items, total, page, pageSize, onChangePage, onAction }) => {
  const { can } = useCan();
  const products = useProductOptions();
  const productIds = filters.productIds ?? [];

  const columnTools: Record<string, CommonColumnTool> = {
    effectiveFrom: {
      label: "Lọc ngày áp dụng",
      active: Boolean(filters.dateFrom || filters.dateTo),
      render: (close) => <DateColumnFilter from={filters.dateFrom} to={filters.dateTo} onApply={(dateFrom, dateTo) => onFilter({ ...filters, dateFrom, dateTo })} close={close} />,
    },
    products: {
      label: "Lọc mặt hàng",
      active: productIds.length > 0,
      render: (close) => <ProductColumnFilter value={productIds} onApply={(ids) => onFilter({ ...filters, productIds: ids.length ? ids : undefined })} close={close} />,
    },
    moit: {
      label: "Lọc trạng thái gửi Bộ",
      active: Boolean(filters.moitStatus),
      render: (close) => <MoitStatusColumnFilter value={filters.moitStatus} onApply={(moitStatus) => onFilter({ ...filters, moitStatus })} close={close} />,
    },
  };

  // Điều kiện đang bật hiện thành thẻ gỡ được phía trên bảng, để không ai lọc nhầm mà không biết.
  const fmtDay = (v?: string) => (v ? dayjs(v).format("DD/MM/YYYY") : "…");
  const productName = (id: string) => products.data?.find((p) => p.id === id)?.code ?? products.data?.find((p) => p.id === id)?.name ?? "…";
  const filterTags: ActiveFilterTag[] = [
    ...(filters.dateFrom || filters.dateTo
      ? [{ key: "date", label: `Áp dụng: ${fmtDay(filters.dateFrom)} – ${fmtDay(filters.dateTo)}`, onClear: () => onFilter({ ...filters, dateFrom: undefined, dateTo: undefined }) }]
      : []),
    ...(productIds.length
      ? [{ key: "products", label: `Mặt hàng: ${productIds.map(productName).join(", ")}`, onClear: () => onFilter({ ...filters, productIds: undefined }) }]
      : []),
    ...(filters.moitStatus
      ? [{ key: "moit", label: `Gửi Bộ: ${MOIT_STATUS_OPTIONS.find((o) => o.value === filters.moitStatus)?.label}`, onClear: () => onFilter({ ...filters, moitStatus: undefined }) }]
      : []),
  ];
  const toolbar = filterTags.length ? (
    <>
      <FilterTags items={filterTags} />
      <Button size="small" type="text" onClick={() => onFilter({ dateFrom: undefined, dateTo: undefined, productIds: undefined, moitStatus: undefined })}>Xóa lọc</Button>
    </>
  ) : undefined;
  const canSend = can(PERMS.PRICE_BULLETINS_UPDATE);

  const linesOf = useMemo(() => new Map(items.map((b) => [b.id, productLines(b.items)])), [items]);
  // Mỗi vùng một cột giá (như bản quyết định), lấy theo các vùng có trong trang đang xem.
  const regions = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const b of items) for (const it of b.items ?? []) map.set(it.region.id, it.region);
    return [...map.values()].sort((a, b) => a.code.localeCompare(b.code, "vi"));
  }, [items]);

  /** Cột "Gửi Bộ": đã gửi (giờ gửi) / gửi lỗi (rê chuột xem lỗi) / chưa gửi. Bấm để mở hộp gửi. */
  const renderMoit = (b: PriceBulletinListItem) => {
    if (b.status !== "PUBLISHED") return <span style={{ color: "#bbb" }}>—</span>;
    const last = b.emailLogs?.[0];
    // Lần bấm gần nhất lỗi (và mới hơn lần gửi được) thì báo lỗi, kể cả khi trước đó đã gửi được.
    const failed = last?.status === "FAILED" && (!b.moitEmailSentAt || new Date(last.createdAt) > new Date(b.moitEmailSentAt));
    const tag = failed ? (
      <Tooltip title={`${fmtTime(last!.createdAt)}: ${last!.error ?? "Gửi lỗi"}`}>
        <Tag color="red" style={{ marginInlineEnd: 0 }}>Gửi lỗi</Tag>
      </Tooltip>
    ) : b.moitEmailSentAt ? (
      <Tooltip title={`${fmtTime(b.moitEmailSentAt)}${b.moitEmailSentTo ? ` · tới ${b.moitEmailSentTo}` : ""}`}>
        <Tag color="green" style={{ marginInlineEnd: 0 }}>Đã gửi</Tag>
      </Tooltip>
    ) : (
      <Tag style={{ marginInlineEnd: 0 }}>Chưa gửi</Tag>
    );
    return canSend ? <span style={{ cursor: "pointer" }} onClick={() => onAction(b.id, "sendMoit")}>{tag}</span> : tag;
  };

  /** Menu "…" của một bảng giá. Mẫu in chỉ dựng cho bảng đã phát hành: nháp còn sửa giá. */
  const menuOf = (b: PriceBulletinListItem): MenuProps["items"] => {
    const published = b.status === "PUBLISHED";
    return [
      { key: "edit", icon: <EditOutlined />, label: "Sửa thông tin", disabled: b.status !== "DRAFT" },
      { key: "public", icon: <CheckOutlined />, label: "Phát hành", disabled: b.status !== "DRAFT" },
      { type: "divider" },
      // Sao chép đứng trước tải về: việc thật là dán thẳng ảnh vào Zalo gửi đại lý.
      { key: "copyNotice", icon: <CopyOutlined />, label: "Sao chép ảnh thông báo", disabled: !published },
      { key: "printNotice", icon: <FileImageOutlined />, label: "Tải ảnh thông báo (PNG)", disabled: !published },
      { key: "printDecision", icon: <FilePdfOutlined />, label: "Tải quyết định (PDF)", disabled: !published },
      ...(canSend ? [{ key: "sendMoit", icon: <MailOutlined />, label: "Gửi Bộ Công Thương (email)", disabled: !published }] : []),
      { type: "divider" },
      { key: "void", icon: <StopOutlined />, label: "Hủy bỏ", danger: true, disabled: b.status === "VOID" },
    ];
  };

  const columns: ColumnsType<PriceBulletinListItem> = [
    { title: "Số QĐ", key: "decisionNo", dataIndex: "decisionNo", width: 130, fixed: "left", ellipsis: true, render: (v) => v || "—" },
    { title: "Áp dụng từ", key: "effectiveFrom", dataIndex: "effectiveFrom", width: 96, align: "center", render: (v) => fmtDate(v) },
    { title: "Đến", key: "effectiveTo", dataIndex: "effectiveTo", width: 96, align: "center", render: (v) => fmtDate(v) },
    {
      title: "Mặt hàng",
      key: "products",
      width: 240,
      render: (_, b) => lineCells(linesOf.get(b.id) ?? [], (l) => <span title={`${l.code} — ${l.name}`}>{l.name}</span>),
    },
    ...regions.map<ColumnsType<PriceBulletinListItem>[number]>((r) => ({
      title: `Giá ${r.name}`,
      key: `price:${r.code}`,
      width: 110,
      align: "right",
      render: (_, b) => lineCells(linesOf.get(b.id) ?? [], (l) => <strong>{fmtMoney(l.prices.get(r.id))}</strong>),
    })),
    { title: "Trạng thái", key: "status", dataIndex: "status", width: 112, align: "center", render: (v) => statusTag(v) },
    { title: "Gửi Bộ", key: "moit", width: 88, align: "center", render: (_, b) => renderMoit(b) },
    {
      // Một nút "…" duy nhất (chuẩn cột tác vụ của .data-grid), các thao tác gom chung một menu.
      title: "",
      key: "actions",
      width: 46,
      align: "center",
      fixed: "right",
      render: (_, b) => (
        <Dropdown
          trigger={["click"]}
          placement="bottomRight"
          menu={{ items: menuOf(b), onClick: ({ key, domEvent }) => { domEvent.stopPropagation(); onAction(b.id, key as ActionKey); } }}
        >
          <Button size="small" type="text" icon={<EllipsisOutlined />} aria-label={`Thao tác bảng giá ${b.decisionNo ?? fmtDate(b.effectiveFrom)}`} onClick={(e) => e.stopPropagation()} />
        </Dropdown>
      ),
    },
  ];

  return (
    <CommonTable<PriceBulletinListItem>
      tableKey="price-bulletins"
      columnTools={columnTools}
      toolbar={toolbar}
      rowKey="id"
      size="small"
      bordered
      loading={loading}
      columns={columns}
      dataSource={items}
      locale={{ emptyText: filterTags.length ? "Không có bảng giá khớp bộ lọc" : "Chưa có bảng giá" }}
      pagination={{
        current: page,
        pageSize,
        total,
        showSizeChanger: true,
        pageSizeOptions: [20, 50, 100],
        showTotal: (n) => `${n} bảng giá`,
        onChange: onChangePage,
      }}
    />
  );
};
