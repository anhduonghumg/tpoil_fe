import { useEffect, useMemo } from "react";
import { Button, Col, DatePicker, Form, Input, InputNumber, Modal, Row, Select, Upload } from "antd";
import { UploadOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useBankAccountsOptions, useGeneralPaymentRequestAction, useRecordGeneralPayment } from "../hooks";
import type { GeneralPaymentRequest } from "../types";
import { uploadFile } from "../../../shared/api/uploads";
import { notify, notifyApiError } from "../../../shared/lib/notification";
import { formatMoney, parseMoneyInput } from "../lib/format";
import "../banking.css";

/**
 * Kiểm tra & chi hồ sơ chi khác: phòng ngân hàng một người nên xem thông tin người nhận và ghi
 * nhận chi trong cùng một hộp (bỏ bước "kiểm tra" riêng).
 */
export function GeneralPaymentModal({ request, onClose }: { request: GeneralPaymentRequest | null; onClose: () => void }) {
  const [form] = Form.useForm();
  const bankAccountsQuery = useBankAccountsOptions();
  const recordMutation = useRecordGeneralPayment();
  const fundingSource = Form.useWatch("fundingSource", form) ?? "OWN_BANK";
  const isDirectDisbursement = fundingSource === "DIRECT_DISBURSEMENT";
  const bankAccounts = useMemo(() => (bankAccountsQuery.data ?? []).filter((item: any) => item.isActive !== false), [bankAccountsQuery.data]);
  const missingAccount = Boolean(request && (!request.beneficiaryAccountNo || !request.beneficiaryBankName));

  useEffect(() => {
    if (!request) return;
    form.resetFields();
    form.setFieldsValue({ fundingSource: "OWN_BANK", amountVnd: Number(request.remainingAmount), paidAt: dayjs() });
  }, [request?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (values: any) => {
    if (!request) return;
    await recordMutation.mutateAsync({ id: request.id, data: { ...values, paidAt: values.paidAt.format("YYYY-MM-DD") } });
    notify.success("Đã ghi nhận chi");
    onClose();
  };

  return (
    <Modal className="banking-modal" open={Boolean(request)} title="Kiểm tra & chi" okText="Ghi nhận đã chi" cancelText="Đóng" onCancel={onClose} onOk={() => form.submit()} confirmLoading={recordMutation.isPending} okButtonProps={{ disabled: missingAccount && !isDirectDisbursement }} destroyOnHidden width={540}>
      {request ? (
        <div className="bank-note" style={{ marginBottom: 10, lineHeight: 1.6 }}>
          <div><b>{request.requestNo}</b> · {request.content} · còn phải chi <b>{formatMoney(request.remainingAmount)} đ</b></div>
          <div>
            Người nhận: <b>{request.beneficiaryName}</b>
            {missingAccount ? <span className="bank-flag is-danger" style={{ marginLeft: 6 }}>Thiếu tài khoản nhận — trả lại để bổ sung</span> : ` · ${request.beneficiaryBankName} · ${request.beneficiaryAccountNo}`}
          </div>
        </div>
      ) : null}
      <Form className="banking-form" form={form} layout="vertical" onFinish={submit}>
        <Form.Item name="fundingSource" label="Nguồn thanh toán" rules={[{ required: true }]}>
          <Select options={[{ value: "OWN_BANK", label: "Vốn tự có — công ty chuyển khoản" }, { value: "DIRECT_DISBURSEMENT", label: "Giải ngân — ngân hàng trả thẳng người nhận" }]} />
        </Form.Item>
        {isDirectDisbursement ? (
          <Row gutter={10}>
            <Col span={12}><Form.Item name="lenderBankName" label="Ngân hàng giải ngân" rules={[{ required: true, message: "Nhập ngân hàng" }]}><Input /></Form.Item></Col>
            <Col span={12}><Form.Item name="disbursementNo" label="Số giấy báo giải ngân" rules={[{ required: true, message: "Nhập số giấy báo" }]}><Input /></Form.Item></Col>
            <Col span={24}><Form.Item name="creditFacilityRef" label="Khế ước / HĐ tín dụng"><Input /></Form.Item></Col>
          </Row>
        ) : (
          <Form.Item name="sourceBankAccountId" label="Tài khoản chi" rules={[{ required: true, message: "Chọn tài khoản chi" }]}>
            <Select showSearch optionFilterProp="label" options={bankAccounts.map((account: any) => ({ value: account.id, label: `${account.bankCode} · ${account.accountNo}` }))} />
          </Form.Item>
        )}
        <Row gutter={10}>
          <Col span={14}>
            <Form.Item name="amountVnd" label="Số tiền" rules={[{ required: true }]}>
              <InputNumber min={0.01} max={Number(request?.remainingAmount ?? 0)} precision={0} style={{ width: "100%" }} formatter={(value) => formatMoney(value)} parser={parseMoneyInput} />
            </Form.Item>
          </Col>
          <Col span={10}>
            <Form.Item name="paidAt" label={isDirectDisbursement ? "Ngày giải ngân" : "Ngày chuyển"} rules={[{ required: true }]}>
              <DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="proofFileUrl" hidden rules={isDirectDisbursement ? [{ required: true, message: "Tải giấy báo giải ngân" }] : []}><Input /></Form.Item>
        <Form.Item name="proofFileName" hidden><Input /></Form.Item>
        <Form.Item label={isDirectDisbursement ? "Giấy báo giải ngân *" : "UNC / giấy báo nợ"}>
          <Upload
            maxCount={1}
            beforeUpload={async (file) => {
              try {
                const url = await uploadFile(file, `general-payment-requests/${request?.requestNo ?? "payment"}`, file.name);
                form.setFieldsValue({ proofFileUrl: url, proofFileName: file.name });
                notify.success("Đã tải chứng từ");
              } catch (error: any) {
                notifyApiError(error, "Không tải được chứng từ");
              }
              return false;
            }}
          >
            <Button size="small" icon={<UploadOutlined />}>Tải chứng từ</Button>
          </Upload>
        </Form.Item>
        <Form.Item name="note" label="Ghi chú"><Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} /></Form.Item>
      </Form>
    </Modal>
  );
}

export type GeneralDecisionAction = "approve" | "reject" | "bankReturn" | "resubmit";

const DECISION_META: Record<GeneralDecisionAction, { title: string; ok: string; reason?: boolean; bankInfo?: boolean }> = {
  approve: { title: "Duyệt hồ sơ chi", ok: "Duyệt" },
  reject: { title: "Từ chối hồ sơ chi", ok: "Từ chối", reason: true },
  bankReturn: { title: "Trả lại hồ sơ chi", ok: "Trả lại", reason: true },
  resubmit: { title: "Bổ sung và gửi lại", ok: "Gửi lại", bankInfo: true },
};

/** Duyệt / từ chối (giám đốc), trả lại (ngân hàng), bổ sung gửi lại hồ sơ chi khác. */
export function GeneralDecisionModal({ request, action, onClose }: { request: GeneralPaymentRequest | null; action: GeneralDecisionAction; onClose: () => void }) {
  const [form] = Form.useForm();
  const actionMutation = useGeneralPaymentRequestAction();
  const meta = DECISION_META[action];

  useEffect(() => {
    if (!request) return;
    form.resetFields();
    form.setFieldsValue({ beneficiaryAccountNo: request.beneficiaryAccountNo, beneficiaryAccountName: request.beneficiaryAccountName, beneficiaryBankName: request.beneficiaryBankName });
  }, [request?.id, action]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (values: any) => {
    if (!request) return;
    await actionMutation.mutateAsync({ id: request.id, action, data: values });
    onClose();
  };

  return (
    <Modal className="banking-modal" open={Boolean(request)} title={meta.title} okText={meta.ok} okButtonProps={meta.reason ? { danger: true } : undefined} cancelText="Đóng" onCancel={onClose} onOk={() => form.submit()} confirmLoading={actionMutation.isPending} destroyOnHidden width={500}>
      {request ? (
        <div className="bank-note" style={{ marginBottom: 10 }}>
          <b>{request.requestNo}</b> · {request.beneficiaryName} · {request.content} · <b>{formatMoney(request.amountVnd)} đ</b>
        </div>
      ) : null}
      <Form className="banking-form" form={form} layout="vertical" onFinish={submit}>
        {meta.bankInfo ? (
          <Row gutter={10}>
            <Col span={8}><Form.Item name="beneficiaryBankName" label="Ngân hàng nhận"><Input /></Form.Item></Col>
            <Col span={8}><Form.Item name="beneficiaryAccountNo" label="Số tài khoản"><Input /></Form.Item></Col>
            <Col span={8}><Form.Item name="beneficiaryAccountName" label="Chủ tài khoản"><Input /></Form.Item></Col>
          </Row>
        ) : null}
        <Form.Item name="note" label={meta.reason ? "Lý do" : "Ghi chú"} rules={meta.reason ? [{ required: true, message: "Nhập lý do" }] : []}>
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
