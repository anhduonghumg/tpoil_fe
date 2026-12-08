import React, { useEffect, useMemo, useRef, useState } from "react";
import { PaymentPlanTag } from "../../banking/ui/PaymentPlanTag";
import {
  Alert,
  Button,
  Dropdown,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Space,
  Spin,
  Steps,
  Tabs,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { MenuProps } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  ArrowLeftOutlined,
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  EditOutlined,
  EllipsisOutlined,
  FileAddOutlined,
  PaperClipOutlined,
  PlusOutlined,
  PrinterOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { PartyBankAccountFields } from "../../../shared/ui/PartyBankAccountFields";
import "../../../shared/ui/page-shell.css";
import {
  useApproveCommercialLot,
  useCancelCommercialLot,
  useCancelLotWithdrawal,
  useCommercialLotDetail,
  useConfirmLotWithdrawal,
  useCreateCommercialLotPaymentRequest,
  useResubmitCommercialLotPaymentRequest,
  useUpdateCommercialLotActualReceived,
} from "../hooks";
import { useWorkflowCase } from "../../workflow/hooks";
import type {
  CommercialLotOrderLine,
  CommercialLotPurchase,
  CommercialLotWithdrawal,
} from "../types";
import LotWithdrawalModal from "../ui/LotWithdrawalModal";
import { LotDossierPanel, type LotDetailTab } from "../ui/LotDossierPanel";
import { useIsMobile } from "../../../shared/ui/mobile";
import { formatMoney, formatQty, LifecycleTag, STOCK_STATE_LABELS } from "../ui/labels";
import { DEPARTMENT_LABELS, LotQtyBar, LotQtyLegend, waitText } from "../ui/lotDisplay";
import "../commercial-lots.css";
import SupplierInvoiceEditor from "../../purchases/ui/SupplierInvoiceEditor";
import { useDeleteSupplierInvoice } from "../../purchases/hooks";
import { extractApiError } from "../../../shared/lib/httpError";
import { notify } from "../../../shared/lib/notification";
import { PurchaseOrderPrintModal } from "../../purchase-order-templates/ui/PurchaseOrderPrintModal";

type PaymentRequest = CommercialLotPurchase["termPaymentRequests"][number];
type SupplierInvoice = CommercialLotPurchase["supplierInvoices"][number];

const WITHDRAWAL_STATUS = {
  DRAFT: { label: "Chờ kho xác nhận", color: "gold" },
  CONFIRMED: { label: "Đã xác nhận", color: "green" },
  CANCELLED: { label: "Đã hủy", color: "default" },
} as const;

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

const LOG_EVENT: Record<string, string> = {
  CREATED: "Tới lượt",
  DONE: "Xong",
  REOPENED: "Làm lại",
  STARTED: "Bắt đầu làm",
  PAUSED: "Tạm dừng",
};

const d = (value?: string | null) => (value ? dayjs(value).format("DD/MM") : "");
const latest = (values: (string | null | undefined)[]) =>
  values.filter((value): value is string => !!value).sort().slice(-1)[0] ?? null;
const paidOf = (request: PaymentRequest) =>
  (request.payments ?? []).reduce((sum, payment) => sum + Number(payment.amountVnd ?? 0), 0);

export default function CommercialLotPurchaseDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // In đơn đặt hàng theo mẫu của NCC (chọn mẫu, sửa câu chữ rồi mở PDF).
  const [printOpen, setPrintOpen] = useState(false);
  const [withdrawalOpen, setWithdrawalOpen] = useState(false);
  const [paymentRequestEditor, setPaymentRequestEditor] = useState<{ request?: PaymentRequest } | null>(null);
  const [actualReceivedOpen, setActualReceivedOpen] = useState(false);
  /** Hộp nhận / sửa hóa đơn NCC (dùng chung với hồ sơ mục 3 và màn hóa đơn). */
  const [invoiceEditor, setInvoiceEditor] = useState<{ invoiceId?: string } | null>(null);
  const deleteInvoice = useDeleteSupplierInvoice();
  const [activeTab, setActiveTab] = useState(searchParams.get("tab") ?? "goods");
  const mobile = useIsMobile();
  // Cột hồ sơ bên phải như màn TERM; nhớ trạng thái mở / thu gọn.
  const [dossierOpen, setDossierOpen] = useState(() => {
    try { return window.localStorage.getItem("commercial-lots:dossier-open") !== "0"; } catch { return true; }
  });
  const toggleDossier = (open: boolean) => {
    setDossierOpen(open);
    try { window.localStorage.setItem("commercial-lots:dossier-open", open ? "1" : "0"); } catch { /* bỏ qua */ }
  };
  const [paymentRequestForm] = Form.useForm();
  const [actualReceivedForm] = Form.useForm();
  const query = useCommercialLotDetail(id);
  const historyQuery = useWorkflowCase(activeTab === "history" ? "COMMERCIAL_LOT" : undefined, id);
  const approveMutation = useApproveCommercialLot(id);
  const cancelMutation = useCancelCommercialLot(id);
  const confirmWithdrawal = useConfirmLotWithdrawal(id!);
  const cancelWithdrawal = useCancelLotWithdrawal(id!);
  const createPaymentRequest = useCreateCommercialLotPaymentRequest(id);
  const resubmitPaymentRequest = useResubmitCommercialLotPaymentRequest(id);
  const updateActualReceived = useUpdateCommercialLotActualReceived(id);
  const order = query.data;

  const financials = useMemo(
    () =>
      (order?.lines ?? []).reduce(
        (summary, line) => {
          const qty = Number(line.orderedQty ?? 0);
          const beforeDiscount = qty * Number(line.unitPrice ?? 0);
          const discount = qty * Number(line.discountAmount ?? 0);
          const net = Math.max(beforeDiscount - discount, 0);
          const tax = net * (Number(line.taxRate ?? 0) / 100);
          return {
            beforeDiscount: summary.beforeDiscount + beforeDiscount,
            discount: summary.discount + discount,
            tax: summary.tax + tax,
          };
        },
        { beforeDiscount: 0, discount: 0, tax: 0 },
      ),
    [order?.lines],
  );

  // Rút hàng theo lượng hóa đơn còn lại; công nợ và thanh toán chạy riêng.
  const active = order?.status === "APPROVED" || order?.status === "IN_PROGRESS";
  const postedInvoices = (order?.supplierInvoices ?? []).filter((invoice) => invoice.status === "POSTED");
  const canWithdraw =
    !!order &&
    active &&
    postedInvoices.length > 0 &&
    order.quantities.withdrawableQty > 0;
  const canRequestPayment =
    !!order && (active || order.status === "COMPLETED") && order.payment.unrequestedAmount > 0;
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

  // Mở từ "Việc của tôi" / danh sách: ?action=pay | withdraw mở luôn hộp thoại tương ứng (một lần).
  const actionDone = useRef(false);
  useEffect(() => {
    if (!order || actionDone.current) return;
    const action = searchParams.get("action");
    if (!action) return;
    actionDone.current = true;
    if (action === "pay" && canRequestPayment) openPaymentRequestEditor();
    if (action === "withdraw" && canWithdraw) setWithdrawalOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete("action");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order]);

  if (query.isLoading) {
    return (
      <div style={{ padding: 48, textAlign: "center" }}>
        <Spin />
      </div>
    );
  }
  if (!order) return <Empty description="Không tìm thấy đơn mua lô" />;

  const q = order.quantities;
  const pay = order.payment;
  const requests = order.termPaymentRequests ?? [];
  const activeRequests = requests.filter((request) => request.status !== "CANCELLED");
  const payments = activeRequests.flatMap((request) => request.payments ?? []);
  const withdrawals = order.commercialLotWithdrawals;
  const draftWithdrawals = withdrawals.filter((withdrawal) => withdrawal.status === "DRAFT");
  const confirmedWithdrawals = withdrawals.filter((withdrawal) => withdrawal.status === "CONFIRMED");
  const actualReceivedQty = order.lines.reduce((sum, line) => sum + Number(line.actualReceivedQty ?? line.orderedQty ?? 0), 0);
  const invoiceComplete = q.invoicedQty >= q.orderedQty;
  const withdrawalComplete = q.orderedQty > 0 && q.withdrawnQty >= q.orderedQty;

  const submitPaymentRequest = async (values: { amountVnd?: number; beneficiaryBankAccountId?: string; beneficiaryAccountNo?: string; note?: string }) => {
    const { amountVnd, beneficiaryBankAccountId, ...rest } = values;
    if (paymentRequestEditor?.request) {
      await resubmitPaymentRequest.mutateAsync({ requestId: paymentRequestEditor.request.id, data: rest });
    } else {
      // Đơn lô đề nghị thanh toán theo đơn, không cần chờ hóa đơn NCC.
      await createPaymentRequest.mutateAsync({ amountVnd, beneficiaryBankAccountId, ...rest });
    }
    setPaymentRequestEditor(null);
  };
  const submitActualReceived = async (values: { lines: Array<{ purchaseOrderLineId: string; actualReceivedQty: number }> }) => {
    await updateActualReceived.mutateAsync(values.lines);
    setActualReceivedOpen(false);
  };
  const openActualReceived = () => {
    actualReceivedForm.setFieldsValue({
      lines: order.lines.map((line) => ({
        purchaseOrderLineId: line.id,
        actualReceivedQty: Number(line.actualReceivedQty ?? line.orderedQty ?? 0),
      })),
    });
    setActualReceivedOpen(true);
  };
  const confirmCancelOrder = () =>
    Modal.confirm({
      title: "Hủy đơn mua lô?",
      okText: "Hủy đơn",
      okButtonProps: { danger: true },
      cancelText: "Đóng",
      onOk: () => cancelMutation.mutateAsync(order.id),
    });
  const goInvoice = () => setInvoiceEditor({});
  const confirmDeleteInvoice = (invoice: SupplierInvoice) =>
    Modal.confirm({
      title: `Xóa hóa đơn ${invoice.invoiceNo}?`,
      content: "Số lượng của hóa đơn trả lại đơn. File hóa đơn vẫn giữ trong hồ sơ.",
      okText: "Xóa",
      okButtonProps: { danger: true },
      cancelText: "Đóng",
      onOk: () =>
        deleteInvoice
          .mutateAsync(invoice.id)
          .then(() => notify.success("Đã xóa hóa đơn"))
          .catch((error) => notify.error(extractApiError(error).message || "Không xóa được hóa đơn")),
    });

  // ---- Một nút chính theo bước đang làm; còn lại vào menu "⋯" ----
  type Action = { key: string; label: string; icon?: React.ReactNode; danger?: boolean; run: () => void; loading?: boolean };
  const actions: Action[] = [];
  if (order.status === "DRAFT") {
    actions.push({ key: "approve", label: "Duyệt đơn", icon: <CheckOutlined />, run: () => approveMutation.mutate(order.id), loading: approveMutation.isPending });
  }
  if (canWithdraw) actions.push({ key: "withdraw", label: "Tạo phiếu rút", icon: <PlusOutlined />, run: () => setWithdrawalOpen(true) });
  if (canRequestPayment) actions.push({ key: "pay", label: "Đề nghị thanh toán", icon: <FileAddOutlined />, run: () => openPaymentRequestEditor() });
  if (canCreateInvoice) actions.push({ key: "invoice", label: "Nhận hóa đơn", icon: <FileAddOutlined />, run: goInvoice });
  const [primary, ...secondary] = actions;
  const menuItems: MenuProps["items"] = [
    ...secondary.map((action) => ({ key: action.key, label: action.label, icon: action.icon })),
    ...(order.supplierInvoices.length === 0 && order.status !== "CANCELLED" ? [{ key: "actual", label: "Cập nhật thực nhận" }] : []),
    { key: "print", label: "In đơn", icon: <PrinterOutlined /> },
    ...(order.status === "DRAFT"
      ? [
          { key: "edit", label: "Sửa đơn" },
          { type: "divider" as const },
          { key: "cancel", label: "Hủy đơn", danger: true },
        ]
      : []),
  ];
  const onMenu: MenuProps["onClick"] = ({ key }) => {
    const action = secondary.find((item) => item.key === key);
    if (action) return action.run();
    if (key === "actual") openActualReceived();
    if (key === "print") setPrintOpen(true);
    if (key === "edit") navigate(`/commercial-purchases/lots/${order.id}/edit`);
    if (key === "cancel") confirmCancelOrder();
  };

  // ---- Thanh bước: thanh toán, hóa đơn và rút hàng có trạng thái riêng ----
  const lastPaidAt = latest(payments.map((payment) => payment.paidAt));
  const lastInvoice = postedInvoices.slice().sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate)).slice(-1)[0];
  const lastConfirmedAt = latest(confirmedWithdrawals.map((withdrawal) => withdrawal.confirmedAt ?? withdrawal.withdrawalDate));
  const cancelled = order.lifecycle === "CANCELLED";
  const approved = order.status !== "DRAFT";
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
      status: invoiceComplete && postedInvoices.length ? ("finish" as const) : approved && !cancelled ? ("process" as const) : ("wait" as const),
      description: postedInvoices.length === 1 && lastInvoice
        ? `HĐ ${lastInvoice.invoiceNo} · ${d(lastInvoice.invoiceDate)}`
        : postedInvoices.length > 1
          ? `${postedInvoices.length} HĐ · ${formatQty(q.invoicedQty)}/${formatQty(q.orderedQty)}`
          : approved ? "Chưa có" : "",
    },
    {
      title: "Rút lô",
      status: withdrawalComplete ? ("finish" as const) : q.withdrawnQty > 0 || canWithdraw ? ("process" as const) : ("wait" as const),
      description: withdrawalComplete
        ? `Rút xong${lastConfirmedAt ? ` · ${d(lastConfirmedAt)}` : ""}`
        : q.withdrawnQty > 0
          ? `Đã rút ${formatQty(q.withdrawnQty)}/${formatQty(q.orderedQty)}`
          : canWithdraw ? "Rút được" : "",
    },
  ];

  // ---- Bảng ----
  const lineColumns: ColumnsType<CommercialLotOrderLine> = [
    {
      title: "Mặt hàng",
      key: "product",
      width: 110,
      render: (_, line) => (
        <Tooltip title={line.product?.name}>
          <span className="data-grid-clip data-grid-strong">{line.product?.code ?? "-"}</span>
        </Tooltip>
      ),
    },
    {
      title: "Kho nhận",
      key: "warehouse",
      width: 110,
      render: (_, line) => {
        const place = line.receivingWarehouse ?? line.plannedReceivingArea;
        return (
          <Tooltip title={place?.name}>
            <span className="data-grid-clip">{place?.code ?? "-"}</span>
          </Tooltip>
        );
      },
    },
    {
      title: "Đặt",
      key: "ordered",
      width: 104,
      align: "right",
      render: (_, line) => (
        <div className="data-grid-stack">
          <span className="data-grid-num">{formatQty(line.orderedQty)}</span>
          {line.actualReceivedQty != null && Number(line.actualReceivedQty) !== Number(line.orderedQty) ? (
            <span className="data-grid-sub">thực nhận {formatQty(line.actualReceivedQty)}</span>
          ) : null}
        </div>
      ),
    },
    {
      title: "Đơn giá",
      key: "price",
      width: 112,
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
      width: 136,
      align: "right",
      render: (_, line) => {
        const net = Number(line.orderedQty ?? 0) * Math.max(Number(line.unitPrice ?? 0) - Number(line.discountAmount ?? 0), 0);
        return <span className="data-grid-num">{formatMoney(net * (1 + Number(line.taxRate ?? 0) / 100))}</span>;
      },
    },
    { title: "Có HĐ", key: "invoiced", width: 100, align: "right", render: (_, line) => <span className="data-grid-num">{formatQty(line.commercialLotPosition?.invoicedQty)}</span> },
    { title: "Đã rút", key: "withdrawn", width: 100, align: "right", render: (_, line) => <span className="data-grid-num">{formatQty(line.commercialLotPosition?.withdrawnQty)}</span> },
    {
      title: "Còn rút",
      key: "remaining",
      width: 100,
      align: "right",
      render: (_, line) => <span className="data-grid-num data-grid-strong">{formatQty(Math.max(Number(line.orderedQty ?? 0) - Number(line.commercialLotPosition?.withdrawnQty ?? 0), 0))}</span>,
    },
    {
      title: "Trạng thái hàng",
      key: "stock",
      width: 130,
      render: (_, line) =>
        line.commercialLotPosition ? (
          STOCK_STATE_LABELS[line.commercialLotPosition.stockState]
        ) : (
          <span className="data-grid-sub">Chưa có hóa đơn</span>
        ),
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
        const reason = request.returnedReason ?? (request.status === "DIRECTOR_REJECTED" ? request.approvalNote : null);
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
    {
      title: "SL",
      key: "qty",
      width: 100,
      align: "right",
      render: (_, invoice) => <span className="data-grid-num">{formatQty((invoice.lines ?? []).reduce((sum, line) => sum + Number(line.actualQty ?? 0), 0))}</span>,
    },
    { title: "Giá trị", key: "total", width: 140, align: "right", render: (_, invoice) => <span className="data-grid-num">{formatMoney(invoice.totalAmount)}</span> },
    {
      title: "Đã trả",
      key: "paid",
      width: 140,
      align: "right",
      render: (_, invoice) => <span className="data-grid-num">{formatMoney(Number(invoice.openItem?.originalAmount ?? 0) - Number(invoice.openItem?.outstandingAmount ?? 0))}</span>,
    },
    { title: "Còn nợ", key: "due", width: 140, align: "right", render: (_, invoice) => <span className="data-grid-num">{formatMoney(invoice.openItem?.outstandingAmount)}</span> },
    {
      title: "Trạng thái",
      key: "status",
      width: 100,
      render: (_, invoice) => <Tag color={invoice.status === "POSTED" ? "green" : "gold"}>{invoice.status === "POSTED" ? "Đã ghi sổ" : "Nháp"}</Tag>,
    },
    {
      title: "",
      key: "actions",
      width: 96,
      render: (_, invoice) => (
        <Space size={2}>
          {invoice.sourceFileUrl ? (
            <Tooltip title={invoice.sourceFileName ?? "File hóa đơn"}>
              <Button size="small" type="text" icon={<PaperClipOutlined />} href={invoice.sourceFileUrl} target="_blank" />
            </Tooltip>
          ) : null}
          {invoice.status === "DRAFT" ? (
            <>
              <Tooltip title="Sửa hóa đơn">
                <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setInvoiceEditor({ invoiceId: invoice.id })} />
              </Tooltip>
              <Tooltip title="Xóa hóa đơn">
                <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => confirmDeleteInvoice(invoice)} />
              </Tooltip>
            </>
          ) : null}
        </Space>
      ),
    },
  ];

  const withdrawalColumns: ColumnsType<CommercialLotWithdrawal> = [
    { title: "Số phiếu", key: "no", width: 140, render: (_, withdrawal) => <span className="data-grid-strong">{withdrawal.withdrawalNo}</span> },
    { title: "Ngày rút", key: "date", width: 120, render: (_, withdrawal) => dayjs(withdrawal.withdrawalDate).format("DD/MM/YYYY HH:mm") },
    {
      title: "Kho nhận",
      key: "warehouse",
      width: 160,
      render: (_, withdrawal) => {
        const warehouses = Array.from(
          new Map(
            withdrawal.lines.map((line) => {
              const warehouse = line.destinationWarehouse ?? withdrawal.destinationWarehouse;
              return [warehouse.id, warehouse];
            }),
          ).values(),
        );
        return (
          <Tooltip title={warehouses.map((warehouse) => warehouse.name).join(", ")}>
            <span className="data-grid-clip">{warehouses.map((warehouse) => warehouse.code).join(", ")}</span>
          </Tooltip>
        );
      },
    },
    {
      title: "Mặt hàng / số lượng",
      key: "lines",
      width: 220,
      render: (_, withdrawal) => (
        <span className="data-grid-clip">
          {withdrawal.lines.map((line) => `${line.commercialLotPosition.product.code}: ${formatQty(line.actualQty)}`).join(" · ")}
        </span>
      ),
    },
    {
      title: "Trạng thái",
      key: "status",
      width: 130,
      render: (_, withdrawal) => <Tag color={WITHDRAWAL_STATUS[withdrawal.status].color}>{WITHDRAWAL_STATUS[withdrawal.status].label}</Tag>,
    },
    {
      title: "",
      key: "actions",
      width: 80,
      render: (_, withdrawal) =>
        withdrawal.status === "DRAFT" ? (
          <Space size={2}>
            <Tooltip title="Xác nhận rút lô (kho)">
              <Button
                size="small"
                type="text"
                icon={<CheckOutlined />}
                loading={confirmWithdrawal.isPending}
                onClick={() =>
                  Modal.confirm({
                    title: "Xác nhận rút lô?",
                    content: "Hệ thống sẽ cộng tồn thực tế vào kho nhận. Thao tác này không thể sửa trực tiếp.",
                    okText: "Xác nhận",
                    cancelText: "Đóng",
                    onOk: () => confirmWithdrawal.mutateAsync(withdrawal.id),
                  })
                }
              />
            </Tooltip>
            <Tooltip title="Hủy phiếu">
              <Button size="small" type="text" danger icon={<CloseOutlined />} loading={cancelWithdrawal.isPending} onClick={() => cancelWithdrawal.mutate(withdrawal.id)} />
            </Tooltip>
          </Space>
        ) : null,
    },
  ];

  const tabBar = (label: string, count?: number) => (count != null ? `${label} (${count})` : label);
  const tabs = [
    {
      key: "goods",
      label: tabBar("Hàng hóa", order.lines.length),
      children: <CommonTable<CommercialLotOrderLine> tableKey="commercial-lots:detail:lines:v2" rowKey="id" pagination={false} columns={lineColumns} dataSource={order.lines} />,
    },
    {
      key: "payment-requests",
      label: tabBar("Thanh toán", requests.length),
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
            <CommonTable<PaymentRequest> tableKey="commercial-lots:detail:payments:v2" rowKey="id" pagination={false} columns={requestColumns} dataSource={requests} />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có đề nghị thanh toán" />
          )}
        </>
      ),
    },
    {
      key: "invoices",
      label: tabBar("Hóa đơn & công nợ", order.supplierInvoices.length),
      children: (
        <>
          {canCreateInvoice ? (
            <div className="commercial-lot-payment-summary">
              <span>Đã có hóa đơn <strong>{formatQty(q.invoicedQty)}/{formatQty(q.orderedQty)}</strong></span>
              <Button size="small" type="link" icon={<PlusOutlined />} onClick={goInvoice}>Nhận hóa đơn</Button>
            </div>
          ) : null}
          {order.supplierInvoices.length ? (
            <CommonTable<SupplierInvoice> tableKey="commercial-lots:detail:invoices:v2" rowKey="id" pagination={false} columns={invoiceColumns} dataSource={order.supplierInvoices} />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có hóa đơn" />
          )}
        </>
      ),
    },
    {
      key: "withdrawals",
      label: tabBar("Rút lô", withdrawals.length),
      children: (
        <>
          {canWithdraw ? (
            <div className="commercial-lot-payment-summary">
              <span>Rút được ngay <strong>{formatQty(q.withdrawableQty)}</strong></span>
              <Button size="small" type="link" icon={<PlusOutlined />} onClick={() => setWithdrawalOpen(true)}>Tạo phiếu rút</Button>
            </div>
          ) : null}
          {withdrawals.length ? (
            <CommonTable<CommercialLotWithdrawal> tableKey="commercial-lots:detail:withdrawals:v2" rowKey="id" pagination={false} columns={withdrawalColumns} dataSource={withdrawals} />
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có lần rút lô" />
          )}
        </>
      ),
    },
    ...(mobile
      ? [{ key: "dossier", label: "Hồ sơ", children: <LotDossierPanel order={order} open embedded onToggle={() => undefined} onGo={(tab: LotDetailTab) => setActiveTab(tab)} /> }]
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
      <div className="lot-detail-header">
        <div className="lot-detail-identity">
          <Button size="small" icon={<ArrowLeftOutlined />} title="Quay lại" onClick={() => navigate("/commercial-purchases/lots")} />
          <Typography.Title level={4} className="lot-detail-title">{order.orderNo}</Typography.Title>
          <LifecycleTag value={order.lifecycle} />
          <span className="lot-detail-meta">
            <Tooltip title={order.supplier.name}><strong>{order.supplier.code}</strong></Tooltip>
            <span>Mã rút {order.releaseCode ?? "-"}</span>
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
            <LotQtyLegend />
          </header>
          <div className="lot-detail-figures">
            <Figure label="Đặt" value={formatQty(q.orderedQty)} sub={actualReceivedQty !== q.orderedQty ? `thực nhận ${formatQty(actualReceivedQty)}` : undefined} />
            <Figure label="Có hóa đơn" value={formatQty(q.invoicedQty)} />
            <Figure label="Đã rút" value={formatQty(q.withdrawnQty)} sub={draftWithdrawals.length ? `${draftWithdrawals.length} phiếu chờ kho` : undefined} />
            <Figure label="Còn rút" value={formatQty(q.remainingToWithdraw)} strong sub={q.withdrawableQty > 0 ? `rút được ngay ${formatQty(q.withdrawableQty)}` : undefined} />
          </div>
          <LotQtyBar quantities={q} />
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
      {mobile ? null : <LotDossierPanel order={order} open={dossierOpen} onToggle={toggleDossier} onGo={(tab: LotDetailTab) => setActiveTab(tab)} />}
      </div>

      <LotWithdrawalModal open={withdrawalOpen} order={order} onClose={() => setWithdrawalOpen(false)} />
      <SupplierInvoiceEditor open={Boolean(invoiceEditor)} poId={order.id} invoiceId={invoiceEditor?.invoiceId} onClose={() => setInvoiceEditor(null)} />

      <Modal
        open={actualReceivedOpen}
        title="Cập nhật số lượng thực nhận"
        okText="Cập nhật"
        cancelText="Đóng"
        onCancel={() => setActualReceivedOpen(false)}
        confirmLoading={updateActualReceived.isPending}
        onOk={() => actualReceivedForm.submit()}
        okButtonProps={{ size: "small" }}
        cancelButtonProps={{ size: "small" }}
        destroyOnHidden
        width={560}
      >
        <Form form={actualReceivedForm} layout="vertical" size="small" onFinish={submitActualReceived}>
          <Form.List name="lines">
            {(fields) => (
              <Space direction="vertical" size={8} style={{ width: "100%" }}>
                {fields.map((field) => {
                  const line = order.lines[field.name];
                  return (
                    <div key={field.key} className="commercial-lot-actual-row">
                      <div>
                        <Typography.Text strong>{line?.product?.code ?? "Mặt hàng"}</Typography.Text>
                        <Typography.Text type="secondary">Đặt mua: {formatQty(line?.orderedQty)}</Typography.Text>
                      </div>
                      <Form.Item name={[field.name, "purchaseOrderLineId"]} hidden><Input /></Form.Item>
                      <Form.Item name={[field.name, "actualReceivedQty"]} rules={[{ required: true, message: "Nhập số lượng thực nhận" }]}>
                        <InputNumber min={0} precision={3} controls={false} style={{ width: 150 }} />
                      </Form.Item>
                    </div>
                  );
                })}
              </Space>
            )}
          </Form.List>
        </Form>
      </Modal>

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
            <Form.Item
              name="amountVnd"
              label={`Số tiền đề nghị (còn được đề nghị ${formatMoney(pay.unrequestedAmount)} đ)`}
              rules={[{ required: true, message: "Nhập số tiền đề nghị" }]}
            >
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
