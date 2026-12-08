import React from "react";
import { Alert, Button, Checkbox, DatePicker, Dropdown, Empty, Input, Modal, Pagination, Segmented, Select, Space, Spin, Tag, Typography } from "antd";
import { DownOutlined, FileTextOutlined, PrinterOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import { openPdfInNewTab } from "../../../shared/lib/pdfTab";
import { notify } from "../../../shared/lib/notification";
import { extractApiError } from "../../../shared/lib/httpError";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileList, MobileListItem, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { OrderStatusTag } from "../../sales/ui/labels";
import { type ReprintChoice, useReprintGuard } from "../../sales/ui/ReprintGuard";
import type { SalesOrderStatus } from "../../sales/types";
import { SalesPrintTemplatesApi, type CustomerOrdersFilter, type PrintOrderRow } from "../api";
import { ORDER_KIND_LABELS, ORDER_PRINT_KINDS, type OrderPrintKind } from "../types";
import { PrintTemplatePicker } from "./PrintTemplatePicker";
import { cleanParams, SignModeActions } from "../../signing/SignModeActions";
import { type SignNow, useEnqueueOrders, useEnqueueSigning } from "../../signing/salesSigningApi";
import "../sales-print-templates.css";

const PAGE_SIZE = 20;
const DAY = "YYYY-MM-DD";
const money = (value: number) => Math.round(value).toLocaleString("vi-VN");

/**
 * In đơn đặt hàng của một khách theo tháng hoặc khoảng ngày: từng tờ đơn (tất cả hoặc các đơn đã tick),
 * hoặc bảng kê mỗi đơn một dòng. `mode="list"`: chỉ in bảng kê.
 */
export function CustomerOrdersPrintModal({
  customer,
  initialKinds,
  mode = "orders",
  sign = false,
  onClose,
}: {
  customer: { id: string; code?: string | null; name: string };
  initialKinds: OrderPrintKind[];
  mode?: "orders" | "list";
  /** In (KS): mỗi đơn (hoặc bảng kê) một bản ký số, đưa vào màn Ký số — chỉ đơn đã duyệt. */
  sign?: boolean;
  onClose: () => void;
}) {
  const mobile = useIsMobile();
  const listMode = mode === "list";
  const [kinds, setKinds] = React.useState<OrderPrintKind[]>(initialKinds);
  const [period, setPeriod] = React.useState<"month" | "range">("month");
  const [range, setRange] = React.useState<[Dayjs, Dayjs]>(() => [dayjs().startOf("month"), dayjs().endOf("month")]);
  const [keyword, setKeyword] = React.useState("");
  const [includeUnapproved, setIncludeUnapproved] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [templateId, setTemplateId] = React.useState<string>();
  const [listTemplateId, setListTemplateId] = React.useState<string>();
  /** Đơn đã tick, giữ qua các trang và các lần tìm; kèm thành tiền để cộng tổng. */
  const [selected, setSelected] = React.useState<Map<string, number>>(new Map());
  const [busy, setBusy] = React.useState<string | null>(null);
  const enqueueOrders = useEnqueueOrders();
  const enqueueDocument = useEnqueueSigning();
  const reprint = useReprintGuard();

  /** Đổi tập đơn (loại, kỳ, có kèm đơn chưa duyệt): bỏ các đơn đã tick để không in nhầm đơn đang không thấy. */
  const resetSet = () => {
    setPage(1);
    setSelected(new Map());
  };
  const filter: CustomerOrdersFilter = {
    customerPartyId: customer.id,
    kinds,
    dateFrom: range[0].format(DAY),
    dateTo: range[1].format(DAY),
    keyword: keyword || undefined,
    // Ký số chỉ áp cho đơn đã duyệt.
    includeUnapproved: sign ? false : includeUnapproved,
  };
  const orders = useQuery({
    queryKey: ["sales-print", "orders", filter, page],
    queryFn: () => SalesPrintTemplatesApi.orders({ ...filter, page, pageSize: PAGE_SIZE }),
    enabled: kinds.length > 0,
  });
  const data = kinds.length ? orders.data : undefined;
  const rows = data?.items ?? [];
  const total = data?.total ?? 0;
  const partSize = data?.partSize ?? 300;
  const parts = Math.ceil(total / partSize);
  // Đang tải tập mới thì chưa cho in: con số trên nút phải đúng với tập sẽ in.
  const ready = Boolean(data) && !orders.isFetching && !busy;
  const selectedAmount = [...selected.values()].reduce((sum, value) => sum + value, 0);
  const tooMany = selected.size > partSize;

  const toggle = (changed: PrintOrderRow[], checked: boolean) =>
    setSelected((current) => {
      const next = new Map(current);
      for (const row of changed) {
        if (checked) next.set(row.id, row.totalAmount);
        else next.delete(row.id);
      }
      return next;
    });

  const run = async (key: string, title: string, load: (choice?: ReprintChoice) => Promise<Blob>, keepOpen = false) => {
    setBusy(key);
    try {
      // Tờ đơn in giấy được ghi lại: đơn đã in / đã gửi khách thì hỏi lý do in lại (giữ hộp này mở để hiện câu hỏi).
      const printed = await reprint.run((choice) => openPdfInNewTab(() => load(choice), title));
      if (printed && !keepOpen) onClose();
    } catch (error) {
      notify.error(extractApiError(error).message || "Không in được");
    } finally {
      setBusy(null);
    }
  };
  const orderTemplate = kinds.length === 1 ? templateId : undefined;
  const printAll = (part?: number) =>
    run(
      "orders",
      part ? `phần ${part}/${parts}` : `${total} đơn đặt hàng`,
      (choice) => SalesPrintTemplatesApi.printOrders({ ...filter, part, templateId: orderTemplate, ...choice }),
      Boolean(part),
    );
  const printSelected = () =>
    run("orders", `${selected.size} đơn đặt hàng`, (choice) =>
      SalesPrintTemplatesApi.printOrders({ ...filter, ids: [...selected.keys()], templateId: orderTemplate, ...choice }),
    );
  const printList = () =>
    run("list", "bảng kê đơn đặt hàng", () => SalesPrintTemplatesApi.orderList({ ...filter, templateId: listMode ? listTemplateId : undefined }), !listMode);

  const signSubmit = async (signNow?: SignNow) => {
    if (listMode) {
      await enqueueDocument.mutateAsync({
        items: [
          {
            type: "ORDER_LIST",
            params: cleanParams({ customerPartyId: customer.id, dateFrom: filter.dateFrom, dateTo: filter.dateTo, kinds, templateId: listTemplateId, documentDate: dayjs().format(DAY) }),
          },
        ],
        signNow,
      });
    } else {
      await enqueueOrders.mutateAsync(
        cleanParams({ ...filter, ids: selected.size ? [...selected.keys()] : undefined, templateId: orderTemplate, signNow }) as Record<string, unknown>,
      );
    }
    onClose();
  };

  const kindTag = (row: PrintOrderRow) => <Tag style={{ marginInlineEnd: 0 }}>{ORDER_KIND_LABELS[row.printKind]}</Tag>;
  const status = (row: PrintOrderRow) => <OrderStatusTag status={row.status as SalesOrderStatus} />;
  const empty = (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={!kinds.length ? "Chọn ít nhất một loại đơn" : orders.isError ? "Chưa tải được danh sách đơn" : keyword ? "Không có đơn phù hợp" : "Không có đơn trong kỳ này"}
    />
  );

  const listButton = (
    <Button size="small" type={listMode ? "primary" : "default"} icon={<FileTextOutlined />} disabled={!ready || !total} loading={busy === "list"} onClick={() => void printList()}>
      In bảng kê
    </Button>
  );
  const allButton =
    parts > 1 ? (
      <Dropdown
        trigger={["click"]}
        disabled={!ready}
        menu={{
          items: Array.from({ length: parts }, (_, index) => ({
            key: String(index + 1),
            label: `Phần ${index + 1}: đơn ${index * partSize + 1}–${Math.min((index + 1) * partSize, total)}`,
          })),
          onClick: ({ key }) => void printAll(Number(key)),
        }}
      >
        <Button size="small" type={selected.size ? "default" : "primary"} icon={<PrinterOutlined />} loading={busy === "orders"} disabled={!ready}>
          In {total} đơn ({parts} phần) <DownOutlined />
        </Button>
      </Dropdown>
    ) : (
      <Button size="small" type={selected.size ? "default" : "primary"} icon={<PrinterOutlined />} loading={busy === "orders" && !selected.size} disabled={!ready || !total} onClick={() => void printAll()}>
        {keyword ? `In ${total} đơn tìm được` : `In tất cả ${total} đơn`}
      </Button>
    );

  return (
    <Modal
      open
      title={`${listMode ? "In bảng kê đơn đặt hàng" : "In đơn đặt hàng"}${sign ? " (KS)" : ""} · ${customer.code ?? customer.name}`}
      width={860}
      onCancel={onClose}
      destroyOnHidden
      footer={
        <div className="orders-print-footer">
          <div role="status">
            {data ? (
              <>
                {selected.size > 0 && (
                  <div>
                    Đã chọn <b>{selected.size}</b> đơn · <b>{money(selectedAmount)}</b>{" "}
                    <Button size="small" type="link" onClick={() => setSelected(new Map())}>Bỏ chọn</Button>
                  </div>
                )}
                <Typography.Text type="secondary">
                  {keyword ? "Tìm được" : "Trong kỳ"} {total} đơn · {money(data.totalAmount)}
                </Typography.Text>
              </>
            ) : null}
          </div>
          {sign ? (
            <Space direction="vertical" size={2} align="end">
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {listMode ? "Tạo 1 bảng kê ký số" : `Tạo ${selected.size || total} bản ký số (mỗi đơn một file)`}
              </Typography.Text>
              <SignModeActions
                onCancel={onClose}
                loading={enqueueOrders.isPending || enqueueDocument.isPending}
                disabled={!ready || !total || (!listMode && tooMany)}
                onSubmit={(signNow) => void signSubmit(signNow)}
              />
            </Space>
          ) : (
          <Space size={6} wrap>
            <Button size="small" onClick={onClose}>Đóng</Button>
            {listButton}
            {!listMode && allButton}
            {!listMode && selected.size > 0 && (
              <Button size="small" type="primary" icon={<PrinterOutlined />} loading={busy === "orders"} disabled={!ready || tooMany} onClick={() => void printSelected()}>
                In {selected.size} đơn đã chọn
              </Button>
            )}
          </Space>
          )}
        </div>
      }
    >
      <div className="orders-print-filters">
        <Select
          size="small"
          mode="multiple"
          aria-label="Loại đơn"
          placeholder="Chọn loại đơn"
          maxTagCount="responsive"
          value={kinds}
          options={ORDER_PRINT_KINDS.map((kind) => ({ value: kind, label: ORDER_KIND_LABELS[kind] }))}
          onChange={(value) => {
            setKinds(ORDER_PRINT_KINDS.filter((kind) => value.includes(kind)));
            resetSet();
          }}
        />
        <Space size={6} wrap>
          <Segmented
            size="small"
            value={period}
            options={[{ value: "month", label: "Tháng" }, { value: "range", label: "Khoảng ngày" }]}
            onChange={(value) => {
              setPeriod(value as "month" | "range");
              if (value === "month") {
                setRange([range[0].startOf("month"), range[0].endOf("month")]);
                resetSet();
              }
            }}
          />
          {period === "month" ? (
            <DatePicker size="small" picker="month" format="MM/YYYY" allowClear={false} aria-label="Tháng" value={range[0]} onChange={(value) => { if (value) { setRange([value.startOf("month"), value.endOf("month")]); resetSet(); } }} />
          ) : (
            <DatePicker.RangePicker size="small" format="DD/MM/YYYY" allowClear={false} value={range} onChange={(value) => { if (value?.[0] && value[1]) { setRange([value[0], value[1]]); resetSet(); } }} />
          )}
        </Space>
        <Input.Search size="small" allowClear aria-label="Tìm đơn" placeholder="Số đơn, biển số xe" onSearch={(value) => { setKeyword(value.trim()); setPage(1); }} />
        {!sign && (
          <Checkbox checked={includeUnapproved} onChange={(event) => { setIncludeUnapproved(event.target.checked); resetSet(); }}>
            Kèm đơn chưa duyệt{!includeUnapproved && data?.hiddenUnapproved ? ` (${data.hiddenUnapproved})` : ""}
          </Checkbox>
        )}
      </div>

      <div className="orders-print-template">
        <span>Mẫu in</span>
        {listMode ? (
          <PrintTemplatePicker key="ORDER_LIST" kind="ORDER_LIST" customer={customer} value={listTemplateId} onChange={setListTemplateId} />
        ) : kinds.length === 1 ? (
          <PrintTemplatePicker key={kinds[0]} kind={kinds[0]} customer={customer} value={templateId} onChange={setTemplateId} />
        ) : (
          <Typography.Text type="secondary">Mỗi loại đơn dùng mẫu đang áp dụng cho khách này</Typography.Text>
        )}
      </div>

      {includeUnapproved && <Alert type="warning" showIcon style={{ marginBottom: 8 }} message="Danh sách đang có cả đơn nháp và chờ duyệt. Kiểm tra cột trạng thái trước khi gửi khách." />}
      {tooMany && <Alert type="warning" showIcon style={{ marginBottom: 8 }} message={`Mỗi lần in tối đa ${partSize} đơn đã chọn. Dùng "In ${total} đơn" để in theo từng phần.`} />}
      {orders.isError && (
        <Alert type="error" showIcon style={{ marginBottom: 8 }} message={extractApiError(orders.error).message} action={<Button size="small" onClick={() => void orders.refetch()}>Thử lại</Button>} />
      )}

      {mobile ? (
        <Spin spinning={orders.isFetching}>
          <MobileList>
            {rows.map((row) => (
              <MobileListItem
                key={row.id}
                title={listMode ? row.orderNo : <Checkbox checked={selected.has(row.id)} onChange={(event) => toggle([row], event.target.checked)}>{row.orderNo}</Checkbox>}
                status={status(row)}
                description={<><span>{dayjs(row.orderDate).format("DD/MM/YYYY")}</span>{row.vehiclePlates.length > 0 && <span>{row.vehiclePlates.join(", ")}</span>}</>}
              >
                <MobileListValues items={[{ label: ORDER_KIND_LABELS[row.printKind], value: money(row.totalAmount) }]} />
              </MobileListItem>
            ))}
          </MobileList>
          {!rows.length && !orders.isFetching && empty}
          {total > PAGE_SIZE && <Pagination simple size="small" align="center" current={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />}
        </Spin>
      ) : (
        <CommonTable<PrintOrderRow>
          tableKey="sales-print-orders-v2"
          size="small"
          rowKey="id"
          loading={orders.isFetching}
          dataSource={rows}
          scroll={{ y: 320 }}
          locale={{ emptyText: empty }}
          pagination={{ current: page, pageSize: PAGE_SIZE, total, size: "small", showSizeChanger: false, showTotal: (count) => `${count} đơn`, onChange: setPage }}
          rowSelection={
            listMode
              ? undefined
              : {
                  selectedRowKeys: [...selected.keys()],
                  preserveSelectedRowKeys: true,
                  onSelect: (row, checked) => toggle([row], checked),
                  onSelectAll: (checked) => toggle(rows, checked),
                }
          }
          columns={[
            { title: "Số đơn", key: "orderNo", dataIndex: "orderNo", width: 205, ellipsis: true },
            { title: "Ngày", key: "orderDate", dataIndex: "orderDate", width: 92, render: (value: string) => dayjs(value).format("DD/MM/YYYY") },
            { title: "Loại đơn", key: "printKind", width: 112, render: (_, row) => kindTag(row) },
            { title: "Xe", key: "vehicles", width: 110, render: (_, row) => <span className="data-grid-clip" title={row.vehiclePlates.join(", ")}>{row.vehiclePlates.join(", ") || "—"}</span> },
            { title: "Trạng thái", key: "status", width: 120, render: (_, row) => status(row) },
            { title: "Thành tiền", key: "totalAmount", dataIndex: "totalAmount", width: 118, align: "right", render: (value: number) => money(value) },
          ]}
        />
      )}
      {reprint.modal}
    </Modal>
  );
}
