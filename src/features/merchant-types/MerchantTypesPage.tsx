import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Checkbox, Form, Input, InputNumber, Space, Switch, Tag, Typography } from "antd";
import { PlusCircleFilled } from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import { CommonTable } from "../../shared/ui/CommonTable";
import CommonModal from "../../shared/ui/CommonModal";
import ActionButtons from "../../shared/ui/ActionButtons";
import { FilterToolbar } from "../../shared/ui/TableFilter";
import { notify } from "../../shared/lib/notification";
import { extractApiError } from "../../shared/lib/httpError";
import { merchantDirection, useDeleteMerchantType, useMerchantTypes, useSaveMerchantType, type MerchantType, type MerchantTypeInput } from "./api";

type FormValues = { code: string; name: string; canSell: boolean; canBuy: boolean; isActive: boolean; sortOrder?: number; note?: string };

/**
 * Danh mục loại thương nhân xăng dầu. Chiều bán / mua là căn cứ chặn chứng từ nên loại đã gắn cho đối tác thì
 * khóa chiều và không xóa được — chỉ ngưng dùng.
 */
export const MerchantTypesPage: React.FC = () => {
  const list = useMerchantTypes();
  const save = useSaveMerchantType();
  const remove = useDeleteMerchantType();
  const [keyword, setKeyword] = useState("");
  const [editing, setEditing] = useState<MerchantType | "new" | null>(null);
  const [form] = Form.useForm<FormValues>();

  const items = useMemo(() => {
    const text = keyword.trim().toLowerCase();
    return (list.data ?? []).filter((item) => !text || `${item.code} ${item.name}`.toLowerCase().includes(text));
  }, [list.data, keyword]);

  const current = editing && editing !== "new" ? editing : null;
  // Loại đã từng gắn cho đối tác: chiều bán / mua đã dùng để xét chứng từ, không đổi nữa.
  const directionLocked = Boolean(current?.usedCount);

  useEffect(() => {
    if (!editing) return;
    form.resetFields();
    form.setFieldsValue(current
      ? { code: current.code, name: current.name, canSell: current.canSell, canBuy: current.canBuy, isActive: current.isActive, sortOrder: current.sortOrder, note: current.note ?? undefined }
      : { canSell: true, canBuy: false, isActive: true });
  }, [editing, current, form]);

  const submit = async () => {
    const values = await form.validateFields();
    const data: MerchantTypeInput = {
      name: values.name.trim(),
      canSell: values.canSell,
      canBuy: values.canBuy,
      isActive: values.isActive,
      ...(values.sortOrder != null ? { sortOrder: values.sortOrder } : {}),
      note: values.note?.trim() || null,
      ...(current ? {} : { code: values.code.trim().toUpperCase() }),
    };
    try {
      await save.mutateAsync({ id: current?.id, data });
      notify.success(current ? "Đã cập nhật loại thương nhân" : "Đã thêm loại thương nhân");
      setEditing(null);
    } catch (cause) {
      notify.error(extractApiError(cause).message);
    }
  };

  const onDelete = async (row: MerchantType) => {
    try {
      await remove.mutateAsync(row.id);
      notify.success(`Đã xóa loại ${row.code}`);
    } catch (cause) {
      notify.error(extractApiError(cause).message);
    }
  };

  const columns: ColumnsType<MerchantType> = [
    { title: "Mã", dataIndex: "code", width: 110, render: (value) => <Typography.Text strong>{value}</Typography.Text> },
    { title: "Tên loại", dataIndex: "name", width: 260 },
    {
      title: "Chiều giao dịch", key: "direction", width: 150,
      render: (_, row) => <Tag color={row.canSell && row.canBuy ? "blue" : row.canSell ? "green" : "orange"}>{merchantDirection(row)}</Tag>,
    },
    {
      title: "Sinh vai trò", key: "roles", width: 170,
      render: (_, row) => [row.canSell && "Khách hàng", row.canBuy && "Nhà cung cấp"].filter(Boolean).join(", "),
    },
    { title: "Đối tác đang dùng", dataIndex: "partyCount", width: 140, align: "right" },
    { title: "Trạng thái", dataIndex: "isActive", width: 110, render: (value) => (value ? <Tag color="green">Đang dùng</Tag> : <Tag>Ngưng dùng</Tag>) },
    { title: "Thứ tự", dataIndex: "sortOrder", width: 80, align: "right" },
    { title: "Ghi chú", dataIndex: "note", width: 220, render: (value) => value || <Typography.Text type="secondary">—</Typography.Text> },
    {
      title: "Thao tác", key: "actions", fixed: "right", align: "center", width: 100,
      render: (_, row) => <ActionButtons size="small" onEdit={() => setEditing(row)} onDelete={row.usedCount ? undefined : () => void onDelete(row)} confirmDelete />,
    },
  ];

  return (
    <Space direction="vertical" style={{ width: "100%" }} size={12}>
      <FilterToolbar
        left={<Input size="small" allowClear style={{ width: 320 }} placeholder="Tìm theo mã hoặc tên loại..." value={keyword} onChange={(event) => setKeyword(event.target.value)} />}
        right={<Button icon={<PlusCircleFilled />} size="small" type="primary" onClick={() => setEditing("new")}>Thêm mới</Button>}
      />
      <CommonTable<MerchantType>
        tableKey="merchant-types"
        size="small"
        className="data-grid"
        rowKey="id"
        columns={columns}
        dataSource={items}
        loading={list.isLoading}
        pagination={false}
        scroll={{ x: 1300 }}
      />
      <CommonModal
        title={current ? `Sửa loại thương nhân ${current.code}` : "Thêm loại thương nhân"}
        open={Boolean(editing)}
        onCancel={() => setEditing(null)}
        onOk={() => void submit()}
        loading={save.isPending}
        size="md"
      >
        <Form form={form} layout="vertical" size="small">
          <div style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: 12 }}>
            <Form.Item
              label="Mã loại" name="code"
              rules={[{ required: true, message: "Nhập mã loại" }, { pattern: /^[A-Za-z0-9_]{1,20}$/, message: "Chữ không dấu, số, gạch dưới; tối đa 20 ký tự" }]}
              tooltip={current ? "Mã không đổi sau khi tạo (đã dùng trong file Excel, bản in)." : undefined}
            >
              <Input placeholder="VD: MBTTBB" disabled={Boolean(current)} />
            </Form.Item>
            <Form.Item label="Tên loại" name="name" rules={[{ required: true, whitespace: true, message: "Nhập tên loại" }, { max: 200 }]}>
              <Input placeholder="VD: Mua bán trực tiếp bán buôn" />
            </Form.Item>
          </div>
          <Form.Item
            label="Chiều giao dịch"
            required
            tooltip="Bán cho họ: đối tác là khách hàng, lập được đơn bán. Mua của họ: đối tác là nhà cung cấp, lập được đơn mua."
          >
            <Space size={16}>
              <Form.Item name="canSell" valuePropName="checked" noStyle><Checkbox disabled={directionLocked}>Được bán cho họ</Checkbox></Form.Item>
              <Form.Item
                name="canBuy" valuePropName="checked" noStyle
                rules={[{ validator: async () => { if (!form.getFieldValue("canSell") && !form.getFieldValue("canBuy")) throw new Error("Chọn ít nhất một chiều"); } }]}
              >
                <Checkbox disabled={directionLocked}>Được mua của họ</Checkbox>
              </Form.Item>
            </Space>
          </Form.Item>
          {directionLocked && (
            <Alert type="info" showIcon style={{ marginBottom: 12 }} message={`Loại này đã gắn cho đối tác (${current!.partyCount} đối tác đang dùng) nên không đổi chiều giao dịch được — chứng từ cũ đã xét theo chiều này. Cần chiều khác thì tạo loại mới rồi chuyển đối tác sang.`} />
          )}
          <Space size={24} align="start">
            <Form.Item label="Đang dùng" name="isActive" valuePropName="checked" tooltip="Ngưng dùng: không chọn được cho đối tác mới; đối tác đang thuộc loại này giữ nguyên.">
              <Switch size="small" />
            </Form.Item>
            <Form.Item label="Thứ tự" name="sortOrder" tooltip="Thứ tự hiện trong ô chọn; bỏ trống khi thêm mới thì xếp cuối.">
              <InputNumber min={0} style={{ width: 100 }} />
            </Form.Item>
          </Space>
          <Form.Item label="Ghi chú" name="note" rules={[{ max: 1000 }]}>
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </CommonModal>
    </Space>
  );
};

export default MerchantTypesPage;

