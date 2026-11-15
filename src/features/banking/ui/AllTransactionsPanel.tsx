import React, { useMemo, useState } from "react";
import { Alert, Button, DatePicker, Form, Input, Modal, Pagination, Popconfirm, Segmented, Select, Space } from "antd";
import { DeleteOutlined, FilterOutlined, SearchOutlined, SyncOutlined, ThunderboltOutlined } from "@ant-design/icons";
import { MobileActiveFilters, MobileListToolbar } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import type { Dayjs } from "dayjs";
import {
  useBankAccountsOptions,
  useBankTransactions,
  useBulkQuickMatchBankTransactions,
  useDeleteBankTransaction,
  useDeleteMultipleBankTransactions,
} from "../hooks";
import type { BankTransactionItem, BankTransactionListQuery, BankTxnDirection, BankTxnMatchStatus } from "../types";
import { StatementTable } from "./StatementTable";
import { FilterButton, FilterTags, RefreshButton } from "../../../shared/ui/TableFilter";
import type { ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { notify } from "../../../shared/lib/notification";
import { accountText } from "../lib/format";
import "../banking.css";

const { RangePicker } = DatePicker;

type MoreFilters = {
  range?: [Dayjs, Dayjs] | null;
  confirmed?: "true" | "false" | "";
};

const MATCH_OPTIONS: { value: BankTxnMatchStatus; label: string }[] = [
  { value: "UNMATCHED", label: "Chưa khớp" },
  { value: "PARTIAL_MATCHED", label: "Khớp một phần" },
  { value: "AUTO_MATCHED", label: "Tự động khớp" },
  { value: "MANUAL_MATCHED", label: "Khớp thủ công" },
];

/** Toàn bộ giao dịch sao kê (cả vào lẫn ra): tra cứu, xóa dòng nhập sai, khớp nhanh theo luật cũ. */
export function AllTransactionsPanel({ onOpenOutgoing }: { onOpenOutgoing: (row: BankTransactionItem) => void }) {
  const mobile = useIsMobile();
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState("");

  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const [keyword, setKeyword] = useState("");
  const [bankAccountId, setBankAccountId] = useState<string>();
  const [direction, setDirection] = useState<BankTxnDirection | "">("");
  const [matchStatus, setMatchStatus] = useState<BankTxnMatchStatus>();
  const [more, setMore] = useState<MoreFilters>({ confirmed: "" });
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterForm] = Form.useForm<MoreFilters>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const accountsQuery = useBankAccountsOptions();

  /* Bộ lọc áp dụng ngay khi đổi: trước đây phải bấm "Tìm kiếm" thì mới lọc, dễ tưởng
     bảng đang lọc mà thực ra chưa. */
  const query = useMemo<BankTransactionListQuery>(() => ({
    page,
    pageSize,
    bankAccountId,
    keyword: keyword.trim() || undefined,
    direction: direction || undefined,
    matchStatus,
    confirmed: more.confirmed ?? "",
    fromDate: more.range?.[0]?.format("YYYY-MM-DD"),
    toDate: more.range?.[1]?.format("YYYY-MM-DD"),
  }), [page, pageSize, bankAccountId, keyword, direction, matchStatus, more]);

  const { data, isLoading, isFetching, isError, refetch } = useBankTransactions(query);
  const bulkQuickMatchMutation = useBulkQuickMatchBankTransactions();
  const deleteOneMut = useDeleteBankTransaction();
  const deleteManyMut = useDeleteMultipleBankTransactions();

  const rows = data?.data ?? [];
  const meta = data?.meta;
  const accounts = (accountsQuery.data ?? []) as any[];

  const resetPage = () => {
    setPage(1);
    setSelectedRowKeys([]);
  };

  const handleOpenMatch = (row: BankTransactionItem) => onOpenOutgoing(row);

  const handleDeleteOne = (row: BankTransactionItem) => {
    Modal.confirm({
      title: "Xóa giao dịch này?",
      content: "Chỉ có thể xóa giao dịch chưa khớp và chưa xác nhận.",
      okText: "Xóa",
      okButtonProps: { danger: true },
      cancelText: "Hủy",
      onOk: () => deleteOneMut.mutateAsync(row.id),
    });
  };

  const handleBulkQuickMatch = () => {
    Modal.confirm({
      title: "Khớp nhanh giao dịch",
      content: `Xác nhận khớp nhanh ${selectedRowKeys.length} giao dịch đã chọn? Hệ thống chỉ xử lý các dòng đủ điều kiện an toàn.`,
      okText: "Xác nhận",
      cancelText: "Hủy",
      onOk: async () => {
        const result = await bulkQuickMatchMutation.mutateAsync(selectedRowKeys.map(String));
        if (result.successIds.length > 0) {
          setSelectedRowKeys((prev) => prev.filter((x) => !result.successIds.includes(String(x))));
        } else {
          notify.warning("Không có giao dịch nào đủ điều kiện khớp nhanh");
        }
        refetch();
      },
    });
  };

  const moreCount = Number(Boolean(more.range)) + Number(Boolean(more.confirmed));
  const clearMore = (patch: Partial<MoreFilters>) => {
    filterForm.setFieldsValue(patch as any);
    setMore((current) => ({ ...current, ...patch }));
    resetPage();
  };
  const filterTags = [
    more.range
      ? { key: "range", label: `Ngày: ${more.range[0].format("DD/MM/YYYY")} – ${more.range[1].format("DD/MM/YYYY")}`, onClear: () => clearMore({ range: null }) }
      : null,
    more.confirmed
      ? { key: "confirmed", label: more.confirmed === "true" ? "Đã xác nhận" : "Chưa xác nhận", onClear: () => clearMore({ confirmed: "" }) }
      : null,
  ].filter(Boolean) as ActiveFilterTag[];

  const filterPanel = (
    <Form
      className="page-shell-filter-panel"
      form={filterForm}
      layout="vertical"
      size="small"
      initialValues={{ confirmed: "" }}
      onFinish={(values) => {
        setMore(values);
        resetPage();
        setFilterOpen(false);
        setActiveTool(null);
      }}
    >
      <Form.Item name="range" label="Khoảng ngày giao dịch">
        <RangePicker format="DD/MM/YYYY" style={{ width: "100%" }} />
      </Form.Item>
      <Form.Item name="confirmed" label="Xác nhận">
        <Select options={[{ value: "", label: "Tất cả" }, { value: "true", label: "Đã xác nhận" }, { value: "false", label: "Chưa xác nhận" }]} />
      </Form.Item>
      <Space style={{ width: "100%", justifyContent: "flex-end" }}>
        <Button size="small" onClick={() => { filterForm.resetFields(); setMore({ confirmed: "" }); resetPage(); setFilterOpen(false); }}>
          Xóa lọc
        </Button>
        <Button size="small" type="primary" htmlType="submit">Áp dụng</Button>
      </Space>
    </Form>
  );

  return (
        <>
          {!mobile && <div className="table-filter-toolbar" style={{ marginBottom: 0 }}>
            <div className="table-filter-toolbar-left">
              <Input.Search
                size="small"
                allowClear
                className="page-shell-search"
                placeholder="Nội dung, đối tác, mã giao dịch"
                onSearch={(value) => { setKeyword(value); resetPage(); }}
                onChange={(event) => { if (!event.target.value && keyword) { setKeyword(""); resetPage(); } }}
              />
              <Select
                size="small"
                allowClear
                placeholder="Tất cả tài khoản"
                value={bankAccountId}
                onChange={(value) => { setBankAccountId(value); resetPage(); }}
                style={{ width: 210 }}
                options={accounts.map((item) => ({ value: item.id, label: `${accountText(item)}${item.accountName ? ` — ${item.accountName}` : ""}` }))}
              />
              <Segmented<BankTxnDirection | "">
                size="small"
                value={direction}
                onChange={(value) => { setDirection(value); resetPage(); }}
                options={[{ value: "", label: "Tất cả" }, { value: "IN", label: "Tiền vào" }, { value: "OUT", label: "Tiền ra" }]}
              />
              <Select
                size="small"
                allowClear
                placeholder="Trạng thái khớp"
                value={matchStatus}
                onChange={(value) => { setMatchStatus(value); resetPage(); }}
                style={{ width: 150 }}
                options={MATCH_OPTIONS}
              />
            </div>
            <div className="table-filter-toolbar-right">
              <FilterButton count={moreCount} open={filterOpen} onOpenChange={setFilterOpen} content={filterPanel} />
              <RefreshButton loading={isFetching} onClick={() => refetch()} />
            </div>
          </div>}
          {mobile ? <MobileActiveFilters items={[
            keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => { setKeyword(""); setSearchDraft(""); resetPage(); } } : null,
            bankAccountId ? { key: "account", label: `Tài khoản: ${accountText(accounts.find((item) => item.id === bankAccountId))}`, onClear: () => { setBankAccountId(undefined); resetPage(); } } : null,
            direction ? { key: "direction", label: direction === "IN" ? "Tiền vào" : "Tiền ra", onClear: () => { setDirection(""); resetPage(); } } : null,
            matchStatus ? { key: "match", label: MATCH_OPTIONS.find((item) => item.value === matchStatus)?.label ?? matchStatus, onClear: () => { setMatchStatus(undefined); resetPage(); } } : null,
            ...filterTags,
          ]} /> : <FilterTags items={filterTags} />}
          {isError && <Alert type="error" showIcon message="Không tải được giao dịch sao kê" />}

          {selectedRowKeys.length ? (
            <div className="banking-bulkbar">
              <span className="banking-bulkbar-count">Đã chọn {selectedRowKeys.length} giao dịch</span>
              <Button size="small" type="primary" icon={<ThunderboltOutlined />} loading={bulkQuickMatchMutation.isPending} onClick={handleBulkQuickMatch}>
                Khớp nhanh
              </Button>
              <Popconfirm
                title={`Xóa ${selectedRowKeys.length} giao dịch đã chọn?`}
                description="Chỉ các giao dịch chưa khớp và chưa xác nhận mới được xóa."
                okText="Xóa"
                okButtonProps={{ danger: true }}
                cancelText="Hủy"
                onConfirm={() => deleteManyMut.mutate(selectedRowKeys as string[], { onSuccess: () => setSelectedRowKeys([]) })}
              >
                <Button size="small" danger icon={<DeleteOutlined />} loading={deleteManyMut.isPending}>Xóa</Button>
              </Popconfirm>
              <Button size="small" type="text" onClick={() => setSelectedRowKeys([])}>Bỏ chọn</Button>
            </div>
          ) : null}

          <StatementTable
            mobile={mobile}
            data={rows}
            loading={isLoading || bulkQuickMatchMutation.isPending || deleteOneMut.isPending}
            page={meta?.page || page}
            pageSize={meta?.pageSize || pageSize}
            total={meta?.total || 0}
            onChangePage={(nextPage, nextSize) => { setPage(nextPage); setPageSize(nextSize); }}
            onOpenMatch={handleOpenMatch}
            selectedRowKeys={selectedRowKeys}
            onChangeSelectedRowKeys={setSelectedRowKeys}
            onDeleteOne={handleDeleteOne}
          />
          {mobile && <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool} tools={[
            { key: "search", label: "Tìm giao dịch", icon: <SearchOutlined />, active: Boolean(keyword), content: <Input.Search size="small" aria-label="Tìm giao dịch" allowClear value={searchDraft} onChange={(event) => { setSearchDraft(event.target.value); if (!event.target.value) { setKeyword(""); resetPage(); } }} onSearch={(value) => { setKeyword(value.trim()); resetPage(); setActiveTool(null); }} /> },
            { key: "filter", label: "Lọc giao dịch", icon: <FilterOutlined />, active: Boolean(bankAccountId || direction || matchStatus || moreCount), content: <Space direction="vertical" style={{ width: "100%" }}>
              <Select size="small" aria-label="Tài khoản" allowClear placeholder="Tất cả tài khoản" value={bankAccountId} onChange={(value) => { setBankAccountId(value); resetPage(); }} style={{ width: "100%" }} options={accounts.map((item) => ({ value: item.id, label: accountText(item) }))} />
              <Select size="small" aria-label="Chiều giao dịch" value={direction} onChange={(value) => { setDirection(value); resetPage(); }} style={{ width: "100%" }} options={[{ value: "", label: "Tất cả" }, { value: "IN", label: "Tiền vào" }, { value: "OUT", label: "Tiền ra" }]} />
              <Select size="small" aria-label="Trạng thái khớp" allowClear placeholder="Trạng thái khớp" value={matchStatus} onChange={(value) => { setMatchStatus(value); resetPage(); }} style={{ width: "100%" }} options={MATCH_OPTIONS} />{filterPanel}
            </Space> },
          ]} actions={<Button size="small" type="text" aria-label="Tải lại" icon={<SyncOutlined />} onClick={() => refetch()} />}
            summary={isLoading && !data ? "Đang tải…" : isError && !data ? "Chưa tải được" : `${keyword || bankAccountId || direction || matchStatus || moreCount ? "Kết quả" : "Toàn bộ"}: ${meta?.total ?? 0}`}
            pagination={(meta?.total ?? 0) > pageSize ? <Pagination size="small" simple current={page} pageSize={pageSize} total={meta?.total ?? 0} onChange={setPage} /> : null} />}
        </>
  );
}
