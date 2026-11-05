import { useState } from "react";
import { Alert, Button, Input, Pagination, Skeleton, Space } from "antd";
import { PlusOutlined, SearchOutlined } from "@ant-design/icons";
import { useBankPurposeList } from "../hooks";
import { BankPurposesTable } from "../ui/BankPurposesTable";
import { BankPurposeUpsertOverlay } from "../ui/BankPurposeUpsertOverlay";
import type { BankTransactionPurposeItem } from "../types";
import { MobileActiveFilters, MobileListToolbar } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";

export default function BankPurposesPage() {
  const mobile = useIsMobile();
  const [draftKeyword, setDraftKeyword] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [openOverlay, setOpenOverlay] = useState(false);
  const [editingRow, setEditingRow] = useState<BankTransactionPurposeItem | null>(null);
  const query = useBankPurposeList({ keyword, page, pageSize });
  const total = query.data?.total ?? 0;
  const applySearch = (value: string) => { setKeyword(value.trim()); setPage(1); setActiveTool(null); };
  const clearSearch = () => { setDraftKeyword(""); applySearch(""); };
  const create = () => { setEditingRow(null); setOpenOverlay(true); };
  const search = <Input.Search size="small" aria-label="Tìm mục đích giao dịch" allowClear value={draftKeyword}
    placeholder="Tìm mã, tên, phân hệ..." onChange={(event) => { setDraftKeyword(event.target.value); if (!event.target.value) clearSearch(); }} onSearch={applySearch} />;
  return <div className="page-shell">
    {!mobile && <Space wrap style={{ marginBottom: 12 }}>{search}<Button size="small" icon={<PlusOutlined />} onClick={create}>Thêm mục đích</Button></Space>}
    {mobile && <MobileActiveFilters items={[keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: clearSearch } : null]} />}
    {query.isError && <Alert type="error" showIcon message="Không tải được mục đích giao dịch" />}
    {query.isPending && !query.data ? <Skeleton active paragraph={{ rows: 4 }} /> : query.data ? <BankPurposesTable
      mobile={mobile} loading={query.isFetching} data={query.data.items} total={total} page={page} pageSize={pageSize}
      onChangePage={(p, ps) => { setPage(p); setPageSize(ps); }} onEdit={(row) => { setEditingRow(row); setOpenOverlay(true); }} /> : null}
    {mobile && <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool}
      tools={[{ key: "search", label: "Mở tìm kiếm", icon: <SearchOutlined />, content: search, active: Boolean(keyword) }]}
      actions={<Button size="small" type="text" aria-label="Thêm mục đích" icon={<PlusOutlined />} onClick={create} />}
      summary={mobileListSummary(query, total, Boolean(keyword))}
      pagination={total > pageSize ? <Pagination size="small" simple current={page} pageSize={pageSize} total={total} onChange={setPage} /> : null} />}
    <BankPurposeUpsertOverlay open={openOverlay} initialValues={editingRow} onClose={() => setOpenOverlay(false)} />
  </div>;
}
