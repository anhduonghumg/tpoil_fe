import { ArchiveLocation } from "../../../shared/ui/ArchiveLocation";
import React, { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  ConfigProvider,
  Descriptions,
  Dropdown,
  Empty,
  Input,
  Modal,
  Skeleton,
  Space,
  Steps,
  Table,
  Tabs,
  Tag,
  Timeline,
  Tooltip,
  Typography,
} from "antd";
import type { MenuProps, StepsProps } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  ArrowLeftOutlined,
  DeleteOutlined,
  EditOutlined,
  HomeOutlined,
  MoreOutlined,
  PrinterOutlined,
  ProfileOutlined,
  ReloadOutlined,
  RollbackOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  ShoppingCartOutlined,
  StopOutlined,
  SwapOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate, useParams } from "react-router-dom";
import { openPdfInNewTab } from "../../../shared/lib/pdfTab";
import { extractApiError } from "../../../shared/lib/httpError";
import { notify } from "../../../shared/lib/notification";
import { fetchPdf, useReprintGuard } from "../ui/ReprintGuard";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { confirmDialog } from "../../../shared/lib/confirm";
import {
  useCancelSalesOrder,
  useDeleteSalesOrder,
  useRecallSalesOrder,
  useReserveSalesOrder,
  useSalesApprovals,
  useSalesOrderAdjustments,
  useSalesOrderChecks,
  useSalesOrderDetail,
  useSalesReconciliation,
  useSubmitSalesOrder,
} from "../hooks";
import type { SalesApprovalRequest, SalesOrder, SalesOrderLine } from "../types";
import { InternalSalesOrderModal } from "../ui/InternalSalesOrderModal";
import { InvoicePanel } from "../ui/InvoicePanel";
import { ProfitabilityPanel } from "../ui/ProfitabilityPanel";
import { ReconciliationPanel } from "../ui/ReconciliationPanel";
import { SalesOrderAdjustmentsPanel } from "../ui/SalesOrderAdjustmentsPanel";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import "../sales.css";
import "./sales-order-detail.css";
import { CustomerPrintModal } from "../../sales-print-templates/ui/CustomerPrintModal";
import { DocumentSigningModal } from "../../../shared/ui/document-signing/DocumentSigningModal";
import {
  ApprovalStatusTag,
  ApprovalTypeTag,
  formatMoney,
  formatQty,
  lineNetAmount,
  OrderKindTag,
  OrderStatusTag,
} from "../ui/labels";
import { OrderHoldTags } from "../ui/HoldReallocationsPanel";

/** Đơn còn sửa/xóa được khi chưa gửi duyệt hoặc vừa bị từ chối. */
const EDITABLE_STATUSES = new Set(["DRAFT", "REJECTED"]);
const RESERVABLE_STATUSES = new Set(["CONFIRMED", "AWAITING_STOCK", "PARTIALLY_RESERVED"]);
/** Khớp danh sách phía backend; WAREHOUSE_PROCESSING chỉ hủy được khi chưa xuất thực tế. */
const CANCELLABLE_STATUSES = new Set([
  "DRAFT",
  "PENDING_REVIEW",
  "REJECTED",
  "CONFIRMED",
  "AWAITING_STOCK",
  "PARTIALLY_RESERVED",
  "RESERVED",
  "WAREHOUSE_PROCESSING",
]);

const formatDateTime = (value?: string | null) =>
  value ? dayjs(value).format("DD/MM/YYYY HH:mm") : "—";

function SideTitle({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <span className="so-side-title">
      <span className="so-side-icon">{icon}</span>
      {text}
    </span>
  );
}

/** Tab kèm số đếm nhỏ phía sau, như các hệ thống ERP hay dùng. */
function TabLabel({ text, count }: { text: string; count?: number }) {
  return (
    <span>
      {text}
      {count ? <span className="so-tab-count">{count}</span> : null}
    </span>
  );
}

/**
 * Tiến trình của đơn theo bốn chặng. Trạng thái từng chặng lấy từ `workflow` do backend
 * tổng hợp, không tự suy từ dòng đơn — để màn hình không nói khác danh sách đơn.
 */
function orderProgress(order: SalesOrder): StepsProps["items"] {
  const flow = order.workflow;
  const cancelled = order.status === "CANCELLED";
  const approval: NonNullable<StepsProps["items"]>[number] =
    order.status === "REJECTED"
      ? { title: "Kiểm duyệt", status: "error", description: "Bị từ chối" }
      : order.approvedAt
        ? { title: "Kiểm duyệt", status: "finish", description: dayjs(order.approvedAt).format("DD/MM HH:mm") }
        : order.status === "PENDING_REVIEW"
          ? { title: "Kiểm duyệt", status: "process", description: "Đang chờ duyệt" }
          : { title: "Kiểm duyệt", status: "wait" };

  const qtyText = (done?: string, all?: string) =>
    all && Number(all) > 0 ? `${formatQty(done ?? 0)} / ${formatQty(all)}` : undefined;

  const warehouse = flow?.warehouse ?? "NOT_STARTED";
  const invoicing = flow?.invoicing ?? "NOT_INVOICED";

  const items: NonNullable<StepsProps["items"]> = [
    { title: "Tạo đơn", status: "finish", description: dayjs(order.orderDate).format("DD/MM/YYYY") },
    approval,
    {
      title: "Xuất kho",
      status:
        warehouse === "ISSUED"
          ? "finish"
          : warehouse === "NOT_STARTED" || warehouse === "CANCELLED"
            ? "wait"
            : "process",
      description: warehouse === "NOT_STARTED" ? undefined : qtyText(flow?.issuedQty, flow?.totalQty),
    },
    {
      title: "Hóa đơn",
      status:
        invoicing === "INVOICED"
          ? "finish"
          : invoicing === "ISSUE_FAILED"
            ? "error"
            : invoicing === "NOT_INVOICED" || invoicing === "CANCELLED"
              ? "wait"
              : "process",
      description:
        invoicing === "DRAFT"
          ? "Có hóa đơn nháp"
          : invoicing === "ISSUE_FAILED"
            ? "Phát hành lỗi"
            : invoicing === "NOT_INVOICED"
              ? undefined
              : qtyText(flow?.invoicedQty, flow?.totalQty),
    },
  ];
  // Đơn hủy dừng ở chặng đang dở: đánh dấu đỏ chặng đầu tiên chưa xong.
  if (cancelled) {
    const stopAt = items.findIndex((item) => item.status !== "finish");
    if (stopAt >= 0) items[stopAt] = { ...items[stopAt], status: "error", description: "Đã hủy" };
  }
  return items;
}

export default function SalesOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { can } = useCan();
  const mobile = useIsMobile();
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [signingOpen, setSigningOpen] = useState(false);
  const [deliveryPrintOpen, setDeliveryPrintOpen] = useState(false);
  const reprint = useReprintGuard();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [activeTab, setActiveTab] = useState("lines");

  const orderQuery = useSalesOrderDetail(id);
  const order = orderQuery.data;
  const isEditable = Boolean(order && EDITABLE_STATUSES.has(order.status));

  const checksQuery = useSalesOrderChecks(id, isEditable);
  const approvalsQuery = useSalesApprovals(id ? { salesOrderId: id, limit: 50 } : {});
  // Dùng chung cache với các panel bên dưới — chỉ để đếm trên tab, không gọi thêm API.
  const adjustmentsQuery = useSalesOrderAdjustments(id);
  const reconciliationQuery = useSalesReconciliation({ salesOrderId: id });

  const submitMutation = useSubmitSalesOrder(id);
  const recallMutation = useRecallSalesOrder(id);
  const reserveMutation = useReserveSalesOrder(id);
  const cancelMutation = useCancelSalesOrder(id);
  const deleteMutation = useDeleteSalesOrder();

  const total = useMemo(
    () => (order?.lines ?? []).reduce((sum, line) => sum + lineNetAmount(line), 0),
    [order],
  );
  const transportTotal = useMemo(
    () =>
      (order?.lines ?? []).reduce(
        (sum, line) => sum + Number(line.orderedActualQty ?? 0) * Number(line.transportFeeUnitPrice ?? 0),
        0,
      ),
    [order],
  );

  if (orderQuery.isLoading) {
    return (
      <div className="so-detail">
        <Card>
          <Skeleton active />
        </Card>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="so-detail">
        <Card>
          <Empty description={orderQuery.isError ? "Chưa tải được đơn bán" : "Không tìm thấy đơn bán"}>
            <Button size="small" onClick={() => orderQuery.isError ? orderQuery.refetch() : navigate("/sales/orders")}>
              {orderQuery.isError ? "Thử lại" : "Về danh sách"}
            </Button>
          </Empty>
        </Card>
      </div>
    );
  }

  const isInternal = order.kind !== "DAY_TRADE";
  const violations = checksQuery.data?.violations ?? [];
  const warnings = checksQuery.data?.warnings ?? [];
  const approvals = approvalsQuery.data?.items ?? [];
  const adjustmentCount = adjustmentsQuery.data?.length ?? 0;
  const transfers = order.warehouseTransfers ?? [];
  const hasReconciliation = Boolean(reconciliationQuery.data);
  const showInvoices = !(order.kind === "LOT" && order.lotInvoiceMode === "ON_WITHDRAWAL");
  const flow = order.workflow;
  const uoms = new Set(order.lines.map((line) => line.product.uom));
  const totalQty = order.lines.reduce((sum, line) => sum + Number(line.orderedActualQty ?? 0), 0);

  // Cột phụ gộp vào cột chính (kiểu Odoo/Shopify) để bảng vừa khung, không cuộn ngang.
  const hasVehicle = order.kind !== "LOT" && order.lines.some((line) => line.vehiclePlate || line.driverName);
  const lineColumns: ColumnsType<SalesOrderLine> = [
    {
      title: "#",
      dataIndex: "lineNo",
      width: 44,
      align: "center",
      render: (value) => <span className="so-line-no">{value}</span>,
    },
    {
      title: "Mặt hàng",
      key: "product",
      render: (_, line) => {
        const warehouse = (
          isInternal ? line.issueWarehouse ?? line.receivingWarehouseArea : line.receivingWarehouse
        )?.name;
        return (
          <div className="so-product">
            <div className="so-strong">{line.product.name}</div>
            <div className="so-product-meta">
              {line.product.code && <span className="so-code">{line.product.code}</span>}
              {warehouse && (
                <span>
                  <HomeOutlined /> {warehouse}
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      title: "Số lượng",
      dataIndex: "orderedActualQty",
      width: 120,
      align: "right",
      render: (value, line) => (
        <span className="so-num">
          {formatQty(value)} <span className="so-uom">{line.product.uom}</span>
        </span>
      ),
    },
    {
      title: "Đơn giá",
      dataIndex: "unitPrice",
      width: 130,
      align: "right",
      render: (value, line) => (
        <div className="so-num">
          <div>{formatMoney(value)}</div>
          {Number(line.discountAmount ?? 0) > 0 && (
            <div className="so-price-note so-price-discount">CK −{formatMoney(line.discountAmount)}</div>
          )}
          {Number(line.transportFeeUnitPrice ?? 0) > 0 && (
            <div className="so-price-note so-price-fee">CPVC {formatMoney(line.transportFeeUnitPrice)}</div>
          )}
        </div>
      ),
    },
    {
      title: "Thành tiền",
      key: "amount",
      width: 140,
      align: "right",
      render: (_, line) => <span className="so-num so-amount">{formatMoney(lineNetAmount(line))}</span>,
    },
    {
      title: "Xe",
      key: "vehicle",
      hidden: !hasVehicle,
      width: 130,
      render: (_, line) =>
        line.vehiclePlate || line.driverName ? (
          <div>
            {line.vehiclePlate && <span className="so-plate">{line.vehiclePlate}</span>}
            {line.driverName && <div className="so-product-meta">{line.driverName}</div>}
          </div>
        ) : (
          <Typography.Text type="secondary">—</Typography.Text>
        ),
    },
  ];
  const visibleLineColumns = lineColumns.filter((column) => !column.hidden);
  const amountColumnIndex = visibleLineColumns.findIndex((column) => column.key === "amount");
  const qtyColumnIndex = visibleLineColumns.findIndex(
    (column) => "dataIndex" in column && column.dataIndex === "orderedActualQty",
  );

  const approvalColumns: ColumnsType<SalesApprovalRequest> = [
    {
      title: "Loại",
      dataIndex: "type",
      width: 110,
      render: (value) => <ApprovalTypeTag type={value} />,
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 120,
      render: (value) => <ApprovalStatusTag status={value} />,
    },
    { title: "Vòng", dataIndex: "approvalCycle", width: 64, align: "center" },
    {
      title: "Lý do cần duyệt",
      key: "reason",
      render: (_, request) => {
        const items = request.reasonDetail?.violations ?? [];
        return items.length ? (
          <ul className="so-plain-list">
            {items.map((violation) => (
              <li key={violation.code}>{violation.message}</li>
            ))}
          </ul>
        ) : (
          <Typography.Text type="secondary">Duyệt thường</Typography.Text>
        );
      },
    },
    {
      title: "Ghi chú duyệt",
      dataIndex: "decisionNote",
      width: 200,
      render: (value) => value ?? <Typography.Text type="secondary">—</Typography.Text>,
    },
    {
      title: "Thời điểm",
      key: "time",
      width: 140,
      render: (_, request) => formatDateTime(request.decidedAt ?? request.createdAt),
    },
  ];

  const doDelete = () =>
    confirmDialog.delete("Xóa đơn nháp", `Xóa đơn ${order.orderNo}?`, async () => {
      await deleteMutation.mutateAsync(order.id);
      navigate("/sales/orders");
    });

  // ----- Thao tác: một nút chính theo ngữ cảnh, phần còn lại gom vào "Thêm" -----
  const canSubmit = isEditable && isInternal && can(PERMS.SALES_SUBMIT);
  const canReserve = RESERVABLE_STATUSES.has(order.status) && can(PERMS.SALES_UPDATE);
  const canRecall = order.status === "PENDING_REVIEW" && can(PERMS.SALES_RECALL);
  const canCancel = CANCELLABLE_STATUSES.has(order.status) && can(PERMS.SALES_CANCEL);
  const canTransfer = order.status === "RESERVED" && can(PERMS.OPERATIONS_WAREHOUSE_MANAGE);
  const canDelete = isEditable && can(PERMS.SALES_DELETE);

  const primaryAction = canSubmit ? (
    <Button
      type="primary"
      icon={<SendOutlined />}
      loading={submitMutation.isPending}
      onClick={() => submitMutation.mutate(order.id)}
    >
      Gửi kiểm duyệt
    </Button>
  ) : canReserve ? (
    <Button
      type="primary"
      icon={<ReloadOutlined />}
      loading={reserveMutation.isPending}
      onClick={() => reserveMutation.mutate(order.id)}
    >
      Giữ hàng lại
    </Button>
  ) : null;

  const moreItems: MenuProps["items"] = [
    {
      key: "print",
      icon: <PrinterOutlined />,
      label: "In đơn",
      onClick: () => void reprint
        .run((choice) => openPdfInNewTab(() => fetchPdf(`/sales-orders/${order.id}/print`, { ...choice }), `đơn ${order.orderNo}`))
        .catch((error) => notify.error(extractApiError(error).message || "Không in được đơn")),
    },
    order.kind === "LOT" && can(PERMS.SALES_VIEW) && {
      key: "delivery-print", icon: <PrinterOutlined />, label: "In bảng kê giao nhận",
      onClick: () => setDeliveryPrintOpen(true),
    },
    can(PERMS.SALES_VIEW) && {
      key: "sign", icon: <SafetyCertificateOutlined />, label: "In đơn (KS)",
      onClick: () => setSigningOpen(true),
    },
    isEditable && can(PERMS.SALES_UPDATE) && {
      key: "edit", icon: <EditOutlined />, label: "Sửa đơn",
      onClick: () => setEditOpen(true),
    },
    canRecall && {
      key: "recall",
      icon: <RollbackOutlined />,
      label: "Thu hồi về nháp",
      onClick: () =>
        confirmDialog.confirm(
          "Thu hồi đơn",
          "Đơn sẽ quay về nháp và các yêu cầu duyệt đang chờ sẽ bị hủy. Tiếp tục?",
          () => recallMutation.mutate(order.id),
        ),
    },
    canTransfer && {
      key: "transfer",
      icon: <SwapOutlined />,
      label: "Đổi kho nhận",
      onClick: () => navigate(`/operations/warehouse-transfers/create?salesOrderId=${order.id}`),
    },
    (canCancel || canDelete) && (canRecall || canTransfer) && { type: "divider" as const },
    canCancel && {
      key: "cancel",
      icon: <StopOutlined />,
      danger: true,
      label: "Hủy đơn",
      onClick: () => setCancelOpen(true),
    },
    canDelete && {
      key: "delete",
      icon: <DeleteOutlined />,
      danger: true,
      label: "Xóa đơn nháp",
      onClick: doDelete,
    },
  ].filter(Boolean) as MenuProps["items"];

  const plans = order.paymentPlans ?? [];
  const orderInfo = <div className="so-details-stack">
          <Card size="small" className="so-side" title="Thông tin đơn">
            <div className="so-info-customer">
              <strong>{order.customer.code || order.customer.name}</strong>
              {order.customer.code ? <span>{order.customer.name}</span> : null}
            </div>
            <Descriptions size="small" column={1} colon={false} className="so-side-desc">
              <Descriptions.Item label="Mã KH">{order.customer.code ?? "—"}</Descriptions.Item>
              <Descriptions.Item label="MST">{order.customer.taxCode ?? "—"}</Descriptions.Item>
              <Descriptions.Item label="Ngày đơn">{dayjs(order.orderDate).format("DD/MM/YYYY")}</Descriptions.Item>
              <Descriptions.Item label="Loại đơn">
                <OrderKindTag kind={order.kind} />
              </Descriptions.Item>
              <Descriptions.Item label="Điều khoản TT">
                {order.paymentTermType === "NET_DAYS"
                  ? `Công nợ ${order.paymentTermDays ?? 0} ngày`
                  : "Trong ngày"}
              </Descriptions.Item>
              {plans.length > 0 && (
                <Descriptions.Item label="Lịch thanh toán">
                  <ul className="so-plain-list">
                    {plans.map((plan, index) => (
                      <li key={plan.id ?? index}>
                        {dayjs(plan.dueDate).format("DD/MM/YYYY")} —{" "}
                        {plan.percent != null && plan.percent !== ""
                          ? `${plan.percent}%`
                          : `${formatMoney(plan.amount ?? 0)} đ`}
                      </li>
                    ))}
                  </ul>
                </Descriptions.Item>
              )}
              {order.hasTransportFee && (
                <Descriptions.Item label="Xe / lái xe">
                  {[order.transportVehiclePlate, order.transportDriverName].filter(Boolean).join(" / ") || "—"}
                </Descriptions.Item>
              )}
              <Descriptions.Item label="Ghi chú">
                {order.note || <Typography.Text type="secondary">—</Typography.Text>}
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card
            size="small"
            className="so-side"
            title={<SideTitle icon={<SafetyCertificateOutlined />} text="Tiến trình duyệt" />}
          >
            <Timeline
              className="so-timeline"
              items={[
                { color: "gray", children: <>Tạo đơn · {dayjs(order.orderDate).format("DD/MM/YYYY")}</> },
                order.submittedAt && {
                  color: "blue",
                  children: <>Gửi kiểm duyệt · {formatDateTime(order.submittedAt)}</>,
                },
                order.status === "REJECTED" && {
                  color: "red",
                  children: <>Bị từ chối{order.rejectedReason ? `: ${order.rejectedReason}` : ""}</>,
                },
                order.approvedAt && {
                  color: "green",
                  children: (
                    <>
                      Đã duyệt · {formatDateTime(order.approvedAt)}
                      {(order.approvalCycle ?? 1) > 1 && (
                        <Typography.Text type="secondary"> (vòng {order.approvalCycle})</Typography.Text>
                      )}
                    </>
                  ),
                },
                order.status === "CANCELLED" && { color: "red", children: "Đã hủy" },
              ].filter(Boolean) as NonNullable<React.ComponentProps<typeof Timeline>["items"]>}
            />
            {approvals.length > 0 && (
              <Button type="link" size="small" style={{ padding: 0 }} onClick={() => setActiveTab("approvals")}>
                Xem {approvals.length} yêu cầu duyệt
              </Button>
            )}
          </Card>

          {order.purchaseOrders.length > 0 && (
            <Card size="small" className="so-side" title={<SideTitle icon={<ShoppingCartOutlined />} text="Đơn mua gắn kèm" />}>
              <Space direction="vertical" style={{ width: "100%" }}>
                {order.purchaseOrders.map((purchase) => (
                  <div key={purchase.id} className="so-side-row">
                    <div>
                      <div className="so-strong">{purchase.orderNo}</div>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {purchase.supplier.name}
                      </Typography.Text>
                    </div>
                    <Tag style={{ marginInlineEnd: 0 }}>{purchase.status}</Tag>
                  </div>
                ))}
              </Space>
            </Card>
          )}

  </div>;

  // ----- Tabs nội dung chính -----
  const tabItems = [
    {
      key: "lines",
      label: <TabLabel text="Dòng hàng" count={order.lines.length} />,
      children: (
        mobile ? <>
          <MobileList>{order.lines.map((line) => <MobileListItem
            key={line.id}
            title={line.product.code || line.product.name}
            description={<><span>{line.product.name}</span><span>{(isInternal ? line.issueWarehouse ?? line.receivingWarehouseArea : line.receivingWarehouse)?.name || "Chưa có kho"}</span></>}
            moreLabel={`Chi tiết dòng ${line.lineNo}`}
            details={<MobileListValues items={[
              { label: "Chiết khấu", value: formatMoney(line.discountAmount) },
              { label: "CPVC/đv", value: formatMoney(line.transportFeeUnitPrice ?? 0) },
              { label: "Xe / lái xe", value: [line.vehiclePlate, line.driverName].filter(Boolean).join(" · ") || "—" },
            ]} />}
          ><MobileListValues items={[
            { label: "Số lượng", value: `${formatQty(line.orderedActualQty)} ${line.product.uom}` },
            { label: "Đơn giá", value: formatMoney(line.unitPrice) },
            { label: "Thành tiền", value: <strong>{formatMoney(lineNetAmount(line))} đ</strong> },
          ]} /></MobileListItem>)}</MobileList>
          <div className="so-mobile-total"><span>Tổng tiền hàng</span><strong>{formatMoney(total)} đ</strong></div>
        </> : <CommonTable<SalesOrderLine>
          tableKey="sales-order-detail-lines"
          rowKey="id"
          size="small"
          className="so-lines-table"
          pagination={false}
          columns={visibleLineColumns}
          dataSource={order.lines}
          summary={() => (
            <Table.Summary.Row className="so-summary-row">
              <Table.Summary.Cell index={0} colSpan={qtyColumnIndex}>
                Tổng cộng
              </Table.Summary.Cell>
              <Table.Summary.Cell index={qtyColumnIndex} align="right">
                {uoms.size === 1 ? (
                  <span className="so-num">
                    {formatQty(totalQty)} <Typography.Text type="secondary">{[...uoms][0]}</Typography.Text>
                  </span>
                ) : null}
              </Table.Summary.Cell>
              <Table.Summary.Cell index={qtyColumnIndex + 1} colSpan={amountColumnIndex - qtyColumnIndex - 1} />
              <Table.Summary.Cell index={amountColumnIndex} align="right">
                <span className="so-num so-amount so-amount-total">{formatMoney(total)}</span>
              </Table.Summary.Cell>
              {amountColumnIndex < visibleLineColumns.length - 1 && (
                <Table.Summary.Cell
                  index={amountColumnIndex + 1}
                  colSpan={visibleLineColumns.length - amountColumnIndex - 1}
                />
              )}
            </Table.Summary.Row>
          )}
        />
      ),
    },
    {
      key: "adjustments",
      label: <TabLabel text="Điều chỉnh" count={adjustmentCount} />,
      children: (
        <div className="so-tab-body">
          <SalesOrderAdjustmentsPanel order={order} />
        </div>
      ),
    },
    {
      key: "warehouse",
      label: <TabLabel text="Kho & đối soát" count={transfers.length + (hasReconciliation ? 1 : 0)} />,
      children: (
        <div className="so-tab-body">
          {transfers.length > 0 && (
            <Card size="small" title="Phiếu chuyển kho">
              {mobile ? <MobileList>{transfers.map((transfer) => <MobileListItem key={transfer.id}
                title={transfer.movementNo} description={<>{transfer.fromWarehouse?.name ?? "—"} → {transfer.toWarehouse?.name ?? "—"}</>}
                details={<Button size="small" type="link" onClick={() => navigate(`/operations/warehouse-transfers/${transfer.id}`)}>Xem phiếu chuyển kho</Button>}>
                <MobileListValues items={[{ label: "Trạng thái", value: transfer.status }, { label: "Phí", value: `${formatMoney(transfer.transferFee ?? 0)} đ${transfer.chargeCustomer ? " · thu khách" : ""}` }]} />
              </MobileListItem>)}</MobileList> : <CommonTable
                tableKey="sales-order-detail-transfers"
                rowKey="id"
                size="small"
                pagination={false}
                dataSource={transfers}
                onRow={(transfer) => ({
                  onClick: () => navigate(`/operations/warehouse-transfers/${transfer.id}`),
                  style: { cursor: "pointer" },
                })}
                columns={[
                  { title: "Số phiếu", dataIndex: "movementNo", width: 170 },
                  { title: "Từ kho", key: "fromWarehouse", render: (_, transfer) => transfer.fromWarehouse?.name ?? "—" },
                  { title: "Sang kho", key: "toWarehouse", render: (_, transfer) => transfer.toWarehouse?.name ?? "—" },
                  { title: "Trạng thái", dataIndex: "status", width: 130 },
                  {
                    title: "Phí",
                    key: "transferFee",
                    width: 160,
                    align: "right" as const,
                    render: (_, transfer) =>
                      Number(transfer.transferFee || 0) > 0
                        ? `${formatMoney(transfer.transferFee)} đ${transfer.chargeCustomer ? " · thu khách" : ""}`
                        : "—",
                  },
                ]}
              />}
            </Card>
          )}
          <ReconciliationPanel salesOrderId={order.id} />
          {!transfers.length && !hasReconciliation && !reconciliationQuery.isLoading && (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Chưa có phiếu chuyển kho hay bản đối soát — sẽ xuất hiện sau lần xuất kho đầu tiên."
            />
          )}
        </div>
      ),
    },
    showInvoices && {
      key: "invoices",
      label: <TabLabel text="Hóa đơn" />,
      children: (
        <div className="so-tab-body">
          <InvoicePanel salesOrderId={order.id} />
        </div>
      ),
    },
    can(PERMS.SALES_PROFITABILITY_VIEW) && {
      key: "profit",
      label: <TabLabel text="Lãi/lỗ" />,
      children: (
        <div className="so-tab-body">
          <ProfitabilityPanel salesOrderId={order.id} />
        </div>
      ),
    },
    {
      key: "approvals",
      label: <TabLabel text="Lịch sử duyệt" count={approvals.length} />,
      children: approvals.length ? (
        mobile ? <MobileList>{approvals.map((request) => <MobileListItem key={request.id}
          title={<ApprovalTypeTag type={request.type} />} status={<ApprovalStatusTag status={request.status} />}
          description={formatDateTime(request.decidedAt ?? request.createdAt)}
          details={<><ul className="so-plain-list">{(request.reasonDetail?.violations ?? []).map((item) => <li key={item.code}>{item.message}</li>)}</ul><p>{request.decisionNote || "Không có ghi chú duyệt"}</p></>}
        ><MobileListValues items={[{ label: "Vòng duyệt", value: request.approvalCycle }]} /></MobileListItem>)}</MobileList> : <CommonTable<SalesApprovalRequest>
          tableKey="sales-order-detail-approvals"
          rowKey="id"
          size="small"
          pagination={false}
          columns={approvalColumns}
          dataSource={approvals}
        />
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có yêu cầu duyệt nào" />
      ),
    },
    mobile && { key: "info", label: "Thông tin đơn", children: orderInfo },
  ].filter(Boolean) as NonNullable<React.ComponentProps<typeof Tabs>["items"]>;

  // ----- Chỉ số tóm tắt -----
  const kpis: Array<{
    label: string;
    value: React.ReactNode;
    hint?: React.ReactNode;
    tone?: "warn" | "ok";
    group: "goods" | "money";
  }> = [
    {
      group: "money",
      label: "Giá trị hàng (chưa thuế)",
      value: `${formatMoney(total)} đ`,
      hint: order.hasTransportFee ? `CPVC ghi nhận ${formatMoney(transportTotal)} đ, không cộng vào tiền` : undefined,
    },
    {
      group: "goods",
      label: "Số lượng đặt",
      value: uoms.size === 1 ? `${formatQty(totalQty)} ${[...uoms][0]}` : `${order.lines.length} dòng`,
    },
    {
      group: "goods",
      label: "Đã xuất kho",
      value: flow ? `${formatQty(flow.issuedQty)}${uoms.size === 1 ? ` ${[...uoms][0]}` : ""}` : "—",
      hint: flow && Number(flow.totalQty) > 0 ? `/ ${formatQty(flow.totalQty)}` : undefined,
      tone: flow?.warehouse === "ISSUED" ? "ok" : undefined,
    },
    {
      group: "goods",
      label: "Đã xuất hóa đơn",
      value: flow ? `${formatQty(flow.invoicedQty)}${uoms.size === 1 ? ` ${[...uoms][0]}` : ""}` : "—",
      hint: flow && Number(flow.totalQty) > 0 ? `/ ${formatQty(flow.totalQty)}` : undefined,
      tone: flow?.invoicing === "INVOICED" ? "ok" : flow?.invoicing === "ISSUE_FAILED" ? "warn" : undefined,
    },
  ];

  return (
    <ConfigProvider componentSize="small">
    <div className="so-detail sales-order-detail">
      <ArchiveLocation source="sale" id={id} />
      {/* ===== Đầu trang ===== */}
      <section className="so-header" aria-label="Thông tin chính đơn bán">
        <div className="so-header-top">
          <div className="so-header-title">
            <Tooltip title="Về danh sách đơn bán">
              <Button size="small" type="text" aria-label="Về danh sách đơn bán" icon={<ArrowLeftOutlined />} onClick={() => navigate("/sales/orders")} />
            </Tooltip>
            <div>
              <Space size={8} wrap align="center">
                <Typography.Title level={4} style={{ margin: 0 }}>
                  {order.orderNo}
                </Typography.Title>
                <OrderStatusTag status={order.status} />
                <OrderKindTag kind={order.kind} />
                <OrderHoldTags salesOrderId={order.id} />
              </Space>
              <div className="so-header-sub">
                <Tooltip title={order.customer.name}><span className="so-strong">{order.customer.code || order.customer.name}</span></Tooltip>
                <span>Ngày đơn {dayjs(order.orderDate).format("DD/MM/YYYY")}</span>
                <span>
                  {order.paymentTermType === "NET_DAYS"
                    ? `Công nợ ${order.paymentTermDays ?? 0} ngày`
                    : "Thanh toán trong ngày"}
                </span>
                {order.draftNo && order.draftNo !== order.orderNo && <span>Số nháp {order.draftNo}</span>}
                {order.mergedOrders?.length ? (
                  <span>Gộp từ {order.mergedOrders.map((row) => row.orderNo).join(", ")}</span>
                ) : null}
              </div>
              {order.mergedInto && (
                <Alert
                  type="info"
                  showIcon
                  style={{ marginTop: 8 }}
                  message={
                    <>
                      Đơn này đã được gộp vào{" "}
                      <Button
                        type="link"
                        size="small"
                        style={{ padding: 0 }}
                        onClick={() => navigate(`/sales/orders/${order.mergedInto!.id}`)}
                      >
                        {order.mergedInto.orderNo}
                      </Button>
                    </>
                  }
                />
              )}
            </div>
          </div>
          {!mobile ? <Space size={6} className="so-header-actions">
            {primaryAction}
            <Dropdown menu={{ items: moreItems }} trigger={["click"]} placement="bottomRight">
              <Button size="small" icon={<MoreOutlined />}>Thao tác</Button>
            </Dropdown>
          </Space> : null}
        </div>

        <Steps size="small" className="so-steps" items={orderProgress(order)} />

      </section>

      {/* ===== Cảnh báo ===== */}
      {order.status === "REJECTED" && (
        <Alert
          type="error"
          showIcon
          className="so-alert"
          message="Đơn bị từ chối"
          description={order.rejectedReason ?? "Không có lý do kèm theo."}
        />
      )}
      {order.kind === "LOT" && (
        <div className="so-lot-note">
          <Tooltip title="Khách rút dần bằng phiếu rút lô, không có hạn rút và không tạo đơn bán mới.">
            <span>Đơn lô · Rút hàng bằng phiếu rút lô</span>
          </Tooltip>
          <span>{order.lotInvoiceMode === "ON_CONFIRMATION" ? "Hóa đơn cho cả lô sau khi xác nhận" : "Hóa đơn theo tiến độ rút hàng"}</span>
        </div>
      )}
      {isEditable && isInternal && (violations.length > 0 || warnings.length > 0) && (
        <Alert
          type={violations.length ? "warning" : "info"}
          showIcon
          className="so-alert"
          message={
            violations.length
              ? `Gửi kiểm duyệt sẽ cần ${violations.length} phê duyệt`
              : "Lưu ý khi gửi kiểm duyệt"
          }
          description={
            <div>
              <ul className="so-plain-list">
                {violations.map((violation) => (
                  <li key={violation.code}>
                    <ApprovalTypeTag type={violation.approvalType} /> {violation.message}
                  </li>
                ))}
                {warnings.map((warning) => (
                  <li key={warning.code}>{warning.message}</li>
                ))}
              </ul>
              {checksQuery.data && (
                <div style={{ marginTop: 8 }}>
                  Giá trị đơn: <strong>{formatMoney(checksQuery.data.orderValue)}</strong>
                </div>
              )}
            </div>
          }
        />
      )}

      {/* ===== Nội dung ===== */}
      <div className={`so-detail-layout${detailsOpen ? "" : " is-collapsed"}`}>
        <main className="so-detail-main">
          <div className="so-overview">
            {(["goods", "money"] as const).map((group) => <section className={`so-overview-block is-${group}`} key={group}>
              <h2>{group === "goods" ? "Hàng hóa" : "Giá trị đơn"}</h2>
              <dl className="so-figures">{kpis.filter((kpi) => kpi.group === group).map((kpi) => <div key={kpi.label} className={kpi.tone ? `is-${kpi.tone}` : undefined}>
                <dt>{kpi.label}</dt><dd>{kpi.value}</dd>{kpi.hint ? <small>{kpi.hint}</small> : null}
              </div>)}</dl>
            </section>)}
          </div>
          <section className="so-main">
            <Tabs size="small" activeKey={!mobile && activeTab === "info" ? "lines" : activeTab} onChange={setActiveTab} items={tabItems} />
          </section>
        </main>
        {!mobile ? <aside className="so-detail-aside" aria-label="Thông tin bổ sung đơn bán">
          <Button size="small" type="text" className="so-details-toggle" aria-expanded={detailsOpen}
            aria-label={detailsOpen ? "Thu gọn thông tin đơn" : "Mở thông tin đơn"}
            onClick={() => setDetailsOpen((open) => !open)} icon={<ProfileOutlined />}>{detailsOpen ? "Thu gọn thông tin" : null}</Button>
          {detailsOpen ? orderInfo : null}
        </aside> : null}
      </div>

      {mobile ? <MobileListToolbar tools={[]} openTool={null} onToolChange={() => {}}
        actions={<>{primaryAction}<Dropdown menu={{ items: moreItems }} trigger={["click"]} placement="topRight"><Button size="small" icon={<MoreOutlined />}>Thao tác</Button></Dropdown></>}
        summary={<OrderStatusTag status={order.status} />} /> : null}

      {reprint.modal}
      {can(PERMS.SALES_VIEW) && signingOpen && (
        <DocumentSigningModal key={order.id} open onClose={() => setSigningOpen(false)}
          type="SALES_ORDER" sourceKey={order.id} signParams={{ orderId: order.id }}
          title={`In đơn (KS) · ${order.orderNo}`} canSign={can(PERMS.SALES_SIGN)}
          canUploadBuyer={can(PERMS.SALES_SIGN) || can(PERMS.SALES_UPDATE)} />
      )}

      {deliveryPrintOpen && (
        <CustomerPrintModal
          open
          kind="LOT_DELIVERY_LIST"
          customer={order.customer}
          onClose={() => setDeliveryPrintOpen(false)}
        />
      )}

      <InternalSalesOrderModal
        open={editOpen}
        order={order}
        onClose={() => setEditOpen(false)}
        onSaved={() => orderQuery.refetch()}
      />

      <Modal
        open={cancelOpen}
        title={`Hủy đơn ${order.orderNo}`}
        okText="Hủy đơn"
        okButtonProps={{ danger: true, disabled: !cancelReason.trim() }}
        cancelText="Đóng"
        confirmLoading={cancelMutation.isPending}
        onCancel={() => setCancelOpen(false)}
        onOk={async () => {
          await cancelMutation.mutateAsync({ orderId: order.id, reason: cancelReason.trim() });
          setCancelOpen(false);
          setCancelReason("");
        }}
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          Hàng đang giữ sẽ được trả lại kho và các bên liên quan sẽ nhận được thông báo.
        </Typography.Paragraph>
        <Input.TextArea
          rows={3}
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
          placeholder="Lý do hủy (bắt buộc)"
        />
      </Modal>
    </div>
    </ConfigProvider>
  );
}
