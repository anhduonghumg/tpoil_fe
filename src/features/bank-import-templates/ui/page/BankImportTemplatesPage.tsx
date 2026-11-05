import React, { useMemo, useState } from "react";
import { Alert, Button, Card, Col, Empty, Input, Pagination, Row, Select, Skeleton, Space, Switch, Tag, Typography } from "antd";
import { FilterOutlined, PlusOutlined, SearchOutlined } from "@ant-design/icons";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../../shared/ui/mobile";
import {
  BankImportTemplate,
  BankImportTemplateListQuery,
  UpsertBankImportTemplatePayload,
} from "../../types";

import {
  useBankImportTemplates,
  useCreateBankImportTemplate,
  useUpdateBankImportTemplate,
} from "../../hooks";

import BankImportTemplateFilter from "../BankImportTemplateFilter";
import BankImportTemplateTable from "../BankImportTemplateTable";
import BankImportTemplateUpsertModal from "../BankImportTemplateUpsertModal";
import {
  BANK_IMPORT_TEMPLATE_PRESETS,
  type BankImportPresetKey,
} from "../../presets";

export default function BankImportTemplatesPage() {
  const mobile = useIsMobile();
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState<BankImportTemplateListQuery>({});
  const [draftKeyword, setDraftKeyword] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<BankImportTemplate | null>(null);
  const [defaultPresetKey, setDefaultPresetKey] =
    useState<BankImportPresetKey>();

  const listQuery = useMemo(
    () => ({
      ...query,
      keyword: query.keyword?.trim() || undefined,
      bankCode: query.bankCode?.trim() || undefined,
    }),
    [query],
  );

  const templatesQuery = useBankImportTemplates(listQuery);
  const createMutation = useCreateBankImportTemplate();
  const updateMutation = useUpdateBankImportTemplate();

  const submitting = createMutation.isPending || updateMutation.isPending;

  const handleSearch = () => {
    setPage(1);
    setActiveTool(null);
    setQuery((prev) => ({
      ...prev,
      keyword: draftKeyword.trim() || undefined,
    }));
  };

  const handleCreate = () => {
    setEditing(null);
    setDefaultPresetKey(undefined);
    setOpen(true);
  };

  const handleCreateFromPreset = (key: BankImportPresetKey) => {
    setEditing(null);
    setDefaultPresetKey(key);
    setOpen(true);
  };

  const handleEdit = (row: BankImportTemplate) => {
    setEditing(row);
    setDefaultPresetKey(undefined);
    setOpen(true);
  };

  const handleSubmit = async (payload: UpsertBankImportTemplatePayload) => {
    if (editing) {
      await updateMutation.mutateAsync({ id: editing.id, payload });
    } else {
      await createMutation.mutateAsync(payload);
    }
    setOpen(false);
    setEditing(null);
  };

  const handleToggleActive = async (row: BankImportTemplate) => {
    await updateMutation.mutateAsync({
      id: row.id,
      payload: {
        bankCode: row.bankCode,
        name: row.name,
        version: row.version,
        columnMap: row.columnMap,
        normalizeRule: row.normalizeRule,
        isActive: !row.isActive,
      },
    });
  };

  const rows = templatesQuery.data ?? [];
  const filtered = Boolean(query.keyword || query.bankCode) || query.isActive !== undefined;
  const clearKeyword = () => { setDraftKeyword(""); setQuery((prev) => ({ ...prev, keyword: undefined })); setPage(1); };
  const search = <Input.Search size="small" aria-label="Tìm mẫu sao kê" allowClear value={draftKeyword}
    placeholder="Tìm tên mẫu, mã ngân hàng..." onChange={(event) => { setDraftKeyword(event.target.value); if (!event.target.value) clearKeyword(); }} onSearch={handleSearch} />;
  const filters = <Space direction="vertical" style={{ width: "100%" }}>
    <Input size="small" aria-label="Mã ngân hàng" placeholder="Mã ngân hàng" allowClear value={query.bankCode}
      onChange={(event) => { setQuery((prev) => ({ ...prev, bankCode: event.target.value || undefined })); setPage(1); }} />
    <Select size="small" aria-label="Trạng thái mẫu" style={{ width: "100%" }}
      value={query.isActive === undefined ? "ALL" : query.isActive ? "ACTIVE" : "INACTIVE"}
      options={[{ value: "ALL", label: "Tất cả" }, { value: "ACTIVE", label: "Đang dùng" }, { value: "INACTIVE", label: "Ngưng dùng" }]}
      onChange={(value) => { setQuery((prev) => ({ ...prev, isActive: value === "ALL" ? undefined : value === "ACTIVE" })); setPage(1); }} />
    <Button size="small" type="primary" onClick={() => setActiveTool(null)}>Đóng</Button>
  </Space>;

  return (
    <div className="space-y-4">
      <Card
        size="small"
        title="Mẫu chuẩn theo file ngân hàng"
        extra={
          <Typography.Text type="secondary">
            Đã đối chiếu với các file sao kê thực tế
          </Typography.Text>
        }
      >
        {mobile ? <MobileList>{BANK_IMPORT_TEMPLATE_PRESETS.map((preset) => <MobileListItem key={preset.key}
          title={preset.bankName} description={<><span>{preset.fileLabel}</span><span>{preset.note}</span></>}
          moreLabel={`Dùng mẫu ${preset.bankName}`} details={<Button size="small" onClick={() => handleCreateFromPreset(preset.key)}>Dùng mẫu này</Button>} />)}</MobileList> : <Row gutter={[12, 12]}>
          {BANK_IMPORT_TEMPLATE_PRESETS.map((preset) => (
            <Col xs={24} md={12} xl={6} key={preset.key}>
              <Card size="small" styles={{ body: { minHeight: 142 } }}>
                <Space direction="vertical" size={8} style={{ width: "100%" }}>
                  <Space style={{ justifyContent: "space-between", width: "100%" }}>
                    <Typography.Text strong>{preset.bankName}</Typography.Text>
                    <Tag color={preset.normalizeRule.fileFormat === "HTML_XLS" ? "orange" : "blue"}>
                      {preset.normalizeRule.fileFormat === "HTML_XLS" ? ".xls HTML" : ".xlsx"}
                    </Tag>
                  </Space>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {preset.fileLabel}
                  </Typography.Text>
                  <Typography.Text ellipsis={{ tooltip: preset.note }}>
                    {preset.note}
                  </Typography.Text>
                  <Button size="small" onClick={() => handleCreateFromPreset(preset.key)}>
                    Dùng mẫu này
                  </Button>
                </Space>
              </Card>
            </Col>
          ))}
        </Row>}
      </Card>

      {!mobile && <BankImportTemplateFilter
        value={query}
        draftKeyword={draftKeyword}
        onDraftKeywordChange={setDraftKeyword}
        onSearch={handleSearch}
        onChange={(patch) => setQuery((prev) => ({ ...prev, ...patch }))}
        onCreate={handleCreate}
      />}
      {mobile && <MobileActiveFilters items={[
        query.keyword ? { key: "keyword", label: `Tìm: ${query.keyword}`, onClear: clearKeyword } : null,
        query.bankCode ? { key: "bank", label: `Ngân hàng: ${query.bankCode}`, onClear: () => { setQuery((prev) => ({ ...prev, bankCode: undefined })); setPage(1); } } : null,
        query.isActive !== undefined ? { key: "active", label: query.isActive ? "Đang dùng" : "Ngưng dùng", onClear: () => { setQuery((prev) => ({ ...prev, isActive: undefined })); setPage(1); } } : null,
      ]} />}
      {templatesQuery.isError && <Alert type="error" showIcon message="Không tải được mẫu sao kê" />}
      <div>
        {templatesQuery.isPending && !templatesQuery.data ? <Skeleton active paragraph={{ rows: 4 }} /> : templatesQuery.data && mobile ? (rows.length ?
          <MobileList>{rows.slice((page - 1) * 20, page * 20).map((row) => <MobileListItem key={row.id} title={row.name}
            status={<Tag color={row.isActive ? "green" : "default"}>{row.isActive ? "Đang dùng" : "Ngưng dùng"}</Tag>}
            description={<><span>{row.bankCode} · Phiên bản {row.version}</span><span>{row.columnMap.sheetName || "Sheet đầu tiên"} · Tiêu đề dòng {row.columnMap.headerRow || 1}</span></>}
            moreLabel={`Thông tin ${row.name}`} detailsTitle={row.name}
            details={<Space direction="vertical"><div>Ngày: {row.columnMap.date || "—"}</div><div>Thu: {row.columnMap.credit || "—"} · Chi: {row.columnMap.debit || "—"}</div><div>Số tiền: {row.columnMap.amount || "—"}</div><Space><Button size="small" onClick={() => handleEdit(row)}>Sửa</Button><span>Hoạt động <Switch size="small" aria-label={`Hoạt động ${row.name}`} checked={row.isActive} loading={updateMutation.isPending} onChange={() => void handleToggleActive(row)} /></span></Space></Space>}>
            <MobileListValues items={[{ label: "Định dạng", value: row.normalizeRule?.fileFormat === "HTML_XLS" ? ".xls HTML" : row.normalizeRule?.fileFormat === "BINARY_XLS" ? ".xls 97-2003" : ".xlsx" }]} />
          </MobileListItem>)}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có mẫu sao kê" />) : templatesQuery.data ? (
          <BankImportTemplateTable
            data={templatesQuery.data ?? []}
            loading={templatesQuery.isFetching}
            onEdit={handleEdit}
            onToggleActive={handleToggleActive}
          />
        ) : null}
      </div>

      {mobile && <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool}
        tools={[{ key: "search", label: "Mở tìm kiếm", icon: <SearchOutlined />, content: search, active: Boolean(query.keyword) }, { key: "filter", label: "Mở bộ lọc", icon: <FilterOutlined />, content: filters, active: Boolean(query.bankCode) || query.isActive !== undefined }]}
        actions={<Button size="small" type="text" aria-label="Thêm mẫu" icon={<PlusOutlined />} onClick={handleCreate} />}
        summary={mobileListSummary(templatesQuery, rows.length, filtered)}
        pagination={rows.length > 20 ? <Pagination size="small" simple current={page} pageSize={20} total={rows.length} onChange={setPage} /> : null} />}

      <BankImportTemplateUpsertModal
        open={open}
        initialValue={editing}
        defaultPresetKey={defaultPresetKey}
        loading={submitting}
        onCancel={() => {
          setOpen(false);
          setEditing(null);
          setDefaultPresetKey(undefined);
        }}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
