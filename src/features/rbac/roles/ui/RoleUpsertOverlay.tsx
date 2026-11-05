import { Form, Input } from "antd";
import { useEffect } from "react";
import type { RoleCreateInput, RoleSummary, RoleUpdateInput } from "../types";
import { useCreateRole, useUpdateRole } from "../hooks";
import { notify, notifyApiError } from "../../../../shared/lib/notification";
import CommonModal from "../../../../shared/ui/CommonModal";

type RoleUpsertFormValues = {
  code: string;
  name: string;
  desc?: string;
};

/** Tạo / sửa tên vai trò. Quyền gán ở drawer "Phân quyền", không ở đây. */
export function RoleUpsertOverlay(props: {
  open: boolean;
  mode: "create" | "edit";
  role?: RoleSummary | null;
  onClose: () => void;
  onDone?: () => void;
}) {
  const { open, mode, role, onClose, onDone } = props;
  const [form] = Form.useForm<RoleUpsertFormValues>();
  const createMut = useCreateRole();
  const updateMut = useUpdateRole();
  const loading = createMut.isPending || updateMut.isPending;

  useEffect(() => {
    if (!open) return;
    form.setFieldsValue(
      mode === "edit" && role
        ? { code: role.code, name: role.name, desc: role.desc ?? "" }
        : { code: "", name: "", desc: "" },
    );
  }, [open, mode, role, form]);

  const handleSubmit = async (values: RoleUpsertFormValues) => {
    try {
      if (mode === "create") {
        const payload: RoleCreateInput = {
          code: values.code.trim(),
          name: values.name.trim(),
          desc: values.desc?.trim() || undefined,
        };
        await createMut.mutateAsync(payload);
        notify.success("Đã tạo vai trò. Bấm \"Phân quyền\" để gán quyền cho vai trò mới.");
        form.resetFields();
        onDone?.();
        return;
      }
      if (!role?.id) return;
      const payload: RoleUpdateInput = { name: values.name.trim(), desc: values.desc?.trim() || undefined };
      await updateMut.mutateAsync({ id: role.id, data: payload });
      notify.success("Đã cập nhật vai trò");
      onDone?.();
    } catch (e: any) {
      notifyApiError(e, "Thao tác thất bại");
    }
  };

  return (
    <CommonModal
      title={mode === "create" ? "Tạo vai trò" : "Sửa vai trò"}
      open={open}
      onCancel={() => {
        if (!loading) onClose();
      }}
      onOk={() => form.submit()}
      okText={mode === "create" ? "Tạo" : "Lưu"}
      cancelText="Đóng"
      loading={loading}
      size="sm"
    >
      <Form form={form} layout="vertical" size="small" requiredMark={false} onFinish={handleSubmit} className="roles-form">
        <Form.Item
          label="Tên vai trò"
          name="name"
          rules={[{ required: true, message: "Nhập tên vai trò" }]}
        >
          <Input placeholder="VD: Kế toán mua hàng" autoFocus />
        </Form.Item>
        <Form.Item
          label="Mã vai trò"
          name="code"
          extra={mode === "create" ? "Chữ thường không dấu, dùng a-z 0-9 . _ - ; không đổi được sau khi tạo." : undefined}
          rules={[
            { required: true, message: "Nhập mã vai trò" },
            { pattern: /^[a-z0-9._-]+$/, message: "Chỉ dùng chữ thường không dấu, số và . _ -" },
          ]}
        >
          <Input disabled={mode === "edit"} placeholder="VD: accountant-purchasing" />
        </Form.Item>
        <Form.Item label="Mô tả" name="desc">
          <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} placeholder="Vai trò này dành cho ai, làm những việc gì (không bắt buộc)" />
        </Form.Item>
      </Form>
    </CommonModal>
  );
}
