import { ArchiveLocation } from "../../../shared/ui/ArchiveLocation";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { PaymentPlanTag } from "../../banking/ui/PaymentPlanTag";
import { Alert, Button, Dropdown, Empty, Form, Input, InputNumber, Modal, Space, Spin, Steps, Tabs, Tag, Tooltip, Typography } from "antd";
import type { MenuProps } from "antd";
import type { ColumnsType } from "antd/es/table";
import { ArrowLeftOutlined, CheckOutlined, EllipsisOutlined, FileAddOutlined, InboxOutlined, PlusOutlined, PrinterOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { PartyBankAccountFields } from "../../../shared/ui/PartyBankAccountFields";
import "../../../shared/ui/page-shell.css";
import { useIsMobile } from "../../../shared/ui/mobile";
import { useApprovePurchaseOrder, useCancelPurchaseOrder, useRetailPurchaseDetail } from "../hooks";
import { useCreateCommercialLotPaymentRequest, useResubmitCommercialLotPaymentRequest } from "../../commercial-lots/hooks";
import { useWorkflowCase } from "../../workflow/hooks";
import { RetailReceiptRequestModal } from "../ui/RetailReceiptRequestModal";
import type { RetailProfitRow, RetailPurchaseDetail } from "../retail-detail.types";
import { DEPARTMENT_LABELS, LotQtyBar, LotQtyLegend, RETAIL_QTY_LABELS, waitText } from "../../commercial-lots/ui/lotDisplay";
import { LotDossierPanel, type DossierTabs } from "../../commercial-lots/ui/LotDossierPanel";
import { formatMoney, formatQty, RetailLifecycleTag, retailQtyValues } from "../ui/retailLabels";
import "../../commercial-lots/commercial-lots.css";
import { purchaseOrderPath } from "../orderPath";
import { PurchasesApi } from "../api";
import { useQuery } from "@tanstack/react-query";
import { notifyApiError } from "../../../shared/lib/notification";
import { PurchaseOrderPrintModal } from "../../purchase-order-templates/ui/PurchaseOrderPrintModal";

type Line = RetailPurchaseDetail["lines"][number];
type PaymentRequest = RetailPurchaseDetail["termPaymentRequests"][number];
type SupplierInvoice = RetailPurchaseDetail["supplierInvoices"][number];
type Receipt = RetailPurchaseDetail["receipts"][number];

const RECEIPT_STATUS: Record<string, { label: string; color: string }> = {
  DRAFT: { label: "Chờ kho duyệt", color: "gold" },
  CONFIRMED: { label: "Đã nhập kho", color: "green" },
  VOID: { label: "Đã hủy", color: "default" },
};

const PAYMENT_REQUEST_STATUS: Record<string, { label: string; color: string }> = {
  PENDING_BANK_PLAN: { label: "Chờ NH lập kế hoạch", color: "purple" },
  PENDING_DIRECTOR_APPROVAL: { label: "Chờ GĐ duyệt", color: "gold" },
  APPROVED: { label: "Chờ chi", color: "cyan" },
  DIRECTOR_REJECTED: { label: "GĐ trả lại", color: "red" },
  SUBMITTED: { label: "Chờ NH kiểm tra", color: "blue" },
  BANK_VERIFIED: { label: "Chờ chi", color: "cyan" },
  BANK_RETURNED: { label: "NH trả lại", color: "orange" },
  PARTIALLY_PAID: { label: "Chi một phần", color: "geekblue" },
  PAID: { label: "Đã chi đủ", color: "green" },
  CANCELLED: { label: "Đã hủy", color: "default" },
};

const LOG_EVENT: Record<string, string> = { CREATED: "Tới lượt", DONE: "Xong", REOPENED: "Làm lại", STARTED: "Bắt đầu làm", PAUSED: "Tạm dừng" };

/** Mục hồ sơ dẫn tới tab nào của màn đơn lẻ. */
const RETAIL_DOSSIER_TABS: DossierTabs = {
  goods: ["lines", "Hàng hóa"],
  payments: ["payments", "Thanh toán"],
  invoices: ["invoices", "Hóa đơn & công nợ"],
};

const d = (value?: string | null) => (value ? dayjs(value).format("DD/MM") : "");
const latest = (values: (string | null | undefined)[]) => values.filter((value): value is string => !!value).sort().slice(-1)[0] ?? null;
const paidOf = (request: PaymentRequest) => (request.payments ?? []).reduce((sum, payment) => sum + Number(payment.amountVnd ?? 0), 0);
const receiptQty = (receipt: Receipt) => (receipt.lines ?? []).reduce((sum, line) => sum + Number(line.actualQty ?? 0), 0);

/** Đơn mua lẻ: cùng bố cục với đơn lô; rút lô thay bằng đề nghị kho nhập hàng. */
export default function RetailPurchaseDetailPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const mobile = useIsMobile();
  const detail = useRetailPurchaseDetail(id);
  // Link cũ / thông báo có thể trỏ /purchase-orders/:id vào đơn TERM hoặc đơn lô: tìm loại đơn rồi chuyển đúng màn.
  const orderKind = useQuery({
    queryKey: ["purchaseOrders", "kind", id],
    queryFn: () => PurchasesApi.detailPO(id!),
    enabled: !!id && detail.isError,
    retry: false,
    meta: { silentError: true },
  });
  const redirectTo = orderKind.data ? purchaseOrderPath(orderKind.data) : null;
  useEffect(() => {
    if (redirectTo && redirectTo !== `/purchase-orders/${id}`) navigate(redirectTo, { replace: true });
  }, [redirectTo, id, navigate]);
  // Không chuyển được (đúng là đơn lẻ không tồn tại, hoặc lỗi máy chủ) thì mới báo lỗi.
  const lookupDone = orderKind.isError || orderKind.isSuccess;
  useEffect(() => {
    if (detail.isError && lookupDone && !(redirectTo && redirectTo !== `/purchase-orders/${id}`)) {
      notifyApiError(detail.error, undefined, { title: "Không tải được dữ liệu" });
    }
  }, [detail.isError, detail.error, lookupDone, redirectTo, id]);
  const approveMutation = useApprovePurchaseOrder();
  const cancelMutation = useCancelPurchaseOrder();
  const createPaymentRequest = useCreateCommercialLotPaymentRequest(id);
  const resubmitPaymentRequest = useResubmitCommercialLotPaymentRequest(id);
  // In đơn đặt hàng theo mẫu của NCC (chọn mẫu, sửa câu chữ rồi mở PDF).
  const [printOpen, setPrintOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [paymentRequestEditor, setPaymentRequestEditor] = useState<{ request?: PaymentRequest } | null>(null);
  const [activeTab, setActiveTab] = useState(searchParams.get("tab") ?? "lines");
  const historyQuery = useWorkflowCase(activeTab === "history" ? "COMMERCIAL_RETAIL" : undefined, id);
  const [paymentRequestForm] = Form.useForm();
  const [dossierOpen, setDossierOpen] = useState(() => {
    try { return window.localStorage.getItem("commercial-lots:dossier-open") !== "0"; } catch { return true; }
  });
  const toggleDossier = (value: boolean) => {
    setDossierOpen(value);
    try { window.localStorage.setItem("commercial-lots:dossier-open", value ? "1" : "0"); } catch { /* bỏ qua */ }
  };

  const order = detail.data;
  const financials = useMemo(
    () =>
      (order?.lines ?? []).reduce(
        (summary, line) => {
          const qty = Number(line.orderedQty ?? 0);
          const beforeDiscount = qty * Number(line.unitPrice ?? 0);
          const discount = qty * Number(line.discountAmount ?? 0);
          const net = Math.max(beforeDiscount - discount, 0);
          return { beforeDiscount: summary.beforeDiscount + beforeDiscount, discount: summary.discount + discount, tax: summary.tax + net * (Number(line.taxRate ?? 0) / 100) };
        },
        { beforeDiscount: 0, discount: 0, tax: 0 },
      ),
    [order?.lines],
  );

  const active = order?.status === "APPROVED" || order?.status === "IN_PROGRESS";
  const canRequestPayment = !!order && (active || order.status === "COMPLETED") && order.payment.unrequestedAmount > 0;
  // Chỉ mở đề nghị nhập khi còn số lượng chưa nhập, để không tạo trùng phiếu.
  const canRequestReceipt = !!order && active && Number(order.quantities.remainingToReceive) > 0;
  const canCreateInvoice = !!order && active && order.quantities.invoicedQty < order.quantities.orderedQty;

  const openPaymentRequestEditor = (request?: PaymentRequest) => {
    if (!order) return;
    paymentRequestForm.resetFields();
    paymentRequestForm.setFieldsValue({
      amountVnd: order.payment.unrequestedAmount,
      beneficiaryAccountNo: request?.beneficiaryAccountNo ?? order.supplier.bankAccountNo ?? "",
      note: request?.returnedReason ?? request?.approvalNote ?? "",
    });
    setPaymentRequestEditor({ request });
  };

  // Mở từ "Việc của tôi" / danh sách: ?action=pay | receive mở luôn hộp thoại tương ứng (một lần).
  const actionDone = useRef(false);
  useEffect(() => {
    if (!order || actionDone.current) return;
    const action = searchParams.get("action");
    if (!action) return;
    actionDone.current = true;
    if (action === "pay" && canRequestPayment) openPaymentRequestEditor();
    if (action === "receive" && canRequestReceipt) setReceiveOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete("action");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order]);

  if (detail.isLoading || (detail.isError && (orderKind.isLoading || (redirectTo && redirectTo !== `/purchase-orders/${id}`)))) {
    return (
      <div style={{ padding: 48, textAlign: "center" }}>
        <Spin />
      </div>
    );
  }
  if (!order) return <Empty description="Không tìm thấy đơn mua lẻ" />;

  const q = order.quantities;
  const pay = order.payment;
  const pnl = order.profitAndLoss;
  const requests = order.termPaymentRequests ?? [];
  const activeRequests = requests.filter((request) => request.status !== "CANCELLED");
  const payments = activeRequests.flatMap((request) => request.payments ?? []);
  const postedInvoices = order.supplierInvoices.filter((invoice) => invoice.status === "POSTED");
  const receipts = order.receipts;
  const draftReceipts = receipts.filter((receipt) => receipt.status === "DRAFT");
  const confirmedReceipts = receipts.filter((receipt) => receipt.status === "CONFIRMED");
  const invoiceComplete = q.invoicedQty >= q.orderedQty && q.orderedQty > 0;
  const approved = order.status !== "DRAFT";
  const cancelled = order.lifecycle === "CANCELLED";

  const submitPaymentRequest = async (values: { amountVnd?: number; beneficiaryBankAccountId?: string; beneficiaryAccountNo?: string; note?: string }) => {
    const { amountVnd, beneficiaryBankAccountId, ...rest } = values;
    if (paymentRequestEditor?.request) {
      await resubmitPaymentRequest.mutateAsync({ requestId: paymentRequestEditor.request.id, data: rest });
    } else {
      // Đơn TM đề nghị thanh toán theo đơn, không cần chờ hóa đơn NCC.
      await createPaymentRequest.mutateAsync({ amountVnd, beneficiaryBankAccountId, ...rest });
    }
    setPaymentRequestEditor(null);
  };
  const goInvoice = () => navigate(`/purchase-invoices/create?poId=${order.id}`);

  // ---- Một nút chính theo bước đang làm; còn lại vào menu "⋯" ----
  type Action = { key: string; label: string; icon?: React.ReactNode; run: () => void; loading?: boolean };
  const actions: Action[] = [];
  if (order.status === "DRAFT") actions.push({ key: "approve", label: "Duyệt đơn", icon: <CheckOutlined />, run: () => approveMutation.mutate(order.id), loading: approveMutation.isPending });
  if (canRequestPayment && !pay.isPaid) actions.push({ key: "pay", label: "Đề nghị thanh toán", icon: <FileAddOutlined />, run: () => openPaymentRequestEditor() });
  if (canRequestReceipt) actions.push({ key: "receive", label: "Đề nghị nhập hàng", icon: <InboxOutlined />, run: () => setReceiveOpen(true) });
  if (canCreateInvoice) actions.push({ key: "invoice", label: "Nhận hóa đơn", icon: <FileAddOutlined />, run: goInvoice });
  if (canRequestPayment && pay.isPaid) actions.push({ key: "pay", label: "Đề nghị thanh toán", icon: <FileAddOutlined />, run: () => openPaymentRequestEditor() });
  const [primary, ...secondary] = actions;
  const menuItems: MenuProps["items"] = [
    ...secondary.map((action) => ({ key: action.key, label: action.label, icon: action.icon })),
    { key: "print", label: "In đơn", icon: <PrinterOutlined /> },
    ...(order.status === "DRAFT"
      ? [{ key: "edit", label: "Sửa đơn" }, { type: "divider" as const }, { key: "cancel", label: "Hủy đơn", danger: true }]
      : []),
  ];
  const onMenu: MenuProps["onClick"] = ({ key }) => {
    const action = secondary.find((item) => item.key === key);
    if (action) return action.run();
    if (key === "print") setPrintOpen(true);
    if (key === "edit") navigate(`/commercial-purchases/retail/${order.id}/edit`);
    if (key === "cancel")
      Modal.confirm({
        title: "Hủy đơn mua lẻ?",
        okText: "Hủy đơn",
        okButtonProps: { danger: true, size: "small" },
        cancelButtonProps: { size: "small" },
        cancelText: "Đóng",
        onOk: () => cancelMutation.mutateAsync(order.id),
      });
  };

  // ---- Thanh bước: mỗi bước có trạng thái riêng (thanh toán, hóa đơn, nhập kho chạy song song) ----
  const lastPaidAt = latest(payments.map((payment) => payment.paidAt));
  const lastInvoice = postedInvoices.slice().sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate)).slice(-1)[0];
  const paidPercent = pay.payableAmount ? Math.min(Math.round((pay.paidAmount / pay.payableAmount) * 100), 100) : 0;
  const stepItems = [
    { title: "Đặt mua", status: "finish" as const, description: dayjs(order.orderDate).format("DD/MM/YYYY") },
    {
      title: "Duyệt đơn",
      status: approved ? ("finish" as const) : cancelled ? ("error" as const) : ("process" as const),
      description: approved ? d(order.approvedAt) || "Đã duyệt" : cancelled ? "Đã hủy" : "Chờ duyệt",
    },
    {
      title: "Thanh toán",
      status: pay.isPaid ? ("finish" as const) : approved && !cancelled ? ("process" as const) : ("wait" as const),
      description: pay.isPaid
        ? `Đã trả đủ${lastPaidAt ? ` · ${d(lastPaidAt)}` : ""}`
        : activeRequests.length
          ? `Đã trả ${paidPercent}% · ${activeRequests.length} đề nghị`
          : approved ? "Chưa đề nghị" : "",
    },
    {
      title: "Hóa đơn",
      status: invoiceComplete ? ("finish" as const) : approved && !cancelled ? ("process" as const) : ("wait" as const),
      description: postedInvoices.length === 1 && lastInvoice
        ? `HĐ ${lastInvoice.invoiceNo} · ${d(lastInvoice.invoiceDate)}`
        : postedInvoices.length > 1
          ? `${postedInvoices.length} HĐ · ${formatQty(q.invoicedQty)}/${formatQty(q.orderedQty)}`
          : approved ? "Chưa có" : "",
    },
    {
      title: "Nhập kho",
      status: q.remainingToReceive <= 0 && q.receivedQty > 0 ? ("finish" as const) : receipts.length ? ("process" as const) : ("wait" as const),
      description: q.remainingToReceive <= 0 && q.receivedQty > 0
        ? `Nhập đủ${confirmedReceipts.length ? ` · ${d(latest(confirmedReceipts.map((receipt) => receipt.receiptDate)))}` : ""}`
        : q.receivedQty > 0
          ? `Đã nhập ${formatQty(q.receivedQty)}/${formatQty(q.orderedQty)}`
          : draftReceipts.length ? "Chờ kho duyệt" : "",
    },
  ];

  // ---- Bảng ----
  const lineColumns: ColumnsType<Line> = [
    {
      title: "Mặt hàng",
      key: "product",
      width: 120,
      render: (_, line) => (
        <Tooltip title={line.product?.name}>
          <span className="data-grid-clip data-grid-strong">{line.product?.code ?? "-"}</span>
        </Tooltip>
      ),
    },
    {
      title: "Kho nhận",
      key: "warehouse",
      width: 120,
      render: (_, line) => {
        const place = line.receivingWarehouse ?? line.plannedReceivingArea;
        return (
          <Tooltip title={place?.name}>
            <span className="data-grid-clip">{place?.code ?? "-"}</span>
          </Tooltip>
        );
      },
    },
    { title: "Đặt", key: "ordered", width: 110, align: "right", render: (_, line) => <span className="data-grid-num">{formatQty(line.orderedQty)}</span> },
    {
      title: "Đơn giá",
      key: "price",
      width: 120,
      align: "right",
      render: (_, line) => (
        <div className="data-grid-stack">
          <span className="data-grid-num">{formatMoney(line.unitPrice)}</span>
          <span className="data-grid-sub">CK {formatMoney(line.discountAmount)} · VAT {Number(line.taxRate ?? 0)}%</span>
        </div>
      ),
    },
    {
      title: "Thành tiền",
      key: "amount",
      width: 140,
      align: "right",
      render: (_, line) => {
        const net = Number(line.orderedQty ?? 0) * Math.max(Number(line.unitPrice ?? 0) - Number(line.discountAmount ?? 0), 0);
        return <span className="data-grid-num">{formatMoney(net * (1 + Number(line.taxRate ?? 0) / 100))}</span>;
      },
    },
  ];

  const requestColumns: ColumnsType<PaymentRequest> = [
    { title: "Số đề nghị", key: "requestNo", width: 220, render: (_, request) => <span className="data-grid-clip data-grid-strong">{request.requestNo}</span> },
    { title: "Theo", key: "source", width: 90, render: (_, request) => request.supplierInvoice?.invoiceNo ?? "Đơn" },
    { title: "Giá trị", key: "amount", width: 130, align: "right", render: (_, request) => <span className="data-grid-num">{formatMoney(request.amountVnd)}</span> },
    { title: "Đã chi", key: "paid", width: 130, align: "right", render: (_, request) => <span className="data-grid-num">{formatMoney(paidOf(request))}</span> },
    {
      title: "Trạng thái",
      key: "status",
      width: 150,
      render: (_, request) => {
        const meta = PAYMENT_REQUEST_STATUS[request.status] ?? { label: request.status, color: "default" };
        const reason = request.status === "BANK_RETURNED" ? request.returnedReason : request.status === "DIRECTOR_REJECTED" ? request.approvalNote : null;
        return (
          <Tooltip title={reason}>
            <Tag color={meta.color}>{meta.label}</Tag>
          </Tooltip>
        );
      },
    },
    {
      /* Kế hoạch chi của ngân hàng: để biết ngân hàng định chi thế nào; không chặn chi. */
      title: "Kế hoạch chi",
      key: "plan",
      width: 150,
      render: (_, request) => <PaymentPlanTag plan={(request as any).plan} requestStatus={request.status} />,
    },
    {
      title: "",
      key: "actions",
      width: 140,
      render: (_, request) => (
        <Space size={4}>
          <Tooltip title="In đề nghị thanh toán">
            <Button size="small" type="text" icon={<PrinterOutlined />} onClick={() => window.open(`/api/purchase-orders/payment-requests/${request.id}/print`, "_blank")} />
          </Tooltip>
          {/* Giám đốc duyệt KẾ HOẠCH chi của ngân hàng ở màn Duyệt chi; đề nghị vẫn chờ chi. */}
          {(request as any).plan?.status === "PENDING_APPROVAL" ? (
            <Button size="small" type="link" onClick={() => navigate("/banking/approvals")}>Xem kế hoạch</Button>
          ) : null}
          {request.status === "BANK_RETURNED" || request.status === "DIRECTOR_REJECTED" ? (
            <Button size="small" type="link" onClick={() => openPaymentRequestEditor(request)}>Gửi lại</Button>
          ) : null}
        </Space>
      ),
    },
  ];

  const invoiceColumns: ColumnsType<SupplierInvoice> = [
    {
      title: "Số hóa đơn",
      key: "invoiceNo",
      width: 130,
      render: (_, invoice) => (
        <Button type="link" className="page-cell-link" onClick={() => navigate(`/purchase-invoices/${invoice.id}`)}>
          {invoice.invoiceNo}
        </Button>
      ),
    },
    { title: "Ngày", key: "date", width: 96, render: (_, invoice) => dayjs(invoice.invoiceDate).format("DD/MM/YYYY") },
    { title: "Giá trị", key: "total", width: 140, align: "right", render: (_, invoice) => <span className="data-grid-num">{formatMoney(invoice.totalAmount)}</span> },
    {
      title: "Đã trả",
      key: "paid",
      width: 140,
      align: "right",
      render: (_, invoice) => <span className="data-grid-num">{formatMoney(Number(invoice.openItem?.originalAmount ?? 0) - Number(invoice.openItem?.outstandingAmount ?? 0))}</span>,
    },
    { title: "Còn nợ", key: "due", width: 140, align: "right", render: (_, invoice) => <span className="data-grid-num">{formatMoney(invoice.openItem?.outstandingAmount)}</span> },
    { title: "Trạng thái", key: "status", width: 100, render: (_, invoice) => <Tag color={invoice.status === "POSTED" ? "green" : "gold"}>{invoice.status === "POSTED" ? "Đã ghi sổ" : "Nháp"}</Tag> },
  ];

  const receiptColumns: ColumnsType<Receipt> = [
    { title: "Số phiếu", key: "no", width: 200, render: (_, receipt) => <span className="data-grid-clip data-grid-strong">{receipt.receiptNo}</span> },
    { title: "Ngày nhập", key: "date", width: 100, render: (_, receipt) => dayjs(receipt.receiptDate).format("DD/MM/YYYY") },
    {
      title: "Kho nhận",
      key: "warehouse",
      width: 140,
      render: (_, receipt) => (
        <Tooltip title={receipt.warehouse?.name}>
          <span className="data-grid-clip">{receipt.warehouse?.code ?? "-"}</span>
        </Tooltip>
      ),
    },
    { title: "Số lượng", key: "qty", width: 120, align: "right", render: (_, receipt) => <span className="data-grid-num">{formatQty(receiptQty(receipt))}</span> },
    {
      title: "Trạng thái",
      key: "status",
      width: 130,
      render: (_, receipt) => {
        const meta = RECEIPT_STATUS[receipt.status] ?? { label: receipt.status, color: "default" };
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
  ];

  const profitColumns: ColumnsType<RetailProfitRow> = [
    { title: "Mặt hàng", key: "product", width: 110, render: (_, row) => <span className="data-grid-strong">{row.product?.code ?? row.productId}</span> },
    { title: "Khách đặt", key: "ordered", width: 105, align: "right", render: (_, row) => <span className="data-grid-num">{formatQty(row.orderedQty)}</span> },
    { title: "Đã mua", key: "purchased", width: 105, align: "right", render: (_, row) => <span className="data-grid-num">{formatQty(row.purchasedQty)}</span> },
    {
      title: "Chênh lệch SL",
      key: "variance",
      width: 110,
      align: "right",
      render: (_, row) => (
        <Typography.Text type={row.varianceQty === 0 ? undefined : "warning"}>
          {row.varianceQty > 0 ? "+" : ""}
          {formatQty(row.varianceQty)}
        </Typography.Text>
      ),
    },
    { title: "Doanh thu", key: "revenue", width: 130, align: "right", render: (_, row) => <span className="data-grid-num">{formatMoney(row.revenue)}</span> },
    { title: "Giá vốn", key: "cost", width: 130, align: "right", render: (_, row) => <span className="data-grid-num">{formatMoney(row.cost)}</span> },
    {
      title: "Lãi/lỗ",
      key: "profit",
      width: 130,
      align: "right",
      render: (_, row) => <span className={`data-grid-num data-grid-strong ${row.profit >= 0 ? "lot-money-paid" : "lot-money-due"}`}>{formatMoney(row.profit)}</span>,
    },
  ];

  const tabs = [
    {
      key: "lines",
      label: `Hàng hóa (${order.lines.length})`,
      children: <CommonTable<Line> tableKey="commercial-retail:detail:lines:v2" rowKey="id" pagination={false} columns={lineColumns} dataSource={order.lines} />,
    },
    {
      key: "payments",
      label: `Thanh toán (${requests.length})`,
      children: (
        <>
          <div className="commercial-lot-payment-summary">
            <span>Phải trả <strong>{formatMoney(pay.payableAmount)} đ</strong></span>
            <span>Đã đề nghị <strong>{formatMoney(pay.requestedAmount)} đ</strong></span>
            <span>Đã trả <strong>{formatMoney(pay.paidAmount)} đ</strong></span>
            {pay.unappliedPrepaidAmount > 0 ? <span>Đã trả chờ hóa đơn <strong>{formatMoney(pay.unappliedPrepaidAmount)} đ</strong></span> : null}
            {canRequestPayment ? (
              <Button size="small" type="link" icon={<PlusOutlined />} onClick={() => openPaymentRequestEditor()}>
                Lập đề nghị
              </Button>
            ) : null}
          </div>
          {requests.length ? (
            <CommonTable<PaymentRequest> tableKey="commercial-retail:detail:payments:v2" rowKey="id" pagination={false} columns={requestColumns} dataSource={requests} />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có đề nghị thanh toán" />
          )}
        </>
      ),
    },
    {
      key: "invoices",
      label: `Hóa đơn & công nợ (${order.supplierInvoices.length})`,
      children: (
        <>
          {canCreateInvoice ? (
            <div className="commercial-lot-payment-summary">
              <span>Đã có hóa đơn <strong>{formatQty(q.invoicedQty)}/{formatQty(q.orderedQty)}</strong></span>
              <Button size="small" type="link" icon={<PlusOutlined />} onClick={goInvoice}>Nhận hóa đơn</Button>
            </div>
          ) : null}
          {order.supplierInvoices.length ? (
            <CommonTable<SupplierInvoice> tableKey="commercial-retail:detail:invoices:v2" rowKey="id" pagination={false} columns={invoiceColumns} dataSource={order.supplierInvoices} />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có hóa đơn nhà cung cấp" />
          )}
        </>
      ),
    },
    {
      key: "receipts",
      label: `Nhập kho (${receipts.length})`,
      children: (
        <>
          {canRequestReceipt ? (
            <div className="commercial-lot-payment-summary">
              <span>Còn nhập <strong>{formatQty(q.remainingToReceive)}</strong></span>
              <Button size="small" type="link" icon={<PlusOutlined />} onClick={() => setReceiveOpen(true)}>Đề nghị nhập hàng</Button>
            </div>
          ) : null}
          {receipts.length ? (
            <CommonTable<Receipt> tableKey="commercial-retail:detail:receipts:v2" rowKey="id" pagination={false} columns={receiptColumns} dataSource={receipts} />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có đề nghị nhập hàng nào gửi kho" />
          )}
        </>
      ),
    },
    {
      key: "pnl",
      label: "Lãi lỗ",
      children: pnl.hasSalesOrder ? (
        <>
          <div className="commercial-lot-payment-summary">
            <span>Đơn khách <strong>{order.salesOrder?.orderNo}</strong> · {order.salesOrder?.customer?.code ?? order.salesOrder?.customer?.name}</span>
            <span>Doanh thu <strong>{formatMoney(pnl.revenue)} đ</strong></span>
            <span>Giá vốn <strong>{formatMoney(pnl.cost)} đ</strong></span>
            <span>
              Lãi/lỗ <strong className={pnl.profit >= 0 ? "lot-money-paid" : "lot-money-due"}>{formatMoney(pnl.profit)} đ ({pnl.marginPercent.toFixed(1)}%)</strong>
            </span>
            <span className="data-grid-sub">chưa VAT</span>
          </div>
          <CommonTable<RetailProfitRow> tableKey="commercial-retail:detail:pnl:v2" rowKey="productId" pagination={false} columns={profitColumns} dataSource={pnl.items} />
        </>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Đơn mua này chưa gắn với đơn đặt hàng của khách nên chưa so sánh được" />
      ),
    },
    ...(mobile
      ? [{ key: "dossier", label: "Hồ sơ", children: <LotDossierPanel order={order} kind="retail" tabs={RETAIL_DOSSIER_TABS} open embedded onToggle={() => undefined} onGo={setActiveTab} /> }]
      : []),
    {
      key: "history",
      label: "Lịch sử",
      children: historyQuery.isLoading ? (
        <Spin />
      ) : historyQuery.data?.log.length ? (
        <div className="lot-history">
          {historyQuery.data.log.map((entry, index) => (
            <div key={`${entry.at}-${index}`} className="lot-history-row">
              <span className="lot-history-time">{dayjs(entry.at).format("DD/MM/YYYY HH:mm")}</span>
              <Tag color={entry.type === "DONE" ? "green" : entry.type === "REOPENED" ? "orange" : "default"}>{LOG_EVENT[entry.type] ?? entry.type}</Tag>
              <span className="lot-history-title">{entry.title}</span>
              <span className="data-grid-sub">{DEPARTMENT_LABELS[entry.departmentKey] ?? entry.departmentKey}</span>
              {entry.note ? <span className="data-grid-sub">· {entry.note}</span> : null}
            </div>
          ))}
        </div>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có lịch sử" />
      ),
    },
  ];

  const openTasks = order.openTasks ?? [];

  return (
    <div className="page-shell lot-detail">
      <ArchiveLocation source="purchase" id={id} />
      <div className="lot-detail-header">
        <div className="lot-detail-identity">
          <Button size="small" icon={<ArrowLeftOutlined />} title="Quay lại" onClick={() => navigate("/commercial-purchases/retail")} />
          <Typography.Title level={4} className="lot-detail-title">{order.orderNo}</Typography.Title>
          <RetailLifecycleTag value={order.lifecycle} />
          <span className="lot-detail-meta">
            <Tooltip title={order.supplier.name}><strong>{order.supplier.code}</strong></Tooltip>
            <span>Mã rút {order.releaseCode ?? "-"}</span>
            {order.salesOrder ? (
              <Tooltip title={order.salesOrder.customer?.name}><span>Đơn khách {order.salesOrder.orderNo}</span></Tooltip>
            ) : null}
            <Tooltip title={order.contract?.name}><span>HĐ {order.contract?.code ?? "chưa có"}</span></Tooltip>
          </span>
        </div>
        <Space size={6}>
          {primary ? (
            <Button size="small" type="primary" icon={primary.icon} loading={primary.loading} onClick={primary.run}>
              {primary.label}
            </Button>
          ) : null}
          <Dropdown menu={{ items: menuItems, onClick: onMenu }} trigger={["click"]} placement="bottomRight">
            <Button size="small" icon={<EllipsisOutlined />} aria-label="Thao tác khác" />
          </Dropdown>
        </Space>
      </div>

      <Steps size="small" className="lot-detail-steps" items={stepItems} />

      <div className={`term-detail-body ${dossierOpen || mobile ? "" : "is-collapsed"}`}>
        <div className="term-detail-main lot-detail-main">
          {openTasks.length ? (
            <div className="lot-detail-waiting">
              <span className="data-grid-sub">Đang chờ:</span>
              {openTasks.map((task) => {
                const wait = waitText(task);
                return (
                  <Tooltip key={task.stepKey} title={task.note}>
                    <span className={`lot-detail-waiting-item${wait.late ? " lot-money-due" : ""}`}>
                      <strong>{DEPARTMENT_LABELS[task.departmentKey] ?? task.departmentKey}:</strong> {task.title} · {wait.text}
                    </span>
                  </Tooltip>
                );
              })}
            </div>
          ) : null}

          {invoiceComplete && postedInvoices.length > 0 && Math.abs(pay.invoiceDifferenceAmount) >= 1 && order.lifecycle !== "COMPLETED" ? (
            <Alert
              type="warning"
              showIcon
              message={`Hóa đơn ${pay.invoiceDifferenceAmount > 0 ? "lớn hơn" : "nhỏ hơn"} đơn ${formatMoney(Math.abs(pay.invoiceDifferenceAmount))} đ — kiểm tra lại giá / chiết khấu trên hóa đơn.`}
            />
          ) : null}

          <div className="lot-detail-blocks">
            <section className="lot-detail-block">
              <header>
                <span>Hàng</span>
                <LotQtyLegend labels={RETAIL_QTY_LABELS} />
              </header>
              <div className="lot-detail-figures">
                <Figure label="Đặt" value={formatQty(q.orderedQty)} />
                <Figure label="Có hóa đơn" value={formatQty(q.invoicedQty)} />
                <Figure label="Đã nhập kho" value={formatQty(q.receivedQty)} sub={draftReceipts.length ? `${draftReceipts.length} phiếu chờ kho` : undefined} />
                <Figure label="Còn nhập" value={formatQty(q.remainingToReceive)} strong />
              </div>
              <LotQtyBar quantities={retailQtyValues(q)} labels={RETAIL_QTY_LABELS} />
            </section>
            <section className="lot-detail-block">
              <header>
                <span>Tiền</span>
                <span className="data-grid-sub">Ngày đặt {dayjs(order.orderDate).format("DD/MM/YYYY")}</span>
              </header>
              <div className="lot-detail-figures">
                <Figure
                  label="Giá trị đơn"
                  value={formatMoney(pay.orderAmount)}
                  sub={`trước CK ${formatMoney(financials.beforeDiscount)} · CK ${formatMoney(financials.discount)} · VAT ${formatMoney(financials.tax)}`}
                />
                <Figure label="Hóa đơn" value={postedInvoices.length ? formatMoney(pay.invoicedAmount) : "—"} sub={postedInvoices.length && Math.abs(pay.invoiceDifferenceAmount) >= 1 ? `lệch ${formatMoney(pay.invoiceDifferenceAmount)}` : undefined} />
                <Figure label="Đã trả" value={formatMoney(pay.paidAmount)} sub={pay.unappliedPrepaidAmount > 0 ? `chờ HĐ ${formatMoney(pay.unappliedPrepaidAmount)}` : undefined} />
                <Figure label="Còn phải trả" value={formatMoney(pay.outstandingAmount)} strong danger={pay.outstandingAmount > 0} />
              </div>
            </section>
          </div>

          <Tabs size="small" activeKey={activeTab} onChange={setActiveTab} items={tabs} className="lot-detail-tabs" />
        </div>
        {mobile ? null : <LotDossierPanel order={order} kind="retail" tabs={RETAIL_DOSSIER_TABS} open={dossierOpen} onToggle={toggleDossier} onGo={setActiveTab} />}
      </div>

      <RetailReceiptRequestModal open={receiveOpen} order={order} onClose={() => setReceiveOpen(false)} />

      <Modal
        open={Boolean(paymentRequestEditor)}
        title={paymentRequestEditor?.request ? "Gửi lại đề nghị thanh toán" : "Đề nghị thanh toán"}
        okText={paymentRequestEditor?.request ? "Gửi lại" : "Gửi đề nghị"}
        cancelText="Đóng"
        onCancel={() => setPaymentRequestEditor(null)}
        confirmLoading={createPaymentRequest.isPending || resubmitPaymentRequest.isPending}
        onOk={() => paymentRequestForm.submit()}
        okButtonProps={{ size: "small" }}
        cancelButtonProps={{ size: "small" }}
        destroyOnHidden
        width={480}
      >
        <Form form={paymentRequestForm} layout="vertical" size="small" onFinish={submitPaymentRequest} className="lot-modal-form">
          {paymentRequestEditor?.request ? null : (
            <Form.Item name="amountVnd" label={`Số tiền đề nghị (còn được đề nghị ${formatMoney(pay.unrequestedAmount)} đ)`} rules={[{ required: true, message: "Nhập số tiền đề nghị" }]}>
              <InputNumber
                min={1}
                max={pay.unrequestedAmount}
                precision={0}
                controls={false}
                style={{ width: "100%" }}
                formatter={(value) => `${value ?? ""}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}
                parser={(value) => Number(`${value ?? ""}`.replace(/\./g, "")) as any}
                addonAfter="đ"
              />
            </Form.Item>
          )}
          <PartyBankAccountFields partyId={order.supplier.id} selectAccount={!paymentRequestEditor?.request} />
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea autoSize={{ minRows: 2, maxRows: 3 }} />
          </Form.Item>
        </Form>
      </Modal>
      <PurchaseOrderPrintModal open={printOpen} orderId={order.id} onClose={() => setPrintOpen(false)} />
    </div>
  );
}

function Figure({ label, value, sub, strong, danger }: { label: string; value: React.ReactNode; sub?: string; strong?: boolean; danger?: boolean }) {
  return (
    <div className="lot-figure">
      <span className="lot-figure-label">{label}</span>
      <span className={`lot-figure-value${strong ? " lot-figure-strong" : ""}${danger ? " lot-money-due" : ""}`}>{value}</span>
      {sub ? (
        <Tooltip title={sub}>
          <span className="lot-figure-sub">{sub}</span>
        </Tooltip>
      ) : null}
    </div>
  );
}
