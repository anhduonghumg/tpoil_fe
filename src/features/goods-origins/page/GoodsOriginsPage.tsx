import { useMemo, useState } from "react";
import { Button, Form, Input, Modal, Popconfirm, Space, Tooltip, Typography, message } from "antd";
import type { ColumnsType } from "antd/es/table";
import { DeleteOutlined, EditOutlined, PlusOutlined, SearchOutlined } from "@ant-design/icons";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { notifyApiError } from "../../../shared/lib/notification";
import { useDeleteGoodsOrigin, useGoodsOrigins, useSaveGoodsOrigin } from "../hooks";
import type { GoodsOrigin, UpsertGoodsOriginPayload } from "../types";

/** Danh mục nguồn gốc hàng hóa (Mua hàng): mã + tên. Đơn TERM chọn từ danh mục này. */
export default function GoodsOriginsPage() {
  const [form] = Form.useForm<UpsertGoodsOriginPayload>();
  const [editing, setEditing] = useState<GoodsOrigin | null>(null);
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const query = useGoodsOrigins();
  const save = useSaveGoodsOrigin();
  const remove = useDeleteGoodsOrigin();

  const rows = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const items = query.data ?? [];
    return kw ? items.filter((x) => x.code.toLowerCase().includes(kw) || x.name.toLowerCase().includes(kw)) : items;
  }, [query.data, keyword]);

  const openForm = (row?: GoodsOrigin) => {
    setEditing(row ?? null);
    form.resetFields();
    if (row) form.setFieldsValue({ code: row.code, name: row.name });
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    setEditing(null);
  };

  const submit = async () => {
    const values = await form.validateFields();
    try {
      await save.mutateAsync({ id: editing?.id, data: { code: values.code.trim(), name: values.name.trim() } });
      message.success("Đã lưu nguồn gốc hàng");
      close();
    } catch (error) {
      notifyApiError(error, "Lưu nguồn gốc hàng thất bại");
    }
  };

  const columns: ColumnsType<GoodsOrigin> = [
    { title: "Mã nguồn", dataIndex: "code", key: "code", width: 160, render: (v) => <span className="data-grid-strong">{v}</span> },
    { title: "Tên nguồn", dataIndex: "name", key: "name", width: 420 },
    {
      title: "",
      key: "actions",
      width: 80,
      align: "center",
      render: (_, row) => (
        <Space size={0}>
          <Tooltip title="Sửa">
            <Button size="small" type="text" aria-label="Sửa nguồn" icon={<EditOutlined />} onClick={() => openForm(row)} />
          </Tooltip>
          <Popconfirm
            title="Xóa nguồn gốc hàng này?"
            okText="Xóa"
            cancelText="Hủy"
            onConfirm={async () => {
              try {
                await remove.mutateAsync(row.id);
                message.success("Đã xóa nguồn gốc hàng");
              } catch (error) {
                notifyApiError(error, "Xóa nguồn gốc hàng thất bại");
              }
            }}
          >
            <Button size="small" type="text" danger aria-label="Xóa nguồn" icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <main className="commercial-lot-page">
      <div className="commercial-lot-header">
        <div>
          <Typography.Title level={3} className="commercial-lot-title">
            Nguồn gốc hàng
          </Typography.Title>
          <Typography.Text type="secondary">Danh mục nguồn gốc hàng hóa, chọn khi lập đơn mua kỳ hạn (TERM).</Typography.Text>
        </div>
        <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => openForm()}>
          Thêm nguồn
        </Button>
      </div>

      <CommonTable<GoodsOrigin>
        tableKey="goods-origins"
        rowKey="id"
        size="small"
        loading={query.isLoading}
        columns={columns}
        dataSource={rows}
        pagination={false}
        locale={{ emptyText: keyword ? "Không có nguồn phù hợp" : "Chưa có nguồn gốc hàng" }}
        toolbar={
          <Input
            size="small"
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Tìm mã hoặc tên nguồn"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            style={{ width: 260 }}
          />
        }
      />

      <Modal
        open={open}
        title={editing ? "Sửa nguồn gốc hàng" : "Thêm nguồn gốc hàng"}
        onCancel={close}
        onOk={submit}
        confirmLoading={save.isPending}
        okText="Lưu"
        cancelText="Hủy"
        okButtonProps={{ size: "small" }}
        cancelButtonProps={{ size: "small" }}
        width={420}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" size="small" onFinish={submit}>
          <Form.Item name="code" label="Mã nguồn" rules={[{ required: true, whitespace: true, message: "Nhập mã nguồn" }]}>
            <Input autoFocus maxLength={50} placeholder="VD: BSR" style={{ textTransform: "uppercase" }} />
          </Form.Item>
          <Form.Item name="name" label="Tên nguồn" rules={[{ required: true, whitespace: true, message: "Nhập tên nguồn" }]}>
            <Input maxLength={255} placeholder="VD: Nhà máy lọc dầu Bình Sơn" onPressEnter={() => form.submit()} />
          </Form.Item>
        </Form>
      </Modal>
    </main>
  );
}
