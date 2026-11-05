import React, { useMemo, useState } from "react";
import { Alert, Button, Empty, Input, Pagination, Select, Skeleton, Space, Switch, Tag } from "antd";
import { FilterOutlined, PlusOutlined, SearchOutlined } from "@ant-design/icons";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import BankAccountFilter from "../ui/BankAccountFilter";
import BankAccountTable from "../ui/BankAccountTable";
import BankAccountUpsertModal from "../ui/BankAccountUpsertModal";
import {
  useBankAccounts,
  useCreateBankAccount,
  useUpdateBankAccount,
} from "../hooks";
import type {
  BankAccount,
  BankAccountListQuery,
  UpsertBankAccountPayload,
} from "../types";

export default function BankAccountsPage() {
  const mobile = useIsMobile();
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState<BankAccountListQuery>({});
  const [draftKeyword, setDraftKeyword] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<BankAccount | null>(null);

  const listQuery = useMemo(
    () => ({
      ...query,
      keyword: query.keyword?.trim() || undefined,
    }),
    [query],
  );

  const accountsQuery = useBankAccounts(listQuery);
  const createMutation = useCreateBankAccount();
  const updateMutation = useUpdateBankAccount();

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
    setOpen(true);
  };

  const handleEdit = (row: BankAccount) => {
    setEditing(row);
    setOpen(true);
  };

  const handleSubmit = async (payload: UpsertBankAccountPayload) => {
    if (editing) {
      await updateMutation.mutateAsync({ id: editing.id, payload });
    } else {
      await createMutation.mutateAsync(payload);
    }
    setOpen(false);
    setEditing(null);
  };

  const handleToggleActive = async (row: BankAccount) => {
    await updateMutation.mutateAsync({
      id: row.id,
      payload: {
        bankCode: row.bankCode,
        bankName: row.bankName ?? "",
        accountNo: row.accountNo,
        accountName: row.accountName ?? "",
        currency: row.currency,
        isActive: !row.isActive,
      },
    });
  };

  const rows = accountsQuery.data ?? [];
  const filtered = Boolean(query.keyword) || query.isActive !== undefined;
  const clearKeyword = () => { setDraftKeyword(""); setQuery((prev) => ({ ...prev, keyword: undefined })); setPage(1); };
  const clearStatus = () => { setQuery((prev) => ({ ...prev, isActive: undefined })); setPage(1); };
  const search = <Input.Search size="small" aria-label="Tìm tài khoản ngân hàng" allowClear value={draftKeyword}
    placeholder="Tìm số tài khoản, tên, ngân hàng..." onChange={(event) => { setDraftKeyword(event.target.value); if (!event.target.value) clearKeyword(); }} onSearch={handleSearch} />;
  const status = <Select size="small" aria-label="Lọc trạng thái tài khoản" style={{ width: "100%" }}
    value={query.isActive === undefined ? "ALL" : query.isActive ? "ACTIVE" : "INACTIVE"}
    options={[{ value: "ALL", label: "Tất cả" }, { value: "ACTIVE", label: "Đang dùng" }, { value: "INACTIVE", label: "Ngưng dùng" }]}
    onChange={(value) => { setQuery((prev) => ({ ...prev, isActive: value === "ALL" ? undefined : value === "ACTIVE" })); setPage(1); setActiveTool(null); }} />;

  return (
    <div className="space-y-4">
      {!mobile && <BankAccountFilter
        value={query}
        draftKeyword={draftKeyword}
        onDraftKeywordChange={setDraftKeyword}
        onSearch={handleSearch}
        onChange={(patch) => setQuery((prev) => ({ ...prev, ...patch }))}
        onCreate={handleCreate}
      />}

      {mobile && <MobileActiveFilters items={[
        query.keyword ? { key: "keyword", label: `Tìm: ${query.keyword}`, onClear: clearKeyword } : null,
        query.isActive !== undefined ? { key: "status", label: query.isActive ? "Đang dùng" : "Ngưng dùng", onClear: clearStatus } : null,
      ]} />}
      {accountsQuery.isError && <Alert type="error" showIcon message="Không tải được tài khoản ngân hàng" />}

      <div>
        {accountsQuery.isPending && !accountsQuery.data ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : accountsQuery.data && mobile ? (rows.length ? <MobileList>{rows.slice((page - 1) * 20, page * 20).map((row) => <MobileListItem
          key={row.id} title={row.accountNo} status={<Tag color={row.isActive ? "green" : "default"}>{row.isActive ? "Đang dùng" : "Ngưng dùng"}</Tag>}
          description={<><span>{row.bankName || row.bankCode}</span><span>{row.accountName || "—"}</span></>}
          moreLabel={`Thông tin tài khoản ${row.accountNo}`} detailsTitle={row.accountNo}
          details={<Space wrap><Button size="small" onClick={() => handleEdit(row)}>Sửa</Button><span>Hoạt động <Switch size="small" aria-label={`Hoạt động tài khoản ${row.accountNo}`} checked={row.isActive} loading={updateMutation.isPending} onChange={() => void handleToggleActive(row)} /></span></Space>}>
          <MobileListValues items={[{ label: "Mã ngân hàng", value: row.bankCode }, { label: "Tiền tệ", value: row.currency }]} />
        </MobileListItem>)}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có tài khoản ngân hàng" />) : accountsQuery.data ? (
          <BankAccountTable
            data={accountsQuery.data ?? []}
            loading={accountsQuery.isFetching}
            onEdit={handleEdit}
            onToggleActive={handleToggleActive}
          />
        ) : null}
      </div>

      {mobile && <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool}
        tools={[{ key: "search", label: "Mở tìm kiếm", icon: <SearchOutlined />, content: search, active: Boolean(query.keyword) }, { key: "filter", label: "Mở bộ lọc", icon: <FilterOutlined />, content: status, active: query.isActive !== undefined }]}
        actions={<Button size="small" type="text" aria-label="Thêm tài khoản" icon={<PlusOutlined />} onClick={handleCreate} />}
        summary={mobileListSummary(accountsQuery, rows.length, filtered)}
        pagination={rows.length > 20 ? <Pagination size="small" simple current={page} pageSize={20} total={rows.length} onChange={setPage} /> : null} />}

      <BankAccountUpsertModal
        open={open}
        initialValue={editing}
        loading={submitting}
        onCancel={() => {
          setOpen(false);
          setEditing(null);
        }}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
