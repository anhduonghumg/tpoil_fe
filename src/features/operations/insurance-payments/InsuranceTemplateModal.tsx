import React, { useEffect } from "react";
import { Alert, Button, Form, Input, Modal, Skeleton, Tag, Tooltip } from "antd";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { notify, notifyApiError } from "../../../shared/lib/notification";
import { operationsApi } from "../api";
import type { PaymentPrintTemplateContent } from "./types";

type TemplateResponse = {
  code: string;
  name: string;
  content: PaymentPrintTemplateContent;
  variables: Array<{ key: string; label: string }>;
  updatedAt: string | null;
};

type FormValues = Omit<PaymentPrintTemplateContent, "recipients"> & { recipients: string };

/**
 * Mẫu phiếu đề nghị thanh toán phí bảo hiểm (giống "Quản lý mẫu" của đơn đặt hàng): câu chữ dùng
 * chỗ điền {…}, mỗi lần lập đề nghị hệ thống điền số liệu của dòng bảo hiểm vào.
 * Sửa mẫu chỉ áp cho đề nghị lập sau; đề nghị đã lập giữ câu chữ của nó.
 */
export function InsuranceTemplateModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [form] = Form.useForm<FormValues>();
  const queryClient = useQueryClient();
  const query = useQuery<TemplateResponse>({ queryKey: ["operations", "insurance-payment-template"], queryFn: operationsApi.insurancePaymentTemplate, enabled: open });

  useEffect(() => {
    if (!open || !query.data) return;
    const { recipients, ...rest } = query.data.content;
    form.setFieldsValue({ ...rest, recipients: recipients.join("\n") });
  }, [open, query.data, form]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      operationsApi.saveInsurancePaymentTemplate({
        ...values,
        recipients: values.recipients.split("\n").map((line) => line.trim()).filter(Boolean),
        signers: (values.signers ?? []).filter((signer) => signer?.title?.trim()),
      }),
    onSuccess: async () => {
      notify.success("Đã lưu mẫu phiếu đề nghị thanh toán.");
      await queryClient.invalidateQueries({ queryKey: ["operations", "insurance-payment-template"] });
      onSaved();
    },
    onError: (error) => notifyApiError(error, "Không lưu được mẫu."),
  });

  const insertHint = (
    <div className="insurance-template-vars">
      Chỗ điền:{" "}
      {(query.data?.variables ?? []).map((variable) => (
        <Tooltip key={variable.key} title={`${variable.label} — bấm để chép`}>
          <Tag
            className="insurance-template-var"
            onClick={() => {
              void navigator.clipboard?.writeText(`{${variable.key}}`);
              notify.info(`Đã chép {${variable.key}}`);
            }}
          >{`{${variable.key}}`}</Tag>
        </Tooltip>
      ))}
    </div>
  );

  return (
    <Modal
      className="charter-modal"
      open={open}
      centered
      width={720}
      styles={{ body: { maxHeight: "calc(100vh - 170px)", overflowY: "auto" } }}
      title="Mẫu phiếu đề nghị thanh toán phí bảo hiểm"
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Lưu mẫu"
      cancelText="Hủy"
      okButtonProps={{ size: "small" }}
      cancelButtonProps={{ size: "small" }}
      confirmLoading={mutation.isPending}
      destroyOnHidden
    >
      {!query.data ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : (
        <Form<FormValues> form={form} layout="vertical" size="small" onFinish={(values) => mutation.mutate(values)}>
          <Alert type="info" showIcon message="Sửa mẫu chỉ áp cho đề nghị lập sau. Muốn sửa riêng một phiếu thì sửa ngay trong hộp lập đề nghị." style={{ marginBottom: 8 }} />
          {insertHint}
          <div className="charter-form-grid">
            <Form.Item name="title" label="Tiêu đề" rules={[{ required: true }]}><Input /></Form.Item>
            <Form.Item name="place" label="Nơi lập"><Input /></Form.Item>
            <Form.Item name="recipients" label="Kính gửi (mỗi dòng một nơi nhận)" className="span-all"><Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} /></Form.Item>
            <Form.Item name="summary" label="Đề nghị thanh toán nội dung" className="span-all"><Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} /></Form.Item>
            <Form.Item name="lineContent" label="Nội dung dòng trên bảng" className="span-all"><Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} /></Form.Item>
            <Form.Item name="lineNote" label="Ghi chú dòng"><Input /></Form.Item>
            <div />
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
                    <Form.Item name={[field.name, "name"]}><Input placeholder="Họ tên (có thể dùng {nguoi_de_nghi})" /></Form.Item>
                    <Button size="small" type="text" danger icon={<DeleteOutlined />} disabled={fields.length <= 1} onClick={() => remove(field.name)} aria-label="Xóa ô ký" />
                  </div>
                ))}
              </div>
            )}
          </Form.List>
        </Form>
      )}
    </Modal>
  );
}
