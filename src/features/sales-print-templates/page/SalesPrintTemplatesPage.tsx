import React from "react";
import { Alert, Button, Empty, Input, Select, Space, Spin, Tag, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CopyOutlined, DeleteOutlined, EditOutlined, FilterOutlined, PlusOutlined, SearchOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { confirmDialog } from "../../../shared/lib/confirm";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { useRemoveSalesPrintTemplate, useSalesPrintMeta, useSalesPrintTemplates } from "../api";
import { SalesPrintTemplateEditor } from "../ui/SalesPrintTemplateEditor";
import { SALES_PRINT_KIND_ORDER, type SalesPrintContent, type SalesPrintKind, type SalesPrintTemplate } from "../types";
import "../sales-print-templates.css";

type Editing = { template: SalesPrintTemplate | null; kind: SalesPrintKind; copyFrom?: (SalesPrintContent & { name?: string }) | null };

/**
 * Mẫu in chứng từ bán hàng: mỗi loại chứng từ có mẫu hệ thống; người dùng tạo mẫu chung hoặc mẫu riêng cho khách,
 * sửa câu chữ (tiêu đề, căn cứ, điều khoản, ô ký, người đại diện). In tự dùng mẫu riêng của khách trước, rồi mẫu chung.
 */
export default function SalesPrintTemplatesPage() {
  const { can } = useCan();
  const canEdit = can(PERMS.SALES_UPDATE);
  const [kind, setKind] = React.useState<SalesPrintKind | undefined>();
  const [keyword, setKeyword] = React.useState<string | undefined>();
  const meta = useSalesPrintMeta().data;
  const list = useSalesPrintTemplates({ kind, keyword });
  const remove = useRemoveSalesPrintTemplate();
  const [editing, setEditing] = React.useState<Editing | null>(null);
  const mobile = useIsMobile();
  const [tool, setTool] = React.useState<string | null>(null);
  const labelOf = (k: SalesPrintKind) => meta?.kinds.find((x) => x.kind === k)?.label ?? k;
  const rows = list.data?.items ?? [];
  const kindOptions = SALES_PRINT_KIND_ORDER.map((k) => ({ value: k, label: labelOf(k) }));

  const confirmRemove = (r: SalesPrintTemplate) =>
    confirmDialog.confirm("Xóa mẫu in?", `Xóa mẫu "${r.name}". Chứng từ sẽ in theo mẫu chung hoặc mẫu hệ thống.`, () => remove.mutateAsync(r.id));
  const addTemplate = () => setEditing({ template: null, kind: kind ?? "RETAIL_ORDER" });

  const columns: ColumnsType<SalesPrintTemplate> = [
    { title: "Loại chứng từ", key: "kind", width: 240, render: (_, r) => <span className="data-grid-clip data-grid-strong">{labelOf(r.kind)}</span> },
    {
      title: "Mẫu",
      key: "name",
      width: 220,
      render: (_, r) => (
        <div className="data-grid-stack">
          <Button type="link" className="page-cell-link" onClick={() => setEditing({ template: r, kind: r.kind })}>
            <span className="data-grid-clip">{r.name}</span>
          </Button>
          <span className="data-grid-clip data-grid-sub">
            {r.isDefault ? "Mặc định" : "Phụ"}
            {!r.active ? " · ngưng dùng" : ""}
          </span>
        </div>
      ),
    },
    {
      title: "Áp dụng cho",
      key: "customer",
      width: 220,
      render: (_, r) =>
        r.customerParty ? (
          <Tooltip title={r.customerParty.name}>
            <span className="data-grid-clip">{r.customerParty.code} · {r.customerParty.name}</span>
          </Tooltip>
        ) : (
          <Tag color="blue">Mọi khách</Tag>
        ),
    },
    { title: "Tiêu đề", key: "title", width: 260, render: (_, r) => <span className="data-grid-clip" title={r.title}>{r.title.replace(/\n/g, " ")}</span> },
    { title: "Cập nhật", dataIndex: "updatedAt", width: 100, render: (v: string) => <span className="data-grid-sub">{dayjs(v).format("DD/MM/YYYY")}</span> },
    {
      title: "",
      key: "actions",
      width: 96,
      align: "center",
      render: (_, r) => (
        <Space size={2}>
          <Tooltip title={canEdit ? "Sửa" : "Xem"}>
            <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setEditing({ template: r, kind: r.kind })} />
          </Tooltip>
          {canEdit && (
            <Tooltip title="Nhân bản (VD làm mẫu riêng cho khách khác)">
              <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => setEditing({ template: null, kind: r.kind, copyFrom: r })} />
            </Tooltip>
          )}
          {canEdit && (
            <Tooltip title="Xóa">
              <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => confirmRemove(r)} />
            </Tooltip>
          )}
        </Space>
      ),
    },
  ];

  const editor = editing && (
    <SalesPrintTemplateEditor open template={editing.template} kind={editing.kind} copyFrom={editing.copyFrom ?? null} onClose={() => setEditing(null)} />
  );
  const loadError = list.isError ? (
    <Alert type="error" showIcon message="Chưa tải được danh sách mẫu in" action={<Button size="small" onClick={() => void list.refetch()}>Thử lại</Button>} />
  ) : null;

  if (mobile) {
    return (
      <div className="page-shell">
        {loadError}
        <MobileActiveFilters
          items={[
            keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => setKeyword(undefined) } : null,
            kind ? { key: "kind", label: labelOf(kind), onClear: () => setKind(undefined) } : null,
          ]}
        />
        <Spin spinning={list.isLoading}>
          <MobileList>
            {rows.map((r) => (
              <MobileListItem
                key={r.id}
                title={r.name}
                status={r.active ? (r.isDefault ? <Tag color="blue">Mặc định</Tag> : undefined) : <Tag>Ngưng dùng</Tag>}
                description={<><span>{labelOf(r.kind)}</span><span>{r.customerParty ? r.customerParty.code : "Mọi khách"}</span></>}
                closeDetailsOnAction
                moreLabel={`Thao tác mẫu ${r.name}`}
                detailsTitle={r.name}
                details={
                  <Space direction="vertical" size={2}>
                    <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setEditing({ template: r, kind: r.kind })}>{canEdit ? "Sửa" : "Xem"}</Button>
                    {canEdit && <Button size="small" type="text" icon={<CopyOutlined />} onClick={() => setEditing({ template: null, kind: r.kind, copyFrom: r })}>Nhân bản</Button>}
                    {canEdit && <Button size="small" type="text" danger icon={<DeleteOutlined />} onClick={() => confirmRemove(r)}>Xóa</Button>}
                  </Space>
                }
              />
            ))}
          </MobileList>
          {!list.isLoading && !list.isError && !rows.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={keyword || kind ? "Không có mẫu phù hợp" : "Chưa có mẫu nào, đang in theo mẫu hệ thống"} />}
        </Spin>
        <MobileListToolbar
          openTool={tool}
          onToolChange={setTool}
          tools={[
            {
              key: "search",
              label: "Mở tìm kiếm",
              icon: <SearchOutlined />,
              active: Boolean(keyword),
              content: <Input.Search key={keyword ?? ""} size="small" allowClear defaultValue={keyword} placeholder="Tên mẫu, tiêu đề, khách" onSearch={(v) => { setKeyword(v.trim() || undefined); setTool(null); }} />,
            },
            {
              key: "filter",
              label: "Mở bộ lọc",
              icon: <FilterOutlined />,
              active: Boolean(kind),
              content: <Select size="small" allowClear placeholder="Tất cả loại chứng từ" style={{ width: "100%" }} value={kind} options={kindOptions} onChange={(v) => { setKind(v); setTool(null); }} />,
            },
          ]}
          actions={canEdit ? <Button size="small" type="text" aria-label="Thêm mẫu in" icon={<PlusOutlined />} onClick={addTemplate} /> : null}
          summary={mobileListSummary(list, rows.length, Boolean(keyword || kind))}
        />
        {editor}
      </div>
    );
  }

  return (
    <div className="page-shell">
      <PageHeader
        title="Mẫu in bán hàng"
        subtitle="Đơn đặt hàng lẻ/lô, bảng kê giao nhận, biên bản đối chiếu. Mẫu riêng của khách được dùng trước mẫu chung."
        actions={
          canEdit ? (
            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={addTemplate}>
              Thêm mẫu
            </Button>
          ) : null
        }
      />
      <div className="sales-print-toolbar">
        <Select size="small" allowClear placeholder="Tất cả loại chứng từ" style={{ width: 280 }} value={kind} options={kindOptions} onChange={(v) => setKind(v)} />
        <Space size={6}>
          <Input.Search size="small" allowClear className="page-shell-search" placeholder="Tên mẫu, tiêu đề, khách" onSearch={(v) => setKeyword(v.trim() || undefined)} />
          <RefreshButton loading={list.isFetching} onClick={() => list.refetch()} />
        </Space>
      </div>
      {loadError}
      <CommonTable<SalesPrintTemplate>
        tableKey="sales-print-templates"
        rowKey="id"
        size="small"
        loading={list.isLoading}
        columns={columns}
        dataSource={rows}
        locale={{ emptyText: "Chưa có mẫu nào — chứng từ đang in theo mẫu hệ thống. Bấm “Thêm mẫu” để sửa câu chữ." }}
        pagination={{ pageSize: 50, size: "small", showSizeChanger: false }}
      />
      {editor}
    </div>
  );
}
