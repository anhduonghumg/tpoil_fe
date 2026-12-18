import { CqtDiffAlert, CqtTag, cqtState } from "./CqtTag";
import { SalesInvoicesApi } from "../api";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  ConfigProvider,
  Descriptions,
  Drawer,
  Dropdown,
  Input,
  Modal,
  Skeleton,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { DownOutlined, FilePdfOutlined, FileTextOutlined, PrinterOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import {
  useCancelInvoice,
  useUpdateInvoiceReasonCode,
  useIssueInvoice,
  useSalesInvoiceDetail,
  useViewInvoiceDocument,
  useDownloadInvoiceFile,
  openBlankTab,
} from "../hooks";
import type { SalesInvoiceIssuance, SalesInvoiceLine } from "../types";
import { formatMoney, formatQty, INVOICE_DOC_TYPE_LABELS, INVOICE_STATUS_LABELS, InvoiceStatusTag } from "./labels";
import { CustomerPrintModal } from "../../sales-print-templates/ui/CustomerPrintModal";
import { IssueInvoiceModal } from "./IssueInvoiceModal";
import { InvoiceCorrectionModal, type InvoiceCorrectionMode } from "./InvoiceCorrectionModal";
import { AdjustReplaceReasonSelect, adjustReplaceReasonLabel } from "./adjustReplaceReasons";
import { extractApiError } from "../../../shared/lib/httpError";
import { useIsMobile } from "../../../shared/ui/mobile";
import "../sales-invoices.css";

/** Backend bắt buộc có lý do hủy; nháp bỏ đi thì lý do lúc nào cũng là câu này. */
const DISCARD_DRAFT_REASON = "Hủy nháp, trả chứng từ về Chưa xuất HĐ";

/** Thao tác mở sẵn khi vào từ menu "Xử lý" ở danh sách hóa đơn. */
export type InvoiceDrawerAction = InvoiceCorrectionMode | "CANCEL";

export function SalesInvoiceDrawer({
  id,
  open,
  onClose,
  initialAction,
}: {
  id?: string;
  open: boolean;
  onClose: () => void;
  initialAction?: InvoiceDrawerAction;
}) {
  const navigate = useNavigate();
  const { can } = useCan();
  const mobile = useIsMobile();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [deliveryPrintOpen, setDeliveryPrintOpen] = useState(false);
  /** Hộp xác nhận trước khi gửi chứng từ ra ngoài; giữ cờ "thử lại" để đổi nhãn. */
  const [confirmIssue, setConfirmIssue] = useState<false | { isRetry: boolean }>(false);
  const [correctionMode, setCorrectionMode] = useState<InvoiceCorrectionMode | null>(null);

  const detailQuery = useSalesInvoiceDetail(open ? id : undefined);
  const invoice = detailQuery.data;
  const issueMutation = useIssueInvoice(id);
  const cancelMutation = useCancelInvoice(id);
  const reasonCodeMutation = useUpdateInvoiceReasonCode(id);
  const viewDocumentMutation = useViewInvoiceDocument();
  const downloadFileMutation = useDownloadInvoiceFile();
  const isDraft = invoice?.status === "DRAFT";
  /** Khoản phải thu còn hiệu lực; dòng đã hủy (VOIDED) không tính là một đợt. */
  const activeReceivables = (invoice?.receivableItems ?? []).filter((item) => item.status !== "VOIDED");
  /** Nháp điều chỉnh / thay thế: bỏ đi thì hóa đơn cũ vẫn hiệu lực, không có gì "trả về". */
  const isCorrectionDraft = isDraft && invoice?.documentType !== "ORIGINAL";
  const correction = invoice?.correction;
  /** Bảng kê giao nhận chỉ có ở hóa đơn đơn lô đã phát hành (cả lô hoặc theo lần rút). */
  const canPrintDeliveries = Boolean(
    invoice?.status === "ISSUED" &&
      invoice.documentType !== "ADJUSTMENT" &&
      (invoice.withdrawalRequest || invoice.salesOrder?.kind === "LOT") &&
      can(PERMS.SALES_VIEW),
  );
  /** Hóa đơn đang thay chỗ hóa đơn này (khi nó đã bị thay thế). */
  // Mở sẵn form theo thao tác chọn ở danh sách — một lần cho mỗi lần mở; không làm được thì nói lý do.
  const handledAction = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      handledAction.current = null;
      return;
    }
    if (!initialAction || !invoice || invoice.id !== id) return;
    const key = `${invoice.id}:${initialAction}`;
    if (handledAction.current === key) return;
    handledAction.current = key;
    if (initialAction === "CANCEL") {
      setCancelOpen(true);
      return;
    }
    const options = invoice.correction;
    const allowed = initialAction === "ADJUSTMENT" ? options?.canAdjust : options?.canReplace;
    if (allowed) setCorrectionMode(initialAction);
    else
      Modal.info({
        title: initialAction === "ADJUSTMENT" ? "Chưa lập được hóa đơn điều chỉnh" : "Chưa lập được hóa đơn thay thế",
        content:
          options?.blockedReason ??
          (initialAction === "ADJUSTMENT" ? options?.adjustReason : options?.replaceReason) ??
          "Hóa đơn không còn hiệu lực để xử lý.",
      });
  }, [open, initialAction, invoice, id]);
  const replacedBy = (invoice?.corrections ?? []).find(
    (row) => row.documentType === "REPLACEMENT" && (row.status === "ISSUED" || row.status === "REPLACED"),
  );

  const requestIssue = async (isRetry: boolean, overrideMissingPurchaseInvoice = false) => {
    if (!invoice) return;
    try {
      await issueMutation.mutateAsync({
        invoiceId: invoice.id,
        isRetry,
        overrideMissingPurchaseInvoice: overrideMissingPurchaseInvoice || undefined,
      });
      setConfirmIssue(false);
    } catch (error) {
      // Bộ lọc lỗi của backend đưa mã xuống `error.code` nhưng giữ câu thông báo ở
      // `message` ngoài cùng, nên đọc mã và đọc lời phải bằng hai đường khác nhau.
      const apiError = extractApiError(error);
      if (apiError.code === "PURCHASE_INVOICE_CONFIRMATION_REQUIRED") {
        setConfirmIssue(false);
        Modal.confirm({
          title: "Chưa có hóa đơn đầu vào",
          content: apiError.message,
          okText: "Xác nhận phát hành",
          cancelText: "Dừng lại",
          onOk: () => requestIssue(isRetry, true),
        });
        return;
      }
      // Mọi lỗi còn lại đã được hook báo bằng toast; giữ hộp mở để bấm lại được.
    }
  };

  const lineColumns: ColumnsType<SalesInvoiceLine> = [
    { title: "#", dataIndex: "lineNo", width: 44 },
    { title: "Nội dung", dataIndex: "description" },
    {
      title: "SL",
      dataIndex: "qty",
      width: 100,
      align: "right",
      render: (value, line) => `${formatQty(value)} ${line.uom}`,
    },
    {
      title: "Đơn giá HĐ (sau CK)",
      dataIndex: "unitPrice",
      width: 110,
      align: "right",
      render: (_, line) => {
        const qty = Number(line.qty ?? 0);
        const netUnitPrice = qty > 0 ? Number(line.netAmount) / qty : Number(line.unitPrice ?? 0);
        const paymentUnitPrice = qty > 0 ? Number(line.lineTotal) / qty : netUnitPrice;
        return (
          <Tooltip title={`Giá gốc: ${formatMoney(line.unitPrice)} · Đơn giá thanh toán sau VAT: ${formatMoney(paymentUnitPrice)}`}>
            {formatMoney(netUnitPrice)}
          </Tooltip>
        );
      },
    },
    {
      title: "Chiết khấu",
      dataIndex: "discountAmount",
      width: 100,
      align: "right",
      render: (value) => formatMoney(value),
    },
    {
      // taxRate lưu dạng phân số 0..1, hiển thị ra phần trăm.
      title: "Thuế",
      dataIndex: "taxRate",
      width: 80,
      align: "right",
      render: (value, line) =>
        line.taxRateName ?? (value == null ? "KCT" : `${Number(value) * 100}%`),
    },
    {
      title: "Tiền thuế",
      dataIndex: "taxAmount",
      width: 110,
      align: "right",
      render: (value) => formatMoney(value),
    },
    {
      title: "Thành tiền",
      dataIndex: "lineTotal",
      width: 120,
      align: "right",
      render: (value) => <strong>{formatMoney(value)}</strong>,
    },
  ];

  const issuanceColumns: ColumnsType<SalesInvoiceIssuance> = [
    { title: "Lần", dataIndex: "attempt", width: 55 },
    { title: "Hành động", dataIndex: "action", width: 130 },
    {
      title: "Kết quả",
      dataIndex: "status",
      width: 110,
      render: (value: string) => (
        <Tag color={value === "SUCCESS" ? "green" : value === "STARTED" ? "gold" : "red"}>
          {value}
        </Tag>
      ),
    },
    { title: "HTTP", dataIndex: "httpStatus", width: 70 },
    {
      title: "Lỗi",
      key: "error",
      render: (_, row) =>
        row.errorCode || row.errorMessage ? (
          <Typography.Text type="danger" style={{ fontSize: 12 }}>
            {row.errorCode ? `[${row.errorCode}] ` : ""}
            {row.errorMessage ?? ""}
          </Typography.Text>
        ) : (
          "—"
        ),
    },
    {
      title: "Bắt đầu",
      dataIndex: "startedAt",
      width: 150,
      render: (value: string) => dayjs(value).format("DD/MM/YYYY HH:mm:ss"),
    },
  ];

  const actions =
        invoice &&
        can(PERMS.SALES_INVOICE_ISSUE) && (
          <Space size={mobile ? 6 : 8} wrap className={mobile ? "invoice-drawer-mobile-actions" : undefined}>
            {(invoice.status === "DRAFT" || invoice.status === "PENDING_ISSUE") && (
              <Button
                type="primary"
                loading={issueMutation.isPending}
                onClick={() => setConfirmIssue({ isRetry: invoice.status === "PENDING_ISSUE" })}
              >
                {invoice.status === "PENDING_ISSUE" ? "Kiểm tra lại" : "Phát hành"}
              </Button>
            )}
            {invoice.status === "ISSUE_FAILED" && (
              <Button
                type="primary"
                loading={issueMutation.isPending}
                onClick={() => setConfirmIssue({ isRetry: true })}
              >
                Thử lại
              </Button>
            )}
            {invoice.status === "DRAFT" && (
              <Button
                danger
                onClick={() => {
                  setCancelReason(DISCARD_DRAFT_REASON);
                  setCancelOpen(true);
                }}
              >
                {isCorrectionDraft ? "Hủy nháp" : "Trả về chưa xuất HĐ"}
              </Button>
            )}
            {invoice.status === "ISSUED" && (
              <>
                {correction && (
                  <Dropdown
                    trigger={["click"]}
                    menu={{
                      items: [
                        {
                          key: "ADJUSTMENT",
                          label: (
                            <Tooltip title={correction.adjustReason ?? correction.blockedReason ?? undefined} placement="left">
                              Lập HĐ điều chỉnh
                            </Tooltip>
                          ),
                          disabled: !correction.canAdjust,
                        },
                        {
                          key: "REPLACEMENT",
                          label: (
                            <Tooltip title={correction.replaceReason ?? correction.blockedReason ?? undefined} placement="left">
                              Lập HĐ thay thế
                            </Tooltip>
                          ),
                          disabled: !correction.canReplace,
                        },
                      ],
                      onClick: ({ key }) => setCorrectionMode(key as InvoiceCorrectionMode),
                    }}
                  >
                    <Button>
                      Xử lý hóa đơn <DownOutlined />
                    </Button>
                  </Dropdown>
                )}
                <Button
                  type="primary"
                  icon={<FilePdfOutlined />}
                  loading={viewDocumentMutation.isPending}
                  onClick={() =>
                    viewDocumentMutation.mutate({ invoiceId: invoice.id, tab: openBlankTab() })
                  }
                >
                  Xem hóa đơn
                </Button>
                <Button
                  icon={<FileTextOutlined />}
                  loading={downloadFileMutation.isPending}
                  onClick={() => downloadFileMutation.mutate({ invoiceId: invoice.id, type: "xml" })}
                >
                  Tải XML
                </Button>
              </>
            )}
            {invoice.status === "REPLACED" && (
              <Button
                icon={<FilePdfOutlined />}
                loading={viewDocumentMutation.isPending}
                onClick={() => viewDocumentMutation.mutate({ invoiceId: invoice.id, tab: openBlankTab() })}
              >
                Xem hóa đơn
              </Button>
            )}
          </Space>
        );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={mobile ? "100%" : 900}
      className={mobile ? "invoice-drawer-mobile" : undefined}
      title={invoice ? `Hóa đơn ${invoice.misaInvoiceNo ?? invoice.invoiceNoInternal}` : "Hóa đơn"}
      extra={mobile ? undefined : actions}
      footer={mobile && actions ? actions : undefined}
    >
      <ConfigProvider componentSize={mobile ? "small" : undefined}>
      {detailQuery.isLoading || !invoice ? (
        <Skeleton active />
      ) : (
        <>
          {invoice.status === "ISSUE_FAILED" && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 12 }}
              message={(() => {
                // Lý do MISA từ chối ở lần gửi gần nhất — kế toán cần thấy ngay, không phải dò nhật ký.
                const last = (invoice.issuances ?? []).find((row) => row.errorMessage || row.errorCode);
                return last
                  ? `Phát hành lỗi: ${last.errorMessage ?? last.errorCode}${last.errorCode && last.errorMessage ? ` (${last.errorCode})` : ""}`
                  : "Phát hành lỗi";
              })()}
              description="Bấm Thử lại để tra cứu trên MISA trước. Nếu lần gửi trước chưa rõ kết quả, hệ thống sẽ dừng và yêu cầu kiểm tra."
            />
          )}

          {invoice.status === "REPLACED" && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 12 }}
              message={`Hóa đơn đã bị thay thế${replacedBy ? ` bởi HĐ ${replacedBy.misaInvoiceNo ?? replacedBy.invoiceNoInternal}` : ""}${replacedBy?.invoiceDate ? ` ngày ${dayjs(replacedBy.invoiceDate).format("DD/MM/YYYY")}` : ""}`}
              description="Hóa đơn không còn hiệu lực. Công nợ còn lại đã chuyển sang hóa đơn thay thế; tiền khách đã trả vẫn ghi trên hóa đơn này."
            />
          )}
          {invoice.status === "ISSUED" && correction?.pendingRequest && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message={`Phiếu điều chỉnh ${correction.pendingRequest.adjustmentNo} đang chờ quản lý duyệt`}
              description="Duyệt xong hệ thống sửa đơn và dựng hóa đơn nháp ở tab Xuất nháp."
              action={
                invoice.salesOrder ? (
                  <Button size="small" onClick={() => navigate(`/sales/orders/${invoice.salesOrder!.id}`)}>
                    Mở đơn
                  </Button>
                ) : undefined
              }
            />
          )}
          <CqtDiffAlert invoice={invoice} />
          {invoice.accountingChange ? <Alert type={invoice.accountingChange.status === "REJECTED" ? "warning" : "info"} showIcon message={invoice.accountingChange.status === "PENDING" ? "Có thay đổi chờ sale/quản lý xác nhận lại" : invoice.accountingChange.status === "CONFIRMED" ? "Thay đổi đã được xác nhận lại" : "Quản lý từ chối xác nhận thay đổi"} action={<Button size="small" onClick={() => navigate(`/sales/invoice-changes/${invoice.id}`)}>Xem trước / sau</Button>} style={{ marginBottom: 12 }} /> : null}
          <Descriptions size="small" column={mobile ? 1 : 2} style={{ marginBottom: 12 }}>
            <Descriptions.Item label="Trạng thái">
              <Space size={4} wrap>
                <InvoiceStatusTag status={invoice.status} />
                <Tag>{INVOICE_DOC_TYPE_LABELS[invoice.documentType] ?? invoice.documentType}</Tag>
                {invoice.adjustmentDirection && (
                  <Tag color={invoice.adjustmentDirection === "DECREASE" ? "volcano" : "blue"}>
                    {invoice.adjustmentDirection === "DECREASE" ? "Điều chỉnh giảm" : "Điều chỉnh tăng"}
                  </Tag>
                )}
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Số MISA">
              {invoice.misaInvoiceNo ?? "—"}
              {invoice.misaSerial ? ` (${invoice.misaSerial})` : ""}
            </Descriptions.Item>
            {invoice.issuedAt ? (
              <Descriptions.Item label="Trên CQT">
                {cqtState(invoice, invoice.cqtSyncedAt) ? (
                  <>
                    <CqtTag invoice={invoice} syncedAt={invoice.cqtSyncedAt} />
                    {invoice.cqt?.cqtCode ? <span style={{ marginInlineStart: 6 }}>Mã {invoice.cqt.cqtCode}</span> : null}
                  </>
                ) : (
                  <span style={{ color: "#8c8c8c" }}>{invoice.cqtSyncedAt ? "Chờ đồng bộ" : "Chưa đối chiếu với bản trên MISA"}</span>
                )}
              </Descriptions.Item>
            ) : null}
            <Descriptions.Item label="Người mua">{invoice.buyerName}</Descriptions.Item>
            <Descriptions.Item label="MST">{invoice.buyerTaxCode ?? "—"}</Descriptions.Item>
            <Descriptions.Item label="Chứng từ nguồn">
              {invoice.salesOrder ? (
                <Button
                  type="link"
                  style={{ padding: 0 }}
                  onClick={() => navigate(`/sales/orders/${invoice.salesOrder!.id}`)}
                >
                  {invoice.salesOrder.orderNo}
                </Button>
              ) : (
                (invoice.withdrawalRequest?.requestNo ?? "—")
              )}
            </Descriptions.Item>
            {invoice.originalInvoice && (
              <Descriptions.Item label={invoice.documentType === "REPLACEMENT" ? "Thay thế cho HĐ" : "Điều chỉnh cho HĐ"}>
                {invoice.originalInvoice.misaInvoiceNo ?? invoice.originalInvoice.invoiceNoInternal} —{" "}
                {dayjs(invoice.originalInvoice.invoiceDate).format("DD/MM/YYYY")}
                {invoice.salesOrderAdjustment ? ` · phiếu ${invoice.salesOrderAdjustment.adjustmentNo}` : ""}
              </Descriptions.Item>
            )}
            {invoice.documentType !== "ORIGINAL" && (
              <Descriptions.Item label="Lý do theo CQT" span={2}>
                {(invoice.status === "DRAFT" || invoice.status === "ISSUE_FAILED") && can(PERMS.SALES_INVOICE_ISSUE) ? (
                  <AdjustReplaceReasonSelect
                    size="small"
                    mode={invoice.documentType}
                    value={invoice.adjustReplaceReasonCode}
                    disabled={reasonCodeMutation.isPending}
                    onChange={(code) => reasonCodeMutation.mutate(code)}
                    style={{ width: "100%", maxWidth: 520 }}
                  />
                ) : (
                  adjustReplaceReasonLabel(invoice.adjustReplaceReasonCode)
                )}
              </Descriptions.Item>
            )}
            {(invoice.correctionReason || invoice.agreementNo) && (
              <Descriptions.Item label="Lý do / biên bản" span={2}>
                {invoice.correctionReason ?? "—"}
                {invoice.agreementNo
                  ? ` · Biên bản ${invoice.agreementNo}${invoice.agreementDate ? ` ngày ${dayjs(invoice.agreementDate).format("DD/MM/YYYY")}` : ""}`
                  : ""}
              </Descriptions.Item>
            )}
            {canPrintDeliveries && (
              <Descriptions.Item label="Bảng kê giao nhận">
                <Button size="small" icon={<PrinterOutlined />} onClick={() => setDeliveryPrintOpen(true)}>
                  In bảng kê
                </Button>
              </Descriptions.Item>
            )}
            <Descriptions.Item label="Ngày hóa đơn">
              {dayjs(invoice.invoiceDate).format("DD/MM/YYYY")}
            </Descriptions.Item>
            <Descriptions.Item label="Hạn thanh toán">
              {invoice.dueDate ? dayjs(invoice.dueDate).format("DD/MM/YYYY") : "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Phát hành lúc">
              {invoice.issuedAt ? dayjs(invoice.issuedAt).format("DD/MM/YYYY HH:mm") : "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Tổng tiền">
              <strong>
                {formatMoney(invoice.grandTotal)} {invoice.currency}
              </strong>
            </Descriptions.Item>
            <Descriptions.Item label="Còn phải thu">
              {activeReceivables.length
                ? `${formatMoney(
                    activeReceivables.reduce(
                      (sum, item) => sum + Number(item.outstandingAmount),
                      0,
                    ),
                  )}${activeReceivables.length > 1 ? ` (${activeReceivables.length} đợt)` : ""}`
                : "—"}
            </Descriptions.Item>
          </Descriptions>

          {mobile ? (
            <div className="invoice-mobile-lines">
              {(invoice.lines ?? []).map((line) => {
                const qty = Number(line.qty ?? 0);
                const netUnitPrice = qty > 0 ? Number(line.netAmount) / qty : Number(line.unitPrice ?? 0);
                return (
                  <div className="invoice-mobile-line" key={line.id}>
                    <strong>{line.description}</strong>
                    <span>{formatMoney(line.lineTotal)}</span>
                    <small>
                      {formatQty(line.qty)} {line.uom} × {formatMoney(netUnitPrice)} · Thuế{" "}
                      {line.taxRateName ?? (line.taxRate == null ? "KCT" : `${Number(line.taxRate) * 100}%`)}
                    </small>
                  </div>
                );
              })}
              <div className="invoice-mobile-line">
                <strong>Tổng cộng</strong>
                <span><strong>{formatMoney(invoice.grandTotal)}</strong></span>
                <small>Tiền thuế {formatMoney(invoice.taxTotal)}</small>
              </div>
            </div>
          ) : (
          <Table<SalesInvoiceLine>
            rowKey="id"
            size="small"
            pagination={false}
            columns={lineColumns}
            dataSource={invoice.lines ?? []}
            scroll={{ x: 900 }}
            summary={() => (
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={6} align="right">
                  <strong>Tổng cộng</strong>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={1} align="right">
                  <strong>{formatMoney(invoice.taxTotal)}</strong>
                </Table.Summary.Cell>
                <Table.Summary.Cell index={2} align="right">
                  <strong>{formatMoney(invoice.grandTotal)}</strong>
                </Table.Summary.Cell>
              </Table.Summary.Row>
            )}
          />
          )}

          {(invoice.corrections ?? []).length > 0 && (
            <div style={{ marginTop: 12 }}>
              <Typography.Text strong>Chứng từ điều chỉnh / thay thế</Typography.Text>
              <ul style={{ margin: "8px 0 0", paddingInlineStart: 18 }}>
                {(invoice.corrections ?? []).map((correction) => (
                  <li key={correction.id}>
                    {correction.misaInvoiceNo ?? correction.invoiceNoInternal} —{" "}
                    {INVOICE_DOC_TYPE_LABELS[correction.documentType] ?? correction.documentType}
                    {correction.adjustmentDirection === "DECREASE"
                      ? " giảm"
                      : correction.adjustmentDirection === "INCREASE"
                        ? " tăng"
                        : ""}
                    {correction.grandTotal ? ` ${formatMoney(correction.grandTotal)}` : ""} (
                    {INVOICE_STATUS_LABELS[correction.status] ?? correction.status})
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(invoice.issuances ?? []).length > 0 && (
            <div style={{ marginTop: 16 }}>
              <Typography.Text strong>Nhật ký gọi MISA</Typography.Text>
              <Table<SalesInvoiceIssuance>
                rowKey="id"
                size="small"
                pagination={false}
                style={{ marginTop: 8 }}
                columns={issuanceColumns}
                dataSource={invoice.issuances ?? []}
                scroll={{ x: mobile ? 640 : 800 }}
              />
            </div>
          )}
        </>
      )}
      </ConfigProvider>

      <IssueInvoiceModal
        loadMisaPreview={invoice ? () => SalesInvoicesApi.draftMisaPreview(invoice.id) : undefined}
        open={Boolean(confirmIssue)}
        invoice={invoice}
        loading={issueMutation.isPending}
        isRetry={confirmIssue ? confirmIssue.isRetry : false}
        onCancel={() => setConfirmIssue(false)}
        onConfirm={() => void requestIssue(confirmIssue ? confirmIssue.isRetry : false)}
      />

      {invoice && deliveryPrintOpen && (
        <CustomerPrintModal
          open
          kind="LOT_DELIVERY_LIST"
          customer={invoice.customer}
          initial={{ invoiceId: invoice.id }}
          onClose={() => setDeliveryPrintOpen(false)}
        />
      )}

      {invoice && correctionMode && (
        <InvoiceCorrectionModal
          invoice={invoice}
          mode={correctionMode}
          open={Boolean(correctionMode)}
          onClose={() => setCorrectionMode(null)}
        />
      )}

      <Modal
        open={cancelOpen}
        title={
          isCorrectionDraft
            ? `Hủy nháp ${invoice?.invoiceNoInternal ?? ""}`
            : isDraft
            ? `Trả ${invoice?.invoiceNoInternal ?? "chứng từ"} về Chưa xuất HĐ`
            : `Hủy hóa đơn ${invoice?.misaInvoiceNo ?? invoice?.invoiceNoInternal ?? ""}`
        }
        okText={isCorrectionDraft ? "Hủy nháp" : isDraft ? "Trả về chưa xuất HĐ" : "Hủy hóa đơn"}
        cancelText="Đóng"
        okButtonProps={{ danger: true, disabled: !cancelReason.trim() }}
        confirmLoading={cancelMutation.isPending}
        onCancel={() => setCancelOpen(false)}
        onOk={async () => {
          if (!invoice) return;
          await cancelMutation.mutateAsync({
            invoiceId: invoice.id,
            reason: cancelReason.trim(),
          });
          setCancelOpen(false);
          setCancelReason("");
          // Nháp bỏ đi thì không còn gì để xem — đóng luôn, người dùng quay lại danh sách.
          if (isDraft) onClose();
        }}
      >
        {isDraft && (
          <Alert
            showIcon
            type="info"
            style={{ marginBottom: 12 }}
            message="Bản nháp này chưa gửi sang MISA"
            description={
              isCorrectionDraft
                ? "Hủy nháp không đụng gì tới bên ngoài. Hóa đơn cũ vẫn còn hiệu lực như trước."
                : "Hủy nháp không đụng gì tới bên ngoài. Chứng từ nguồn quay lại tab “Chưa xuất HĐ” và dựng lại hóa đơn được bình thường."
            }
          />
        )}
        <Input.TextArea
          rows={3}
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
          placeholder={isDraft ? "Lý do hủy nháp (bắt buộc)" : "Lý do hủy (bắt buộc)"}
        />
      </Modal>
    </Drawer>
  );
}
