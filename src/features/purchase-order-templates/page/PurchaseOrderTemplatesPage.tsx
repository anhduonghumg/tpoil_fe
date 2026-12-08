import React from "react";
import { Button, Input, Segmented, Space, Tag, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CopyOutlined, DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { confirmDialog } from "../../../shared/lib/confirm";
import { useOrderTemplates, useRemoveOrderTemplate } from "../api";
import { OrderTemplateEditor } from "../ui/OrderTemplateEditor";
import { SCOPE_LABELS, type PurchaseOrderTemplate } from "../types";

/** Mẫu đơn đặt hàng gửi NCC: mỗi đối tác một mẫu, bộ phận mua tự sửa; lập đơn tự chọn mẫu theo NCC. */
export default function PurchaseOrderTemplatesPage() {
  const [keyword, setKeyword] = React.useState<string | undefined>();
  const [view, setView] = React.useState<"all" | "unassigned">("all");
  const list = useOrderTemplates({ keyword, unassigned: view === "unassigned" ? "true" : undefined });
  const remove = useRemoveOrderTemplate();
  const [editing, setEditing] = React.useState<{ template: PurchaseOrderTemplate | null; copyFrom?: PurchaseOrderTemplate | null } | null>(null);
  const rows = list.data?.items ?? [];

  const columns: ColumnsType<PurchaseOrderTemplate> = [
    {
      title: "Nhà cung cấp",
      key: "supplier",
      width: 260,
      render: (_, r) =>
        r.supplierParty ? (
          <div className="data-grid-stack">
            <span className="data-grid-clip data-grid-strong">{r.supplierParty.code}</span>
            <span className="data-grid-clip data-grid-sub" title={r.supplierParty.name}>{r.supplierParty.name}</span>
          </div>
        ) : (
          <Tooltip title={r.note ?? undefined}>
            <Tag color="orange">Chưa gắn NCC</Tag>
          </Tooltip>
        ),
    },
    {
      title: "Mẫu",
      key: "name",
      width: 220,
      render: (_, r) => (
        <div className="data-grid-stack">
          <Button type="link" className="page-cell-link" onClick={() => setEditing({ template: r })}>
            <span className="data-grid-clip data-grid-strong">{r.name}</span>
          </Button>
          <span className="data-grid-clip data-grid-sub">
            {SCOPE_LABELS[r.scope]}
            {r.isDefault ? " · mặc định" : ""}
            {!r.active ? " · ngưng dùng" : ""}
          </span>
        </div>
      ),
    },
    { title: "Tiêu đề", dataIndex: "title", width: 200, render: (v: string) => <span className="data-grid-clip" title={v}>{v}</span> },
    {
      title: "Cột bảng",
      key: "columns",
      width: 300,
      render: (_, r) => {
        const text = r.columns.map((c) => c.label).join(" · ");
        return <span className="data-grid-clip data-grid-sub-inline" title={text}>{text}</span>;
      },
    },
    { title: "Điều khoản", key: "clauses", width: 100, align: "right", render: (_, r) => <span className="data-grid-num">{r.clauses.length}</span> },
    { title: "Sheet gốc", dataIndex: "sourceSheet", width: 150, render: (v: string | null) => <span className="data-grid-clip data-grid-sub">{v ?? "—"}</span> },
    { title: "Cập nhật", dataIndex: "updatedAt", width: 110, render: (v: string) => <span className="data-grid-sub">{dayjs(v).format("DD/MM/YYYY")}</span> },
    {
      title: "",
      key: "actions",
      width: 110,
      align: "center",
      render: (_, r) => (
        <Space size={2}>
          <Tooltip title="Sửa">
            <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setEditing({ template: r })} />
          </Tooltip>
          <Tooltip title="Nhân bản sang NCC khác">
            <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => setEditing({ template: null, copyFrom: r })} />
          </Tooltip>
          <Tooltip title="Xóa">
            <Button
              size="small"
              type="text"
              danger
              icon={<DeleteOutlined />}
              onClick={() => confirmDialog.confirm("Xóa mẫu đơn?", `Xóa mẫu "${r.name}". Đơn đã lập theo mẫu này vẫn in được như cũ.`, () => remove.mutateAsync(r.id))}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div className="page-shell">
      <PageHeader
        title="Mẫu đơn đặt hàng"
        subtitle="Mỗi nhà cung cấp một mẫu đơn; lập đơn đặt hàng tự dùng mẫu mặc định của NCC."
        actions={
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setEditing({ template: null })}>
            Thêm mẫu
          </Button>
        }
      />
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, margin: "6px 0 8px", flexWrap: "wrap" }}>
        <Segmented
          size="small"
          value={view}
          onChange={(v) => setView(v as "all" | "unassigned")}
          options={[
            { value: "all", label: "Tất cả" },
            { value: "unassigned", label: "Chưa gắn NCC" },
          ]}
        />
        <Space size={6}>
          <Input.Search size="small" allowClear className="page-shell-search" placeholder="NCC, tên mẫu, tiêu đề" onSearch={(v) => setKeyword(v.trim() || undefined)} />
          <RefreshButton loading={list.isFetching} onClick={() => list.refetch()} />
        </Space>
      </div>
      <CommonTable<PurchaseOrderTemplate>
        tableKey="purchase-order-templates"
        rowKey="id"
        size="small"
        loading={list.isLoading}
        columns={columns}
        dataSource={rows}
        pagination={{ pageSize: 50, size: "small", showSizeChanger: false }}
      />
      <OrderTemplateEditor open={!!editing} template={editing?.template ?? null} copyFrom={editing?.copyFrom ?? null} onClose={() => setEditing(null)} />
    </div>
  );
}
