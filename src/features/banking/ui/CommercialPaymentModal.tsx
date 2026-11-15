import { useEffect, useMemo } from "react";
import { Alert, Button, Col, DatePicker, Form, Input, InputNumber, Modal, Row, Select, Upload } from "antd";
import { UploadOutlined } from "@ant-design/icons";
import { useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { bankingKeys, useBankAccountsOptions } from "../hooks";
import { useRecordCommercialLotPayment } from "../../commercial-lots/hooks";
import type { PaymentPlanLine, PaymentPlanRequest } from "../types";
import { uploadFile } from "../../../shared/api/uploads";
import { notify, notifyApiError } from "../../../shared/lib/notification";
import { dateText, formatMoney, parseMoneyInput } from "../lib/format";
import "../banking.css";

const lineLabel = (line: PaymentPlanLine, index: number) =>
  `Đợt ${index + 1} · ${dateText(line.plannedDate)} · còn ${formatMoney(line.remainingAmount)} đ · ${line.bankAccount ? `${line.bankAccount.bankCode} ${line.bankAccount.accountNo}` : ""} · ${line.method === "DISBURSEMENT" ? "Giải ngân" : "Chuyển khoản"}`;

/**
 * Ghi nhận đã chi một đợt Mua TM (cách A: chuyển xong bấm luôn). Không bấm cũng được: import sao kê
 * rồi khớp ở Đối soát sao kê sẽ ghi nhận chi từ chính dòng sao kê.
 */
export function CommercialPaymentModal({ request, lineId, onClose }: { request: PaymentPlanRequest | null; lineId?: string | null; onClose: () => void }) {
  const [form] = Form.useForm();
  const queryClient = useQueryClient();
  const bankAccountsQuery = useBankAccountsOptions();
  const recordPayment = useRecordCommercialLotPayment(request?.purchaseOrderId);
  const fundingSource = Form.useWatch("fundingSource", form) ?? "OWN_BANK";
  const planLineId = Form.useWatch("planLineId", form);
  const bankAccounts = useMemo(() => (bankAccountsQuery.data ?? []).filter((account: any) => account.isActive !== false), [bankAccountsQuery.data]);

  const openLines = (request?.plan?.lines ?? []).map((line, index) => ({ line, index })).filter(({ line }) => Number(line.remainingAmount) > 0);
  const hasPlan = Boolean(request?.plan);
  const selectedLine = openLines.find(({ line }) => line.id === planLineId)?.line;
  const isDirectDisbursement = !hasPlan && fundingSource === "DIRECT_DISBURSEMENT";
  const maxAmount = selectedLine ? Number(selectedLine.remainingAmount) : Number(request?.remainingAmount ?? 0);

  useEffect(() => {
    if (!request) return;
    form.resetFields();
    const first = openLines.find(({ line }) => line.id === lineId)?.line ?? openLines[0]?.line;
    form.setFieldsValue({
      fundingSource: "OWN_BANK",
      planLineId: first?.id,
      amountVnd: Number(first ? first.remainingAmount : request.remainingAmount),
      paidAt: dayjs(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.id, lineId]);

  const submit = async (values: any) => {
    if (!request) return;
    await recordPayment.mutateAsync({ requestId: request.id, data: { ...values, paidAt: values.paidAt.format("YYYY-MM-DD") } });
    queryClient.invalidateQueries({ queryKey: bankingKeys.all });
    onClose();
  };

  return (
    <Modal className="banking-modal" open={Boolean(request)} title="Ghi nhận đã chi" okText="Ghi nhận" cancelText="Đóng" onCancel={onClose} confirmLoading={recordPayment.isPending} onOk={() => form.submit()} destroyOnHidden width={540}>
      {request ? (
        <div className="bank-note" style={{ marginBottom: 10 }}>
          <b>{request.purchaseOrder.orderNo}</b> · {request.purchaseOrder.supplier.code ?? request.purchaseOrder.supplier.name} · còn phải trả <b>{formatMoney(request.remainingAmount)} đ</b>
        </div>
      ) : null}
      <Form className="banking-form" form={form} layout="vertical" onFinish={submit}>
        {hasPlan ? (
          <>
            <Form.Item name="planLineId" label="Đợt thanh toán" rules={[{ required: true, message: "Chọn đợt thanh toán" }]}>
              <Select
                options={openLines.map(({ line, index }) => ({ value: line.id, label: lineLabel(line, index) }))}
                onChange={(value) => form.setFieldsValue({ amountVnd: Number(openLines.find(({ line }) => line.id === value)?.line.remainingAmount ?? 0) })}
              />
            </Form.Item>
            {selectedLine ? (
              <div className="bank-note" style={{ marginBottom: 8 }}>
                Chuyển từ {selectedLine.bankAccount ? `${selectedLine.bankAccount.bankCode} · ${selectedLine.bankAccount.accountNo}` : "—"} đến {selectedLine.beneficiaryBankName ?? ""} · {selectedLine.beneficiaryAccountNo ?? ""}
              </div>
            ) : null}
            {selectedLine?.method === "DISBURSEMENT" ? <Form.Item name="disbursementNo" label="Số giấy báo giải ngân"><Input /></Form.Item> : null}
          </>
        ) : (
          <>
            <Form.Item name="fundingSource" label="Nguồn thanh toán" rules={[{ required: true }]}>
              <Select options={[{ value: "OWN_BANK", label: "Vốn tự có — công ty chuyển khoản" }, { value: "DIRECT_DISBURSEMENT", label: "Giải ngân — ngân hàng trả thẳng NCC" }]} />
            </Form.Item>
            {isDirectDisbursement ? (
              <Row gutter={10}>
                <Col span={12}><Form.Item name="lenderBankName" label="Ngân hàng giải ngân" rules={[{ required: true, message: "Nhập ngân hàng giải ngân" }]}><Input /></Form.Item></Col>
                <Col span={12}><Form.Item name="disbursementNo" label="Số giấy báo giải ngân" rules={[{ required: true, message: "Nhập số giấy báo" }]}><Input /></Form.Item></Col>
                <Col span={24}><Form.Item name="creditFacilityRef" label="Khế ước / HĐ tín dụng"><Input /></Form.Item></Col>
              </Row>
            ) : (
              <Form.Item name="sourceBankAccountId" label="Tài khoản nguồn" rules={[{ required: true, message: "Chọn tài khoản nguồn" }]}>
                <Select showSearch optionFilterProp="label" options={bankAccounts.map((account: any) => ({ value: account.id, label: `${account.bankCode} · ${account.accountNo}` }))} />
              </Form.Item>
            )}
          </>
        )}
        <Row gutter={10}>
          <Col span={14}>
            <Form.Item name="amountVnd" label="Số tiền" rules={[{ required: true, message: "Nhập số tiền" }]}>
              <InputNumber min={0.01} max={maxAmount} precision={0} style={{ width: "100%" }} formatter={(value) => formatMoney(value)} parser={parseMoneyInput} />
            </Form.Item>
          </Col>
          <Col span={10}>
            <Form.Item name="paidAt" label={isDirectDisbursement ? "Ngày giải ngân" : "Ngày chuyển"} rules={[{ required: true, message: "Chọn ngày" }]}>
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
                const url = await uploadFile(file, `commercial-lot-payments/${request?.requestNo ?? "payment"}`, file.name);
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
      {isDirectDisbursement ? <Alert type="info" showIcon message="Giải ngân thẳng không đi qua tài khoản công ty nên không cần khớp sao kê." /> : null}
    </Modal>
  );
}
