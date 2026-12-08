import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, DatePicker, Form, Input, InputNumber, Modal, Popconfirm, Select, Skeleton, Space, Tag, Tooltip, Typography } from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined, PrinterOutlined, StopOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs, { type Dayjs } from "dayjs";
import { notify, notifyApiError } from "../../../shared/lib/notification";
import { operationsApi } from "../api";
import { moneyInputProps, numberLabel } from "../ship-charter-common";
import { InsuranceTemplateModal } from "./InsuranceTemplateModal";
import { printPaymentRequest, renderPaymentRequestHtml } from "./renderPaymentRequest";
import type { InsurancePaymentDraft, InsurancePaymentSummary, PaymentPrintContent, PaymentPrintLine } from "./types";
import "./insurance-payments.css";

/** Trạng thái thanh toán của dòng bảo hiểm, theo đúng các bước: KTT duyệt → ngân hàng chi → khớp sao kê. */
export function paymentStatusMeta(payment?: InsurancePaymentSummary | null): { label: string; color: string } {
  if (!payment) return { label: "Chưa đề nghị", color: "default" };
  switch (payment.status) {
    case "PENDING_APPROVAL":
      return { label: "Chờ KTT duyệt", color: "gold" };
    case "REJECTED":
      return { label: "KTT từ chối", color: "red" };
    case "BANK_RETURNED":
      return { label: "NH trả lại", color: "red" };
    case "APPROVED":
    case "BANK_VERIFIED":
      return { label: "Chờ chuyển tiền", color: "blue" };
    case "PARTIALLY_PAID":
      return { label: "Đã chi một phần", color: "blue" };
    case "PAID":
      return payment.reconciled ? { label: "Hoàn tất", color: "green" } : { label: "Đã chi · chờ khớp sao kê", color: "cyan" };
    default:
      return { label: payment.status, color: "default" };
  }
}

export const PaymentStatusTag: React.FC<{ payment?: InsurancePaymentSummary | null }> = ({ payment }) => {
  const meta = paymentStatusMeta(payment);
  const tag = <Tag color={meta.color}>{meta.label}</Tag>;
  if (!payment) return tag;
  return <Tooltip title={[payment.requestNo, payment.reason ? `Lý do: ${payment.reason}` : null].filter(Boolean).join(" · ")}>{tag}</Tooltip>;
};

type LineValues = { content: string; amount?: number | null; vatAmount?: number | null; note?: string };
type FormValues = {
  requestDate: Dayjs;
  paymentDeadline?: Dayjs | null;
  requesterName: string;
  requesterDepartment?: string;
  accountId?: string;
  beneficiaryName: string;
  beneficiaryAccountNo?: string;
  beneficiaryAccountName?: string;
  beneficiaryBankName?: string;
  invoiceNo?: string;
  note?: string;
  title: string;
  place: string;
  recipients: string;
  summary: string;
  lines: LineValues[];
  commitment: string;
  signers: Array<{ title: string; name: string }>;
};

const toNumber = (value: unknown) => (value === null || value === undefined || value === "" ? 0 : Number(value) || 0);

function toPrintContent(values: Partial<FormValues>): PaymentPrintContent {
  const lines: PaymentPrintLine[] = (values.lines ?? []).map((line) => {
    const amount = Math.round(toNumber(line?.amount));
    const vatAmount = Math.round(toNumber(line?.vatAmount));
    return { content: line?.content ?? "", qty: null, unitPrice: null, amount, vatAmount, total: amount + vatAmount, note: line?.note ?? "" };
  });
  return {
    title: values.title ?? "",
    place: values.place ?? "",
    recipients: (values.recipients ?? "").split("\n").map((line) => line.trim()).filter(Boolean),
    summary: values.summary ?? "",
    lines,
    commitment: values.commitment ?? "",
    signers: (values.signers ?? []).filter((signer) => signer?.title?.trim()),
  };
}

function printFields(content: PaymentPrintContent): Partial<FormValues> {
  return {
    title: content.title,
    place: content.place,
    recipients: content.recipients.join("\n"),
    summary: content.summary,
    lines: content.lines.map((line) => ({ content: line.content, amount: line.amount, vatAmount: line.vatAmount, note: line.note })),
    commitment: content.commitment,
    signers: content.signers,
  };
}

/**
 * Lập / xem đề nghị thanh toán phí bảo hiểm của một dòng bảo hiểm.
 * Sửa câu chữ ngay trên phiếu như hộp in đơn đặt hàng; câu chữ mặc định lấy từ mẫu ("Sửa mẫu").
 * Gửi xong: kế toán trưởng nhận việc duyệt → ngân hàng nhận việc chuyển tiền và khớp sao kê.
 */
export function InsurancePaymentModal({ insuranceId, onClose, onSaved, readOnly = false }: { insuranceId?: string | null; onClose: () => void; onSaved?: () => void; /** Chỉ xem/in (KTT, ngân hàng). */ readOnly?: boolean }) {
  const open = Boolean(insuranceId);
  const [form] = Form.useForm<FormValues>();
  const [templateOpen, setTemplateOpen] = useState(false);
  const queryClient = useQueryClient();
  const draftQuery = useQuery<InsurancePaymentDraft>({
    queryKey: ["operations", "insurance-payment", insuranceId],
    queryFn: () => operationsApi.insurancePaymentDraft(insuranceId!),
    enabled: open,
  });
  const draft = draftQuery.data;
  const request = draft?.request ?? null;
  const editable = !readOnly && (!request || request.editable);
  const watched = Form.useWatch([], form) as Partial<FormValues> | undefined;

  useEffect(() => {
    if (!open || !draft) return;
    const source = request ?? draft.defaults;
    const printContent = request?.printContent ?? draft.defaults.printContent;
    const account = draft.accounts.find((item) => item.accountNo === source.beneficiaryAccountNo);
    form.resetFields();
    form.setFieldsValue({
      requestDate: dayjs(source.requestDate),
      paymentDeadline: source.paymentDeadline ? dayjs(source.paymentDeadline) : null,
      requesterName: source.requesterName ?? draft.defaults.requesterName,
      requesterDepartment: source.requesterDepartment ?? draft.defaults.requesterDepartment,
      accountId: account?.id,
      beneficiaryName: source.beneficiaryName,
      beneficiaryAccountNo: source.beneficiaryAccountNo ?? undefined,
      beneficiaryAccountName: source.beneficiaryAccountName ?? undefined,
      beneficiaryBankName: source.beneficiaryBankName ?? undefined,
      invoiceNo: source.invoiceNo ?? undefined,
      note: source.note ?? undefined,
      ...printFields(printContent),
    });
  }, [open, draft, request, form]);

  const saveMutation = useMutation({
    mutationFn: (values: FormValues) =>
      operationsApi.saveInsurancePayment(
        insuranceId!,
        {
          requestDate: values.requestDate.format("YYYY-MM-DD"),
          paymentDeadline: values.paymentDeadline ? values.paymentDeadline.format("YYYY-MM-DD") : undefined,
          requesterName: values.requesterName,
          requesterDepartment: values.requesterDepartment,
          beneficiaryName: values.beneficiaryName,
          beneficiaryAccountNo: values.beneficiaryAccountNo,
          beneficiaryAccountName: values.beneficiaryAccountName,
          beneficiaryBankName: values.beneficiaryBankName,
          invoiceNo: values.invoiceNo,
          note: values.note,
          printContent: toPrintContent(values),
        },
        Boolean(request),
      ),
    onSuccess: async () => {
      notify.success(
        !request ? "Đã gửi đề nghị thanh toán. Kế toán trưởng sẽ nhận việc duyệt." : request.status === "PENDING_APPROVAL" ? "Đã lưu đề nghị thanh toán." : "Đã sửa và gửi duyệt lại.",
      );
      await queryClient.invalidateQueries({ queryKey: ["operations", "insurance-payment", insuranceId] });
      onSaved?.();
      onClose();
    },
    onError: (error) => notifyApiError(error, "Không lưu được đề nghị thanh toán."),
  });

  const content = useMemo(() => toPrintContent(watched ?? {}), [watched]);
  const header = {
    requestNo: request?.requestNo,
    requestDate: watched?.requestDate ? dayjs(watched.requestDate).format("YYYY-MM-DD") : request?.requestDate,
    requesterName: watched?.requesterName,
    requesterDepartment: watched?.requesterDepartment,
    beneficiaryName: watched?.beneficiaryName,
    beneficiaryAccountNo: watched?.beneficiaryAccountNo,
    beneficiaryBankName: watched?.beneficiaryBankName,
  };
  const previewHtml = useMemo(() => renderPaymentRequestHtml(content, header), [content, JSON.stringify(header)]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = content.lines.reduce((sum, line) => sum + line.total, 0);
  const limit = draft ? draft.insurance.premiumAmount + draft.insurance.vatAmount : 0;

  const pickAccount = (accountId?: string) => {
    const account = draft?.accounts.find((item) => item.id === accountId);
    if (!account) return;
    form.setFieldsValue({ beneficiaryName: account.accountName, beneficiaryAccountName: account.accountName, beneficiaryAccountNo: account.accountNo, beneficiaryBankName: account.bankName });
  };

  const reloadFromTemplate = async () => {
    const fresh = await draftQuery.refetch();
    if (fresh.data && !request) form.setFieldsValue(printFields(fresh.data.defaults.printContent));
  };

  // Người lập hủy đề nghị chưa duyệt; KTT/ngân hàng mở ở chế độ chỉ xem nên không thấy nút này.
  const [cancelReason, setCancelReason] = useState("");
  const cancelMutation = useMutation({
    mutationFn: () => operationsApi.cancelInsurancePayment(insuranceId!, cancelReason.trim()),
    onSuccess: async () => {
      notify.success("Đã hủy đề nghị thanh toán.");
      await queryClient.invalidateQueries({ queryKey: ["operations", "insurance-payment", insuranceId] });
      onSaved?.();
      onClose();
    },
    onError: (error) => notifyApiError(error, "Không hủy được đề nghị."),
  });

  const okText = !request ? "Gửi đề nghị" : request.status === "PENDING_APPROVAL" ? "Lưu" : "Lưu & gửi duyệt lại";
  const statusMeta = paymentStatusMeta(request?.payment);
  const reason = request?.status === "REJECTED" ? request.approvalNote : request?.status === "BANK_RETURNED" ? request.returnedReason : null;

  return (
    <Modal
      className="charter-modal insurance-payment-modal"
      open={open}
      centered
      width={1220}
      title={
        <Space size={8}>
          <span>{request ? `Đề nghị thanh toán ${request.requestNo}` : "Lập đề nghị thanh toán phí bảo hiểm"}</span>
          {request ? <Tag color={statusMeta.color}>{statusMeta.label}</Tag> : null}
        </Space>
      }
      onCancel={onClose}
      destroyOnHidden
      footer={
        <div className="insurance-payment-footer">
          {readOnly ? <span /> : <Button size="small" icon={<EditOutlined />} disabled={!editable} onClick={() => setTemplateOpen(true)}>Sửa mẫu</Button>}
          <Space size={6}>
            {request && editable ? (
              <Popconfirm
                title={`Hủy đề nghị ${request.requestNo}?`}
                description={<Input.TextArea autoSize={{ minRows: 2, maxRows: 3 }} style={{ width: 280 }} placeholder="Lý do hủy" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} />}
                okText="Hủy đề nghị"
                cancelText="Không"
                okButtonProps={{ danger: true, size: "small", disabled: !cancelReason.trim(), loading: cancelMutation.isPending }}
                cancelButtonProps={{ size: "small" }}
                onConfirm={() => cancelMutation.mutateAsync()}
                onOpenChange={(visible) => { if (visible) setCancelReason(""); }}
              >
                <Button size="small" danger icon={<StopOutlined />}>Hủy đề nghị</Button>
              </Popconfirm>
            ) : null}
            <Button size="small" onClick={onClose}>Đóng</Button>
            <Button size="small" icon={<PrinterOutlined />} disabled={!draft} onClick={() => { if (!printPaymentRequest(content, header)) notify.warning("Trình duyệt đang chặn cửa sổ in."); }}>In</Button>
            {editable ? <Button size="small" type="primary" loading={saveMutation.isPending} disabled={!draft} onClick={() => form.submit()}>{okText}</Button> : null}
          </Space>
        </div>
      }
    >
      {!draft ? (
        draftQuery.isError ? <Alert type="error" showIcon message="Không tải được dữ liệu đề nghị thanh toán." /> : <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <div className="insurance-payment-body">
          <Form<FormValues> form={form} layout="vertical" size="small" autoComplete="off" disabled={!editable} onFinish={(values) => saveMutation.mutate(values)} className="insurance-payment-form">
            <div className="insurance-payment-context">
              <span>{draft.insurance.charterOrder.termOrderNo || draft.insurance.charterOrder.charterOrderNo}</span>
              <span>{draft.insurance.charterOrder.vesselName || "—"}</span>
              <span>GCN {draft.insurance.policyNo || "—"}</span>
              <span>Phí gồm thuế <b>{numberLabel(limit)} đ</b></span>
            </div>
            {reason ? <Alert type="error" showIcon message={`${request?.status === "REJECTED" ? "KTT từ chối" : "Ngân hàng trả lại"}: ${reason}`} style={{ marginBottom: 8 }} /> : null}
            {!editable && !readOnly ? <Alert type="info" showIcon message="Đề nghị đã được duyệt nên không sửa được nữa; vẫn in được." style={{ marginBottom: 8 }} /> : null}

            <div className="charter-form-grid">
              <div className="charter-modal-section">Thông tin đề nghị</div>
              <Form.Item name="requestDate" label="Ngày đề nghị" rules={[{ required: true }]}><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item>
              <Form.Item name="paymentDeadline" label="Hạn thanh toán"><DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} /></Form.Item>
              <Form.Item name="requesterName" label="Người đề nghị" rules={[{ required: true, message: "Nhập người đề nghị" }]}><Input /></Form.Item>
              <Form.Item name="requesterDepartment" label="Bộ phận"><Input /></Form.Item>
              <div className="charter-modal-section cost">Người thụ hưởng</div>
              <Form.Item name="accountId" label="Tài khoản đã lưu" className="span-all" extra={draft.accounts.length ? undefined : "Công ty bảo hiểm chưa có tài khoản trong danh mục — nhập tay bên dưới."}>
                <Select allowClear placeholder="Chọn tài khoản của công ty bảo hiểm" options={draft.accounts.map((item) => ({ value: item.id, label: `${item.accountNo} · ${item.bankName}${item.isDefault ? " · mặc định" : ""}` }))} onChange={pickAccount} />
              </Form.Item>
              <Form.Item name="beneficiaryName" label="Tên tài khoản thụ hưởng" className="span-all" rules={[{ required: true, message: "Nhập tên người thụ hưởng" }]}><Input /></Form.Item>
              <Form.Item name="beneficiaryAccountNo" label="Số tài khoản" rules={[{ required: true, message: "Ngân hàng cần số tài khoản để chuyển" }]}><Input autoComplete="off" /></Form.Item>
              <Form.Item name="beneficiaryBankName" label="Ngân hàng - chi nhánh" rules={[{ required: true, message: "Nhập ngân hàng" }]}><Input autoComplete="off" placeholder="VD: MB - CN Hải Phòng" /></Form.Item>
              <Form.Item name="invoiceNo" label="Số hóa đơn (nếu có)"><Input /></Form.Item>
              <Form.Item name="note" label="Ghi chú cho kế toán"><Input /></Form.Item>

              <div className="charter-modal-section">Câu chữ trên phiếu</div>
              <Form.Item name="title" label="Tiêu đề"><Input /></Form.Item>
              <Form.Item name="place" label="Nơi lập"><Input /></Form.Item>
              <Form.Item name="recipients" label="Kính gửi (mỗi dòng một nơi nhận)" className="span-all"><Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} /></Form.Item>
              <Form.Item name="summary" label="Đề nghị thanh toán nội dung" className="span-all" rules={[{ required: true, message: "Nhập nội dung đề nghị" }]}><Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} /></Form.Item>
            </div>

            <Form.List name="lines">
              {(fields, { add, remove }) => (
                <div className="insurance-payment-lines">
                  <div className="insurance-payment-lines-head">
                    <span>Các dòng trên bảng</span>
                    <Button size="small" type="link" icon={<PlusOutlined />} onClick={() => add({ content: "", amount: null, vatAmount: null, note: "" })}>Thêm dòng</Button>
                  </div>
                  {fields.map((field, index) => {
                    const line = watched?.lines?.[field.name];
                    return (
                      <div key={field.key} className="insurance-payment-line">
                        {/* Hàng trên: số thứ tự + nội dung + nút xóa; hàng dưới: các ô tiền đủ rộng để đọc hết số. */}
                        <div className="line-top">
                          <span className="no">{index + 1}</span>
                          <Form.Item name={[field.name, "content"]} rules={[{ required: true, message: "Nhập nội dung dòng" }]} className="content"><Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} placeholder="Nội dung" /></Form.Item>
                          <Button size="small" type="text" danger icon={<DeleteOutlined />} disabled={fields.length <= 1} onClick={() => remove(field.name)} aria-label="Xóa dòng" />
                        </div>
                        <div className="line-nums">
                          <Form.Item name={[field.name, "amount"]} label="Thành tiền"><InputNumber {...moneyInputProps} /></Form.Item>
                          <Form.Item name={[field.name, "vatAmount"]} label="Thuế VAT"><InputNumber {...moneyInputProps} /></Form.Item>
                          <Form.Item label="Tổng"><div className="total">{numberLabel(toNumber(line?.amount) + toNumber(line?.vatAmount))}</div></Form.Item>
                          <Form.Item name={[field.name, "note"]} label="Ghi chú"><Input /></Form.Item>
                        </div>
                      </div>
                    );
                  })}
                  <div className={`charter-field-hint${total > limit + 1 ? " is-over" : ""}`}>
                    Tổng đề nghị: <strong>{numberLabel(total)} đ</strong>
                    {total > limit + 1 ? ` — vượt phí bảo hiểm gồm thuế (${numberLabel(limit)} đ)` : total < limit ? ` / phí gồm thuế ${numberLabel(limit)} đ` : ""}
                  </div>
                </div>
              )}
            </Form.List>

            <div className="charter-form-grid">
              <Form.Item name="commitment" label="Câu cam đoan" className="span-all"><Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} /></Form.Item>
            </div>
            <Form.List name="signers">
              {(fields, { add, remove }) => (
                <div className="insurance-payment-signers">
                  <div className="insurance-payment-lines-head">
                    <span>Ô ký</span>
                    <Button size="small" type="link" icon={<PlusOutlined />} disabled={fields.length >= 5} onClick={() => add({ title: "", name: "" })}>Thêm ô ký</Button>
                  </div>
                  {fields.map((field) => (
                    <div key={field.key} className="insurance-payment-signer">
                      <Form.Item name={[field.name, "title"]}><Input placeholder="Chức danh" /></Form.Item>
                      <Form.Item name={[field.name, "name"]}><Input placeholder="Họ tên (để trống nếu ký tay)" /></Form.Item>
                      <Button size="small" type="text" danger icon={<DeleteOutlined />} disabled={fields.length <= 1} onClick={() => remove(field.name)} aria-label="Xóa ô ký" />
                    </div>
                  ))}
                </div>
              )}
            </Form.List>
          </Form>
          <div className="insurance-payment-preview">
            <Typography.Text type="secondary" className="insurance-payment-preview-label">Xem trước bản in</Typography.Text>
            <iframe title="Xem trước phiếu đề nghị thanh toán" srcDoc={previewHtml} />
          </div>
        </div>
      )}
      <InsuranceTemplateModal open={templateOpen} onClose={() => setTemplateOpen(false)} onSaved={() => { setTemplateOpen(false); void reloadFromTemplate(); }} />
    </Modal>
  );
}
