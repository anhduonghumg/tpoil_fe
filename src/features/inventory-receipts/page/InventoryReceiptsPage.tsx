import { useState } from "react";
import {
  Alert,
  Button,
  DatePicker,
  Dropdown,
  Empty,
  Form,
  Input,
  Modal,
  Pagination,
  Radio,
  Select,
  Skeleton,
  Space,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { MenuProps } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CheckOutlined,
  EyeOutlined,
  FilterOutlined,
  UnlockOutlined,
  MoreOutlined,
  SearchOutlined,
  StopOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import dayjs, { type Dayjs } from "dayjs";
import {
  FilterButton,
  FilterTags,
  RefreshButton,
} from "../../../shared/ui/TableFilter";
import type { ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { CommonTable, DateColumnFilter } from "../../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import "../../../shared/ui/data-grid.css";
import { ProductsApi } from "../../products/api";
import { SupplierLocationsApi } from "../../supplierLocations/api";
import {
  useConfirmInventoryReceipt,
  useInventoryReceipts,
  useReleaseIssueInventoryReceipt,
  useVoidInventoryReceipt,
} from "../hooks";
import type { GoodsReceiptIssueMode, InventoryReceipt, InventoryReceiptListQuery } from "../types";
import { ReceiptDetailModal } from "../ui/ReceiptDetailModal";
import { ReceiptAdjustmentQueuePanel } from "../ui/ReceiptAdjustmentQueuePanel";
import { receiptQuantityLabel, receiptWarehouseLabel } from "../receiptDisplay";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import "../inventory-receipts.css";

const { RangePicker } = DatePicker;

const formatQty = (value?: string | number | null) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(Number(value ?? 0));

const STATUS_META: Record<string, { label: string; color: string }> = {
  DRAFT: { label: "Chờ xác nhận", color: "gold" },
  CONFIRMED: { label: "Đã nhập kho", color: "green" },
  VOID: { label: "Đã đảo", color: "default" },
};


/*
 * Thanh trạng thái cùng kiểu màn Lệnh xuất kho: việc cần làm đứng trước, "Tất cả"
 * chốt hàng. Khác một điểm — bên xuất kho mặc định mở tab "Chờ kho xuất" vì đó là
 * hàng đợi việc, còn màn này là màn tra cứu phiếu nhập nên mặc định vẫn là "Tất cả",
 * đổi mặc định sẽ làm mất phiếu trước mắt người đang quen tra ở đây.
 */
const RECEIPT_STATUS_FILTERS = [
  { value: "DRAFT", label: "Chờ xác nhận" },
  { value: "CONFIRMED", label: "Đã nhập kho" },
  { value: "VOID", label: "Đã đảo" },
  { value: "ALL", label: "Tất cả" },
];

const SOURCE_META: Record<string, string> = {
  COMMERCIAL_LOT_WITHDRAWAL: "Rút lô mua hàng",
  PURCHASE_RECEIPT: "Nhập từ đơn mua",
};

function formatDateRange(range: [Dayjs, Dayjs] | null) {
  return {
    dateFrom: range?.[0]?.format("YYYY-MM-DD"),
    dateTo: range?.[1]?.format("YYYY-MM-DD"),
  };
}

export default function InventoryReceiptsPage() {
  const mobile = useIsMobile();
  const { can } = useCan();
  const canManage = can(PERMS.OPERATIONS_WAREHOUSE_MANAGE);
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState("");
  const [selectedReceipt, setSelectedReceipt] = useState<InventoryReceipt>();
  const requestedStatus = searchParams.get("status");
  const receiptStatus = RECEIPT_STATUS_FILTERS.some((item) => item.value === requestedStatus) ? requestedStatus! : "ALL";
  const setReceiptStatus = (value: string) => setSearchParams((current) => {
    const next = new URLSearchParams(current);
    if (value === "ALL") next.delete("status");
    else next.set("status", value);
    return next;
  }, { replace: true });
  const [receiptFilterOpen, setReceiptFilterOpen] = useState(false);
  const [receiptFilterForm] = Form.useForm<{
    warehouseId?: string;
    productId?: string;
    receiptDates?: [Dayjs, Dayjs] | null;
  }>();
  const [receiptDates, setReceiptDates] = useState<[Dayjs, Dayjs] | null>(null);
  const [queryState, setReceiptQuery] = useState<InventoryReceiptListQuery>({
    page: 1,
    limit: 20,
  });
  const receiptQuery = { ...queryState, status: receiptStatus === "ALL" ? undefined : receiptStatus };

  const warehousesQuery = useQuery({
    queryKey: ["inventory-receipts", "warehouses"],
    queryFn: () => SupplierLocationsApi.list({ isActive: true, page: 1, pageSize: 200 }),
    staleTime: 5 * 60_000,
  });
  const productsQuery = useQuery({
    queryKey: ["inventory-receipts", "products"],
    queryFn: () => ProductsApi.select(""),
    staleTime: 5 * 60_000,
  });
  const receipts = useInventoryReceipts(receiptQuery);
  // Đếm cho từng tab, và đếm theo đúng bộ lọc đang bật — nếu không, con số trên tab
  // sẽ không khớp với số dòng thấy trong bảng.
  const countScope = {
    page: 1,
    limit: 1,
    keyword: receiptQuery.keyword,
    warehouseId: receiptQuery.warehouseId,
    productId: receiptQuery.productId,
    dateFrom: receiptQuery.dateFrom,
    dateTo: receiptQuery.dateTo,
  };
  const draftCount = useInventoryReceipts({ ...countScope, status: "DRAFT" });
  const confirmedCount = useInventoryReceipts({ ...countScope, status: "CONFIRMED" });
  const voidCount = useInventoryReceipts({ ...countScope, status: "VOID" });
  const allCount = useInventoryReceipts(countScope);
  const confirmReceipt = useConfirmInventoryReceipt();
  const releaseIssue = useReleaseIssueInventoryReceipt();
  const voidReceipt = useVoidInventoryReceipt();
  /** Phiếu TERM đang chờ kho chọn trạng thái nhập tồn. */
  const [termConfirm, setTermConfirm] = useState<InventoryReceipt | null>(null);
  const [issueMode, setIssueMode] = useState<GoodsReceiptIssueMode>("SELL_AND_ISSUE");

  const warehouseOptions = (warehousesQuery.data?.items ?? []).map((item) => ({
    value: item.id,
    label: `${item.code} - ${item.name}`,
  }));
  const productOptions = (productsQuery.data ?? []).map((item) => ({
    value: item.id,
    label: `${item.code ?? ""} - ${item.name}`,
  }));

  const receiptColumns: ColumnsType<InventoryReceipt> = [
    {
      title: "Số phiếu",
      dataIndex: "receiptNo",
      // Số phiếu rút lô dài gần 40 ký tự nên cột này phải rộng nhất bảng.
      width: 300,
      render: (value, row) => (
        <Button size="small" type="link" className="inventory-receipt-link" onClick={() => setSelectedReceipt(row)}>
          <span className="data-grid-clip">{value}</span>
        </Button>
      ),
    },
    {
      title: "Ngày nhập",
      dataIndex: "receiptDate",
      width: 130,
      render: (value) => dayjs(value).format("DD/MM/YYYY HH:mm"),
    },
    {
      title: "Nguồn nhập",
      width: 180,
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-clip">{SOURCE_META[row.sourceType] ?? row.sourceType}</span>
          <span className="data-grid-clip data-grid-sub">{row.purchaseOrder?.orderNo ?? row.sourceNo ?? "—"}</span>
        </div>
      ),
    },
    {
      title: "Nhà cung cấp",
      width: 210,
      render: (_, row) => (
        <span className="data-grid-clip">{`${row.supplier.code ?? ""} - ${row.supplier.name}`}</span>
      ),
    },
    {
      title: "Kho nhận",
      key: "warehouse",
      width: 160,
      render: (_, row) => (
        <span className="data-grid-clip" title={receiptWarehouseLabel(row)}>{receiptWarehouseLabel(row)}</span>
      ),
    },
    {
      title: "Số lượng",
      dataIndex: "totalActualQty",
      align: "right",
      width: 120,
      render: formatQty,
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 125,
      render: (value, row) => {
        if (value === "CONFIRMED" && row.issueHeld) {
          return <Tag color="orange">Chờ mở xuất</Tag>;
        }
        const meta = STATUS_META[value] ?? { label: value, color: "default" };
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      /*
       * Gộp vào một nút "..." rộng 46px, đúng chuẩn cột tác vụ của .data-grid. Ba nút
       * bày sẵn ngốn 190px trong khi hầu hết phiếu đã ở trạng thái "Đã nhập kho" nên
       * chỉ còn mỗi cái mắt — 150px bỏ không trên mọi dòng.
       *
       * Popconfirm không lồng được vào menu nên bước xác nhận chuyển sang Modal.confirm;
       * xác nhận nhập kho là cộng thẳng vào tồn nên không được để bấm nhầm một phát ăn ngay.
       */
      title: "",
      key: "actions",
      width: 46,
      align: "center",
      fixed: "right",
      render: (_, row) => {
        const items: MenuProps["items"] = [
          {
            key: "view",
            icon: <EyeOutlined />,
            label: "Xem chi tiết",
            onClick: () => setSelectedReceipt(row),
          },
        ];

        if (row.status === "DRAFT" && canManage) {
          items.push(
            {
              key: "confirm",
              icon: <CheckOutlined />,
              label: "Xác nhận nhập kho",
              onClick: () => {
                // TERM: kho chọn hàng vào tồn được xuất ngay hay chờ mở xuất.
                if (row.purchaseOrder?.bizType === "TERM") {
                  setIssueMode("SELL_AND_ISSUE");
                  setTermConfirm(row);
                  return;
                }
                Modal.confirm({
                  title: "Xác nhận nhập kho",
                  content: row.pendingWithdrawal
                    ? `Xác nhận nhập toàn bộ phiếu rút ${row.receiptNo}: ${receiptQuantityLabel(row)} về ${receiptWarehouseLabel(row)}? Tồn kho sẽ được cộng ngay.`
                    : "Xác nhận đã nhận hàng thực tế? Tồn kho sẽ được cộng ngay.",
                  okText: "Xác nhận",
                  cancelText: "Đóng",
                  okButtonProps: { size: "small" },
                  cancelButtonProps: { size: "small" },
                  onOk: () => confirmReceipt.mutateAsync({ id: row.id, pendingWithdrawal: row.pendingWithdrawal }),
                });
              },
            },
            {
              key: "void",
              icon: <StopOutlined />,
              label: "Hủy đề nghị",
              danger: true,
              onClick: () =>
                Modal.confirm({
                  title: "Hủy đề nghị",
                  content: row.pendingWithdrawal ? `Hủy phiếu rút ${row.receiptNo}? Phiếu chưa nhập kho nên không thay đổi tồn.` : "Hủy đề nghị nhập hàng này?",
                  okText: "Hủy đề nghị",
                  cancelText: "Đóng",
                  okButtonProps: { danger: true, size: "small" },
                  cancelButtonProps: { size: "small" },
                  onOk: () => voidReceipt.mutateAsync({ id: row.id, pendingWithdrawal: row.pendingWithdrawal }),
                }),
            },
          );
        }

        if (row.status === "CONFIRMED" && row.issueHeld && canManage) {
          items.push({
            key: "release-issue",
            icon: <UnlockOutlined />,
            label: "Mở xuất",
            onClick: () =>
              Modal.confirm({
                title: `Mở xuất phiếu ${row.receiptNo}`,
                content:
                  "Hàng đã về thật? Toàn bộ hàng của phiếu sẽ chuyển sang được xuất kho; các đơn đã bán trên hàng này xuất được ngay.",
                okText: "Mở xuất",
                cancelText: "Đóng",
                onOk: () => releaseIssue.mutateAsync(row.id),
              }),
          });
        }

        return (
          <Dropdown menu={{ items }} trigger={["click"]} placement="bottomRight">
            <Button
              size="small"
              type="text"
              icon={<MoreOutlined />}
              aria-label={`Thao tác phiếu nhập ${row.receiptNo}`}
              loading={confirmReceipt.isPending || voidReceipt.isPending || releaseIssue.isPending}
            />
          </Dropdown>
        );
      },
    },
  ];


  const activeReceiptFilterCount = Number(Boolean(receiptQuery.warehouseId))
    + Number(Boolean(receiptQuery.productId))
    + Number(Boolean(receiptQuery.dateFrom || receiptQuery.dateTo));

  const applyReceiptFilters = (values: {
    warehouseId?: string;
    productId?: string;
    receiptDates?: [Dayjs, Dayjs] | null;
  }) => {
    const range = values.receiptDates ?? null;
    setReceiptDates(range);
    setReceiptQuery((current) => ({
      ...current,
      warehouseId: values.warehouseId,
      productId: values.productId,
      ...formatDateRange(range),
      page: 1,
    }));
    setReceiptFilterOpen(false);
    setActiveTool(null);
  };

  const clearReceiptFilters = () => {
    receiptFilterForm.resetFields();
    setReceiptDates(null);
    setReceiptQuery((current) => ({
      ...current,
      warehouseId: undefined,
      productId: undefined,
      dateFrom: undefined,
      dateTo: undefined,
      page: 1,
    }));
    setReceiptFilterOpen(false);
    setActiveTool(null);
  };


  const labelOf = (options: { value: string; label: string }[], id?: string) =>
    options.find((item) => item.value === id)?.label ?? id ?? "";

  const receiptFilterPanel = (
    <Form
      className="inventory-receipts-filter-panel"
      form={receiptFilterForm}
      layout="vertical"
      size="small"
      onFinish={applyReceiptFilters}
    >
      <Form.Item name="warehouseId" label="Kho nhận">
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="Chọn kho nhận"
          options={warehouseOptions}
        />
      </Form.Item>
      <Form.Item name="productId" label="Mặt hàng">
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="Chọn mặt hàng"
          options={productOptions}
        />
      </Form.Item>
      <Form.Item name="receiptDates" label="Ngày nhập">
        <RangePicker format="DD/MM/YYYY" style={{ width: "100%" }} />
      </Form.Item>
      <Space style={{ width: "100%", justifyContent: "flex-end" }}>
        <Button size="small" onClick={clearReceiptFilters}>Đặt lại</Button>
        <Button size="small" type="primary" htmlType="submit">Áp dụng</Button>
      </Space>
    </Form>
  );

  /** Điều kiện đang bật hiện thành thẻ gỡ được, cùng kiểu màn Lệnh xuất kho. */
  const receiptFilterTags: ActiveFilterTag[] = [
    receiptQuery.warehouseId
      ? {
          key: "warehouse",
          label: `Kho nhận: ${labelOf(warehouseOptions, receiptQuery.warehouseId)}`,
          onClear: () => {
            receiptFilterForm.setFieldValue("warehouseId", undefined);
            setReceiptQuery((current) => ({ ...current, warehouseId: undefined, page: 1 }));
          },
        }
      : null,
    receiptQuery.productId
      ? {
          key: "product",
          label: `Mặt hàng: ${labelOf(productOptions, receiptQuery.productId)}`,
          onClear: () => {
            receiptFilterForm.setFieldValue("productId", undefined);
            setReceiptQuery((current) => ({ ...current, productId: undefined, page: 1 }));
          },
        }
      : null,
    receiptDates
      ? {
          key: "dates",
          label: `Ngày nhập: ${receiptDates[0].format("DD/MM/YYYY")} – ${receiptDates[1].format("DD/MM/YYYY")}`,
          onClear: () => {
            receiptFilterForm.setFieldValue("receiptDates", null);
            setReceiptDates(null);
            setReceiptQuery((current) => ({
              ...current,
              dateFrom: undefined,
              dateTo: undefined,
              page: 1,
            }));
          },
        }
      : null,
  ].filter(Boolean) as ActiveFilterTag[];

  return (
    <div className="inventory-receipts-page">
      <ReceiptAdjustmentQueuePanel />
      {!mobile && <div className="inventory-receipts-heading">
        <Typography.Title level={4} style={{ margin: 0 }}>
          Nhập kho mua hàng
        </Typography.Title>
        <Typography.Text type="secondary">
          Theo dõi phiếu nhập từ đơn mua và các lần rút hàng lô.
        </Typography.Text>
      </div>}

      {/* Thẻ kho đã tách thành màn riêng bên Báo cáo kho, nên tab nội dung không còn
          lý do tồn tại: thanh trạng thái lên thẳng cấp một, ô tìm và hai nút dồn phải
          trên cùng hàng — đúng bố cục màn Lệnh xuất kho. */}
      {!mobile && <Tabs
        className="inventory-status-tabs"
        activeKey={receiptStatus}
        onChange={(value) => {
          setReceiptStatus(value);
          setReceiptQuery((current) => ({
            ...current,
            status: value === "ALL" ? undefined : value,
            page: 1,
          }));
        }}
        tabBarExtraContent={{
          right: (
            <Space size={6}>
              <Input.Search
                size="small"
                allowClear
                className="inventory-receipts-search"
                placeholder="Số phiếu, đơn mua, nhà cung cấp"
                onSearch={(keyword) =>
                  setReceiptQuery((current) => ({
                    ...current,
                    keyword: keyword || undefined,
                    page: 1,
                  }))
                }
              />
              <FilterButton
                count={activeReceiptFilterCount}
                open={receiptFilterOpen}
                onOpenChange={(open) => {
                  setReceiptFilterOpen(open);
                  if (open) {
                    receiptFilterForm.setFieldsValue({
                      warehouseId: receiptQuery.warehouseId,
                      productId: receiptQuery.productId,
                      receiptDates,
                    });
                  }
                }}
                content={receiptFilterPanel}
              />
              <RefreshButton
                loading={receipts.isFetching}
                onClick={() => receipts.refetch()}
              />
            </Space>
          ),
        }}
        items={RECEIPT_STATUS_FILTERS.map((item) => {
          const total =
            item.value === "DRAFT" ? draftCount.data?.total :
            item.value === "CONFIRMED" ? confirmedCount.data?.total :
            item.value === "VOID" ? voidCount.data?.total :
            allCount.data?.total;
          return { key: item.value, label: `${item.label} (${total ?? 0})` };
        })}
      />}

      {mobile ? <MobileActiveFilters items={[
        receiptQuery.keyword ? { key: "keyword", label: `Tìm: ${receiptQuery.keyword}`, onClear: () => { setSearchDraft(""); setReceiptQuery((current) => ({ ...current, keyword: undefined, page: 1 })); } } : null,
        receiptStatus !== "ALL" ? { key: "status", label: `Trạng thái: ${RECEIPT_STATUS_FILTERS.find((item) => item.value === receiptStatus)?.label ?? receiptStatus}`, onClear: () => { setReceiptStatus("ALL"); setReceiptQuery((current) => ({ ...current, status: undefined, page: 1 })); } } : null,
        ...receiptFilterTags,
      ]} /> : <FilterTags items={receiptFilterTags} />}
      {receipts.isError && <Alert type={receipts.data ? "warning" : "error"} showIcon message={receipts.data ? "Không làm mới được danh sách phiếu nhập." : "Không tải được danh sách phiếu nhập."} action={<Button size="small" onClick={() => receipts.refetch()}>Thử lại</Button>} />}

      {mobile ? !receipts.data && receipts.isPending ? <Skeleton active paragraph={{ rows: 4 }} /> : receipts.data ? receipts.data.items.length ? <MobileList>{receipts.data.items.map((row) => {
        const action = receiptColumns.find((column) => column.key === "actions") as any;
        const status = row.status === "CONFIRMED" && row.issueHeld ? { label: "Chờ mở xuất", color: "orange" } : STATUS_META[row.status] ?? { label: row.status, color: "default" };
        return <MobileListItem key={row.id} title={row.receiptNo} status={<Tag color={status.color}>{status.label}</Tag>}
          description={<><span>{dayjs(row.receiptDate).format("DD/MM/YYYY")} · {row.purchaseOrder?.orderNo || row.sourceNo || "—"}</span><span>{row.supplier.name} · {receiptWarehouseLabel(row)}</span></>}
          moreLabel={`Thao tác phiếu nhập ${row.receiptNo}`} detailsTitle={row.receiptNo} details={action?.render?.(undefined, row, 0)}>
          <MobileListValues items={row.lines.length ? row.lines.map((line) => ({ label: line.product.name, value: `${formatQty(line.actualQty)} ${line.product.uom}` })) : [{ label: "Số lượng thực nhập", value: formatQty(row.totalActualQty) }]} />
        </MobileListItem>;
      })}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có phiếu nhập" /> : null : <CommonTable<InventoryReceipt>
        tableKey="inventory-receipts"
        columnTools={{
          receiptDate: { label: "Ngày nhập", active: Boolean(receiptQuery.dateFrom || receiptQuery.dateTo), render: (close) => <DateColumnFilter from={receiptQuery.dateFrom} to={receiptQuery.dateTo} close={close} onApply={(from, to) => { const range: [Dayjs, Dayjs] | null = from && to ? [dayjs(from), dayjs(to)] : null; setReceiptDates(range); receiptFilterForm.setFieldValue("receiptDates", range); setReceiptQuery((current) => ({ ...current, dateFrom: from, dateTo: to, page: 1 })); }} /> },
          warehouse: { label: "Kho nhận", active: Boolean(receiptQuery.warehouseId), render: (close) => <div className="common-table-filter-fields"><Select size="small" aria-label="Kho nhận" showSearch allowClear optionFilterProp="label" placeholder="Chọn kho nhận" value={receiptQuery.warehouseId} options={warehouseOptions} style={{ width: 240 }} onChange={(value) => { receiptFilterForm.setFieldValue("warehouseId", value); setReceiptQuery((current) => ({ ...current, warehouseId: value, page: 1 })); close(); }} /></div> },
          status: { label: "Trạng thái", active: receiptStatus !== "ALL", render: (close) => <div className="common-table-filter-fields"><Select size="small" aria-label="Trạng thái" value={receiptStatus} options={RECEIPT_STATUS_FILTERS} style={{ width: 180 }} onChange={(value) => { setReceiptStatus(value); setReceiptQuery((current) => ({ ...current, status: value === "ALL" ? undefined : value, page: 1 })); close(); }} /></div> },
        }}
        className="data-grid"
        rowKey="id"
        size="small"
        bordered
        tableLayout="fixed"
        // Cột tác vụ ghim phải cần bề ngang tối thiểu, nếu không AntD không ghim được.
        scroll={{ x: 1150 }}
        loading={receipts.isLoading || receipts.isFetching}
        columns={receiptColumns}
        dataSource={receipts.data?.items ?? []}
        pagination={{
          current: receiptQuery.page,
          pageSize: receiptQuery.limit,
          total: receipts.data?.total ?? 0,
          showSizeChanger: true,
          showTotal: (total) => `${total} phiếu nhập`,
          onChange: (page, limit) => setReceiptQuery((current) => ({ ...current, page, limit })),
        }}
      />}

      {mobile && <MobileListToolbar openTool={activeTool} onToolChange={(tool) => { setActiveTool(tool); if (tool === "filter") receiptFilterForm.setFieldsValue({ warehouseId: receiptQuery.warehouseId, productId: receiptQuery.productId, receiptDates }); }}
        tools={[
          { key: "search", label: "Tìm phiếu nhập", icon: <SearchOutlined />, active: Boolean(receiptQuery.keyword), content: <Input.Search size="small" aria-label="Tìm phiếu nhập" allowClear placeholder="Số phiếu, đơn mua, nhà cung cấp" value={searchDraft} onChange={(event) => { setSearchDraft(event.target.value); if (!event.target.value) setReceiptQuery((current) => ({ ...current, keyword: undefined, page: 1 })); }} onSearch={(value) => { setReceiptQuery((current) => ({ ...current, keyword: value.trim() || undefined, page: 1 })); setActiveTool(null); }} /> },
          { key: "filter", label: "Lọc phiếu nhập", icon: <FilterOutlined />, active: Boolean(activeReceiptFilterCount || receiptStatus !== "ALL"), content: <Space direction="vertical" style={{ width: "100%" }}><Select size="small" aria-label="Trạng thái phiếu nhập" value={receiptStatus} options={RECEIPT_STATUS_FILTERS} style={{ width: "100%" }} onChange={(value) => { setReceiptStatus(value); setReceiptQuery((current) => ({ ...current, status: value === "ALL" ? undefined : value, page: 1 })); }} />{receiptFilterPanel}</Space> },
        ]}
        actions={<RefreshButton loading={receipts.isFetching} onClick={() => receipts.refetch()} />}
        summary={mobileListSummary(receipts, receipts.data?.total ?? 0, Boolean(receiptQuery.keyword || activeReceiptFilterCount || receiptStatus !== "ALL"))}
        pagination={(receipts.data?.total ?? 0) > receiptQuery.limit ? <Pagination size="small" simple current={receiptQuery.page} pageSize={receiptQuery.limit} total={receipts.data?.total ?? 0} disabled={receipts.isFetching} onChange={(page) => setReceiptQuery((current) => ({ ...current, page }))} /> : null} />}

      <Modal
        open={Boolean(termConfirm)}
        width={460}
        title={termConfirm ? `Xác nhận nhập kho ${termConfirm.receiptNo}` : ""}
        okText="Nhập kho"
        cancelText="Đóng"
        confirmLoading={confirmReceipt.isPending}
        onCancel={() => setTermConfirm(null)}
        onOk={async () => {
          if (!termConfirm) return;
          try {
            await confirmReceipt.mutateAsync({ id: termConfirm.id, issueMode });
            setTermConfirm(null);
          } catch {
            // Lỗi đã được báo ở hook.
          }
        }}
      >
        <Space direction="vertical" size={10} style={{ width: "100%" }}>
          <Typography.Text type="secondary">
            Hàng TERM vào tồn với {formatQty(termConfirm?.totalActualQty)} lít. Chọn trạng thái tồn:
          </Typography.Text>
          <Radio.Group value={issueMode} onChange={(event) => setIssueMode(event.target.value)}>
            <Space direction="vertical" size={8}>
              <Radio value="SELL_AND_ISSUE">
                <Typography.Text strong>Được bán + được xuất</Typography.Text>
                <div className="data-grid-sub">Hàng đã về bồn, kho xuất được ngay.</div>
              </Radio>
              <Radio value="SELL_ONLY">
                <Typography.Text strong>Được bán, chưa được xuất</Typography.Text>
                <div className="data-grid-sub">
                  Sale bán được, kế toán xuất hóa đơn được, kho chưa xuất. Bấm "Mở xuất" khi hàng về thật.
                </div>
              </Radio>
            </Space>
          </Radio.Group>
        </Space>
      </Modal>
      <ReceiptDetailModal
        receiptId={selectedReceipt?.pendingWithdrawal ? undefined : selectedReceipt?.id}
        pendingReceipt={selectedReceipt?.pendingWithdrawal ? selectedReceipt : undefined}
        onClose={() => setSelectedReceipt(undefined)}
      />
    </div>
  );
}
