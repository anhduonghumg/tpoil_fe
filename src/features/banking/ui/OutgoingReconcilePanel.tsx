import React, { useEffect, useMemo, useState } from "react";
import { Button, Checkbox, Dropdown, Empty, Input, Modal, Pagination, Select, Space, Tabs, Tag, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { FilterOutlined, MoreOutlined, SearchOutlined, SyncOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { Link } from "react-router-dom";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { notify } from "../../../shared/lib/notification";
import {
  useBankAccountsOptions,
  useIgnoreBankTransactions,
  useOutgoingAutoMatch,
  useOutgoingDone,
  useOutgoingMatch,
  useOutgoingQueue,
  useOutgoingUnmatch,
  useRestoreBankTransaction,
} from "../hooks";
import type { OutgoingDoneRow, OutgoingGroup, OutgoingQueueRow, OutgoingSuggestion } from "../types";
import { accountText, formatMoney, sourceTag } from "../lib/format";
import { TxnMatchDrawer } from "./TxnMatchDrawer";
import "../../../shared/ui/data-grid.css";
import "../banking.css";

type Tab = OutgoingGroup | "done";
const TAB_LABEL: Record<Tab, string> = { sure: "Chắc chắn", review: "Cần xem", unknown: "Không tìm thấy", internal: "Nội bộ / phí NH", done: "Đã xử lý" };

const SuggestionCell = ({ suggestion, more }: { suggestion?: OutgoingSuggestion; more?: number }) =>
  suggestion ? (
    <div className="data-grid-stack">
      <span className="data-grid-clip">
        <Space size={4}>
          {sourceTag(suggestion.source)}
          <b>{suggestion.title}</b>
          <Tooltip title={suggestion.partyName}><span>{suggestion.partyCode ?? suggestion.partyName}</span></Tooltip>
          {suggestion.lineNo ? <span className="data-grid-sub">đợt {suggestion.lineNo}</span> : null}
          {more ? <span className="data-grid-sub">+{more} gợi ý</span> : null}
        </Space>
      </span>
      <span className="data-grid-clip data-grid-sub" style={!suggestion.exact && !suggestion.feeDiff ? { color: "#b45309" } : undefined}>
        {suggestion.reasons.join(" · ")}{!suggestion.exact && !suggestion.feeDiff ? ` · hồ sơ còn ${formatMoney(suggestion.remaining)}` : ""}
      </span>
    </div>
  ) : <span className="data-grid-sub">—</span>;

/**
 * Tiền ra trên sao kê → hồ sơ chi. Hệ thống tự tìm theo mã đơn, STK người nhận, số tiền; dòng
 * "Chắc chắn" khớp hàng loạt, dòng khác mở ngăn kéo để chọn (được chia một dòng cho nhiều đợt).
 */
export function OutgoingReconcilePanel({
  importId,
  onClearImport,
  onPayable,
  headerExtra,
}: {
  importId?: string;
  onClearImport: () => void;
  onPayable: (transactionId: string) => void;
  headerExtra?: React.ReactNode;
}) {
  const mobile = useIsMobile();
  const [tab, setTab] = useState<Tab | null>(null);
  const [searchText, setSearchText] = useState("");
  const [keyword, setKeyword] = useState("");
  const [bankAccountId, setBankAccountId] = useState<string>();
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
  const [withPairs, setWithPairs] = useState(true);
  const [donePage, setDonePage] = useState(1);
  const [mobilePage, setMobilePage] = useState(1);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [drawerId, setDrawerId] = useState<string>();
  const [ignoreIds, setIgnoreIds] = useState<string[] | null>(null);
  const [ignoreReason, setIgnoreReason] = useState("");
  const [unmatchRow, setUnmatchRow] = useState<OutgoingDoneRow | null>(null);
  const [unmatchReason, setUnmatchReason] = useState("");

  const filter = { bankAccountId, keyword: keyword || undefined, importId };
  const queueQuery = useOutgoingQueue(filter);
  const accountsQuery = useBankAccountsOptions();
  const autoMatch = useOutgoingAutoMatch();
  const match = useOutgoingMatch();
  const unmatch = useOutgoingUnmatch();
  const ignore = useIgnoreBankTransactions();
  const restore = useRestoreBankTransaction();
  const counts = queueQuery.data?.counts;
  const sums = queueQuery.data?.sums;

  /* Chưa chọn tab: mở nhóm đầu tiên đang có việc, khỏi bấm qua bảng trống. */
  const activeTab: Tab = tab ?? ((["sure", "review", "unknown", "internal"] as Tab[]).find((key) => (counts?.[key as OutgoingGroup] ?? 0) > 0) ?? "sure");
  const doneQuery = useOutgoingDone({ ...filter, page: donePage, pageSize: 30 }, activeTab === "done");
  useEffect(() => { setSelectedKeys([]); setMobilePage(1); }, [activeTab, keyword, bankAccountId, importId]);
  useEffect(() => setDonePage(1), [keyword, bankAccountId, importId]);

  const rows = useMemo(() => (queueQuery.data?.rows ?? []).filter((row) => row.group === activeTab), [queueQuery.data, activeTab]);
  const selectedRows = rows.filter((row) => selectedKeys.includes(row.id));
  const sum = (list: OutgoingQueueRow[]) => list.reduce((total, row) => total + row.remaining, 0);

  const runAuto = async (list: OutgoingQueueRow[]) => {
    const result = await autoMatch.mutateAsync(list.map((row) => row.id));
    if (result.matched.length) notify.success(`Đã khớp ${result.matched.length} giao dịch`);
    if (result.failed.length) notify.warning(`${result.failed.length} giao dịch chưa khớp được: ${result.failed[0].message}`);
    setSelectedKeys([]);
  };
  const confirmAuto = (list: OutgoingQueueRow[]) =>
    Modal.confirm({
      title: `Khớp ${list.length} giao dịch chắc chắn?`,
      content: (() => {
        const fees = list.filter((row) => row.suggestions[0]?.feeDiff);
        const feeTotal = fees.reduce((total, row) => total + (row.suggestions[0]?.feeDiff ?? 0), 0);
        return `Tổng ${formatMoney(sum(list))} đ. Đợt chưa ghi nhận chi sẽ được ghi nhận đã chi theo số tiền và ngày trên sao kê.${fees.length ? ` ${fees.length} dòng lệch nhỏ được tách ${formatMoney(feeTotal)} đ làm phí ngân hàng.` : ""}`;
      })(),
      okText: "Khớp",
      cancelText: "Hủy",
      onOk: () => runAuto(list),
    });
  const quickMatch = async (row: OutgoingQueueRow) => {
    const top = row.suggestions[0];
    if (!top) return;
    await match.mutateAsync({ transactionId: row.id, targets: [{ key: top.key, amountVnd: Math.min(top.remaining, row.remaining) }], feeVnd: top.feeDiff });
    notify.success(`Đã khớp ${top.title}${top.feeDiff ? ` · tách phí ${formatMoney(top.feeDiff)} đ` : ""}`);
  };
  const confirmInternal = (list: OutgoingQueueRow[]) => {
    const pairIds = withPairs ? list.map((row) => row.recognition?.pairedTransaction).filter((pair) => pair && !["ALLOCATED", "IGNORED"].includes(pair.reconciliationStatus)).map((pair) => pair!.id) : [];
    const fees = list.filter((row) => row.recognition?.kind === "BANK_FEE").map((row) => row.id);
    const internal = list.filter((row) => row.recognition?.kind !== "BANK_FEE").map((row) => row.id);
    Modal.confirm({
      title: `Xác nhận ${list.length} giao dịch nội bộ / phí?`,
      content: pairIds.length ? `Kèm ${pairIds.length} dòng đối ứng ở tài khoản công ty kia.` : "Các dòng được đánh dấu chuyển nội bộ / phí ngân hàng, không tính vào chi.",
      okText: "Xác nhận",
      cancelText: "Hủy",
      onOk: async () => {
        if (internal.length || pairIds.length) await ignore.mutateAsync({ ids: [...internal, ...pairIds], counterpartyType: "INTERNAL", reason: "Chuyển nội bộ giữa các tài khoản công ty" });
        if (fees.length) await ignore.mutateAsync({ ids: fees, counterpartyType: "OTHER", reason: "Phí / lãi ngân hàng" });
        setSelectedKeys([]);
      },
    });
  };

  const baseColumns: ColumnsType<OutgoingQueueRow> = [
    { title: "Ngày / TK chi", key: "date", width: 128, render: (_, row) => <div className="data-grid-stack"><span>{dayjs(row.txnDate).format("DD/MM/YYYY HH:mm")}</span><span className="data-grid-sub">{accountText(row.bankAccount)}</span></div> },
    {
      title: "Người nhận / nội dung", key: "content", width: 300,
      render: (_, row) => (
        <Tooltip title={row.description} placement="topLeft">
          <div className="data-grid-stack">
            <span className="data-grid-clip data-grid-strong">{row.recognition?.party?.partyCode || row.counterpartyName || row.recognition?.payerAccount || "Chưa rõ người nhận"}</span>
            <span className="data-grid-clip data-grid-sub">{row.description || "—"}</span>
          </div>
        </Tooltip>
      ),
    },
    {
      title: "Tiền ra", key: "amount", width: 130, align: "right",
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-num data-grid-strong banking-amount-out">−{formatMoney(row.remaining)}</span>
          <span className="data-grid-sub">{row.matched > 0 ? `đã khớp ${formatMoney(row.matched)}` : " "}</span>
        </div>
      ),
    },
  ];

  const moreMenu = (row: OutgoingQueueRow) => (
    <Dropdown
      trigger={["click"]}
      placement="bottomRight"
      menu={{
        items: [
          { key: "open", label: "Mở ngăn khớp", onClick: () => setDrawerId(row.id) },
          { key: "ignore", label: "Không phải chi theo hồ sơ — bỏ qua", onClick: () => { setIgnoreReason(""); setIgnoreIds([row.id]); } },
          { key: "payable", label: "Trừ thẳng công nợ NCC", onClick: () => onPayable(row.id) },
        ],
      }}
    >
      <Button size="small" type="text" icon={<MoreOutlined />} aria-label="Thêm thao tác" />
    </Dropdown>
  );

  const columnsByTab: Record<OutgoingGroup, ColumnsType<OutgoingQueueRow>> = {
    sure: [
      ...baseColumns,
      { title: "Hồ sơ chi", key: "target", width: 330, render: (_, row) => <SuggestionCell suggestion={row.suggestions[0]} /> },
      { title: "", key: "action", width: 120, align: "right", fixed: "right", render: (_, row) => <Space size={2}><Button size="small" type="primary" loading={match.isPending} onClick={() => quickMatch(row)}>Khớp</Button>{moreMenu(row)}</Space> },
    ],
    review: [
      ...baseColumns,
      { title: "Gợi ý", key: "target", width: 330, render: (_, row) => <SuggestionCell suggestion={row.suggestions[0]} more={row.suggestions.length - 1} /> },
      { title: "", key: "action", width: 120, align: "right", fixed: "right", render: (_, row) => <Space size={2}><Button size="small" type="primary" onClick={() => setDrawerId(row.id)}>Xem & khớp</Button>{moreMenu(row)}</Space> },
    ],
    unknown: [
      ...baseColumns,
      {
        title: "Vì sao chưa khớp", key: "recognition", width: 320,
        render: (_, row) => (
          <div className="data-grid-stack">
            <Tooltip title={row.hint}><span className="data-grid-clip" style={row.hint ? { color: "#b45309" } : undefined}>{row.hint ?? "Không có mã đơn, STK người nhận hay số tiền khớp hồ sơ nào"}</span></Tooltip>
            <span className="data-grid-clip data-grid-sub">{row.recognition?.party ? `${row.recognition.party.partyCode} · ${row.recognition.reason}` : row.recognition?.reason ?? "—"}</span>
          </div>
        ),
      },
      { title: "", key: "action", width: 120, align: "right", fixed: "right", render: (_, row) => <Space size={2}><Button size="small" onClick={() => setDrawerId(row.id)}>Tìm hồ sơ</Button>{moreMenu(row)}</Space> },
    ],
    internal: [
      ...baseColumns,
      { title: "Nhận diện", key: "recognition", width: 220, render: (_, row) => <span className="data-grid-clip">{row.recognition?.kind === "BANK_FEE" ? <Tag>Phí / lãi NH</Tag> : <Tag color="blue">Nội bộ</Tag>}<span className="data-grid-sub">{row.recognition?.reason}</span></span> },
      {
        title: "Dòng đối ứng", key: "pair", width: 190,
        render: (_, row) => {
          const pair = row.recognition?.pairedTransaction;
          if (!pair) return <span className="data-grid-sub">{row.recognition?.kind === "BANK_FEE" ? "—" : "Chưa thấy (chưa import TK kia?)"}</span>;
          return <div className="data-grid-stack"><span className="data-grid-clip">{pair.bankCode} · {pair.accountNo}</span><span className="data-grid-sub">{dayjs(pair.txnDate).format("DD/MM HH:mm")}{pair.reconciliationStatus === "IGNORED" ? " · đã xác nhận" : ""}</span></div>;
        },
      },
      { title: "", key: "action", width: 110, align: "right", fixed: "right", render: (_, row) => <Button size="small" type="link" style={{ padding: 0 }} onClick={() => setDrawerId(row.id)}>Không phải</Button> },
    ],
  };

  const doneColumns: ColumnsType<OutgoingDoneRow> = [
    { title: "Ngày / TK chi", key: "date", width: 128, render: (_, row) => <div className="data-grid-stack"><span>{dayjs(row.txnDate).format("DD/MM/YYYY HH:mm")}</span><span className="data-grid-sub">{accountText(row.bankAccount)}</span></div> },
    { title: "Người nhận / nội dung", key: "content", width: 300, render: (_, row) => <Tooltip title={row.description} placement="topLeft"><div className="data-grid-stack"><span className="data-grid-clip data-grid-strong">{row.counterpartyName || "—"}</span><span className="data-grid-clip data-grid-sub">{row.description}</span></div></Tooltip> },
    { title: "Tiền ra", key: "amount", width: 130, align: "right", render: (_, row) => <span className="data-grid-num data-grid-strong banking-amount-out">−{formatMoney(row.amount)}</span> },
    {
      title: "Kết quả", key: "result", width: 330,
      render: (_, row) => row.reconciliationStatus === "IGNORED"
        ? <div className="data-grid-stack"><span>Đã bỏ qua</span><span className="data-grid-clip data-grid-sub">{row.ignoredReason || "—"}</span></div>
        : <div className="data-grid-stack"><span className="data-grid-clip data-grid-strong">{row.links.map((link) => link.title).join(", ") || "Đã khớp"}</span><span className="data-grid-clip data-grid-sub">{row.links.map((link) => `${link.subtitle} · ${formatMoney(link.amount)}`).join("; ")}</span></div>,
    },
    {
      title: "", key: "action", width: 100, align: "right",
      render: (_, row) => row.reconciliationStatus === "IGNORED"
        ? <Button size="small" loading={restore.isPending} onClick={() => restore.mutate(row.id)}>Khôi phục</Button>
        : row.links.length && !row.links.some((link) => link.kind === "PAYABLE")
          ? <Button size="small" danger type="link" style={{ padding: 0 }} onClick={() => { setUnmatchReason(""); setUnmatchRow(row); }}>Đảo khớp</Button>
          : null,
    },
  ];

  const tabItems = (["sure", "review", "unknown", "internal", "done"] as Tab[]).map((key) => {
    const count = key === "done" ? null : counts?.[key] ?? 0;
    const label = `${TAB_LABEL[key]}${count ? ` (${count})` : ""}`;
    return { key, label: count && (key === "review" || key === "unknown") ? <span className="bank-tab-attention">{label}</span> : label };
  });
  const accountOptions = ((accountsQuery.data ?? []) as any[]).map((item) => ({ value: item.id, label: accountText(item) }));

  const toolbar = (
    <div className="bank-tabs-extra">
      <Input allowClear size="small" style={{ width: 220 }} prefix={<SearchOutlined />} placeholder="Nội dung, người nhận, mã GD" value={searchText}
        onChange={(event) => { setSearchText(event.target.value); if (!event.target.value) setKeyword(""); }} onPressEnter={() => setKeyword(searchText.trim())} />
      <Select size="small" allowClear placeholder="Mọi tài khoản" style={{ width: 170 }} value={bankAccountId} onChange={setBankAccountId} options={accountOptions} />
      <RefreshButton loading={queueQuery.isFetching} onClick={() => { queueQuery.refetch(); if (activeTab === "done") doneQuery.refetch(); }} />
    </div>
  );

  const undeclared = [...new Set(rows.map((row) => row.recognition?.undeclaredCompanyAccount).filter(Boolean))];
  const exactSure = activeTab === "sure" ? rows : [];

  return (
    <>
      {mobile ? (
        <Select size="small" style={{ width: "100%", marginBottom: 8 }} value={activeTab} onChange={(key) => setTab(key)} options={tabItems.map((item) => ({ value: item.key, label: `${TAB_LABEL[item.key as Tab]}${item.key !== "done" ? ` (${counts?.[item.key as OutgoingGroup] ?? 0})` : ""}` }))} />
      ) : (
        <div className="bank-tabs">
          <Tabs activeKey={activeTab} items={tabItems} onChange={(key) => setTab(key as Tab)} tabBarExtraContent={{ left: headerExtra, right: toolbar }} />
        </div>
      )}

      {importId ? (
        <div className="bank-note" style={{ marginBottom: 6 }}>
          Đang xem các dòng của lô vừa import. <Button size="small" type="link" style={{ padding: 0 }} onClick={onClearImport}>Xem tất cả</Button>
        </div>
      ) : null}
      {mobile ? <MobileActiveFilters items={[keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => { setKeyword(""); setSearchText(""); } } : null, bankAccountId ? { key: "account", label: accountOptions.find((item) => item.value === bankAccountId)?.label ?? "", onClear: () => setBankAccountId(undefined) } : null]} /> : null}
      {queueQuery.data?.truncated ? <div className="bank-note">Đang hiện 1.500 dòng mới nhất; lọc theo tài khoản để xem dòng cũ hơn.</div> : null}
      {activeTab === "internal" && undeclared.length ? (
        <div className="bank-note" style={{ marginBottom: 6 }}>
          <span className="bank-flag">Chưa khai báo</span> Tài khoản {undeclared.join(", ")} có vẻ của công ty — khai ở <Link to="/bank-accounts">Tài khoản công ty</Link> để nhận ra chuyển nội bộ.
        </div>
      ) : null}

      {activeTab !== "done" && (selectedRows.length || (activeTab === "sure" && exactSure.length) || (activeTab === "internal" && rows.length)) ? (
        <div className="banking-bulkbar">
          <span className="banking-bulkbar-count">
            {selectedRows.length ? `Đã chọn ${selectedRows.length} · ${formatMoney(sum(selectedRows))} đ` : `${rows.length} giao dịch · ${formatMoney(sums?.[activeTab as OutgoingGroup] ?? 0)} đ`}
          </span>
          {activeTab === "sure" ? (
            <Button size="small" type="primary" loading={autoMatch.isPending} onClick={() => confirmAuto(selectedRows.length ? selectedRows : rows)}>
              {selectedRows.length ? `Khớp ${selectedRows.length} dòng` : "Khớp tất cả"}
            </Button>
          ) : activeTab === "internal" ? (
            <>
              <Checkbox checked={withPairs} onChange={(event) => setWithPairs(event.target.checked)}>Kèm dòng đối ứng</Checkbox>
              <Button size="small" type="primary" loading={ignore.isPending} onClick={() => confirmInternal(selectedRows.length ? selectedRows : rows)}>
                {selectedRows.length ? `Xác nhận ${selectedRows.length} dòng` : "Xác nhận tất cả"}
              </Button>
            </>
          ) : activeTab === "unknown" && selectedRows.length ? (
            <Button size="small" onClick={() => { setIgnoreReason(""); setIgnoreIds(selectedRows.map((row) => row.id)); }}>Bỏ qua {selectedRows.length} dòng</Button>
          ) : null}
          {selectedRows.length ? <Button size="small" type="text" onClick={() => setSelectedKeys([])}>Bỏ chọn</Button> : null}
        </div>
      ) : null}

      {mobile ? (
        <>
          {activeTab === "done" ? (
            (doneQuery.data?.rows ?? []).length ? (
              <MobileList>
                {(doneQuery.data?.rows ?? []).map((row) => (
                  <MobileListItem key={row.id} title={row.counterpartyName || row.description} description={<><span>{dayjs(row.txnDate).format("DD/MM/YYYY")} · {accountText(row.bankAccount)}</span><span>{row.reconciliationStatus === "IGNORED" ? `Bỏ qua: ${row.ignoredReason ?? ""}` : row.links.map((link) => link.title).join(", ")}</span></>} moreLabel="Thao tác" details={doneColumns[4].render?.(undefined, row, 0) as React.ReactNode}>
                    <MobileListValues items={[{ label: "Tiền ra", value: `${formatMoney(row.amount)} đ` }]} />
                  </MobileListItem>
                ))}
              </MobileList>
            ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có tiền ra đã xử lý" />
          ) : rows.length ? (
            <MobileList>
              {rows.slice((mobilePage - 1) * 30, mobilePage * 30).map((row) => (
                <MobileListItem
                  key={row.id}
                  title={row.recognition?.party?.partyCode || row.counterpartyName || "Chưa rõ người nhận"}
                  description={<><span>{dayjs(row.txnDate).format("DD/MM/YYYY HH:mm")} · {accountText(row.bankAccount)}</span><span>{row.suggestions[0] ? `${row.suggestions[0].title} · ${row.suggestions[0].reasons.join(" · ")}` : row.description}</span></>}
                  moreLabel="Thao tác"
                  details={<Space direction="vertical">{activeTab === "sure" ? <Button size="small" type="primary" onClick={() => quickMatch(row)}>Khớp</Button> : null}<Button size="small" onClick={() => setDrawerId(row.id)}>Mở ngăn khớp</Button><Button size="small" onClick={() => { setIgnoreReason(""); setIgnoreIds([row.id]); }}>Bỏ qua</Button></Space>}
                >
                  <MobileListValues items={[{ label: "Tiền ra", value: `${formatMoney(row.remaining)} đ` }]} />
                </MobileListItem>
              ))}
            </MobileList>
          ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có giao dịch trong nhóm này" />}
          <MobileListToolbar
            openTool={activeTool}
            onToolChange={setActiveTool}
            tools={[
              { key: "search", label: "Tìm", icon: <SearchOutlined />, active: Boolean(keyword), content: <Input.Search size="small" aria-label="Tìm tiền ra" allowClear value={searchText} onChange={(event) => { setSearchText(event.target.value); if (!event.target.value) setKeyword(""); }} onSearch={(value) => { setKeyword(value.trim()); setActiveTool(null); }} /> },
              { key: "filter", label: "Tài khoản", icon: <FilterOutlined />, active: Boolean(bankAccountId), content: <Select size="small" aria-label="Tài khoản" allowClear style={{ width: "100%" }} placeholder="Mọi tài khoản" value={bankAccountId} options={accountOptions} onChange={(value) => { setBankAccountId(value); setActiveTool(null); }} /> },
            ]}
            actions={<Button size="small" type="text" aria-label="Tải lại" icon={<SyncOutlined />} onClick={() => queueQuery.refetch()} />}
            summary={queueQuery.isLoading ? "Đang tải…" : activeTab === "done" ? `Đã xử lý: ${doneQuery.data?.total ?? 0}` : `${rows.length} · ${formatMoney(sum(rows))} đ`}
            pagination={activeTab === "done" ? ((doneQuery.data?.total ?? 0) > 30 ? <Pagination size="small" simple current={donePage} pageSize={30} total={doneQuery.data?.total ?? 0} onChange={setDonePage} /> : null) : rows.length > 30 ? <Pagination size="small" simple current={mobilePage} pageSize={30} total={rows.length} onChange={setMobilePage} /> : null}
          />
        </>
      ) : activeTab === "done" ? (
        <CommonTable<OutgoingDoneRow>
          tableKey="banking-outgoing:done"
          className="data-grid"
          rowKey="id"
          size="small"
          loading={doneQuery.isLoading}
          columns={doneColumns}
          dataSource={doneQuery.data?.rows ?? []}
          pagination={{ current: donePage, pageSize: 30, total: doneQuery.data?.total ?? 0, showSizeChanger: false, hideOnSinglePage: true, onChange: setDonePage, showTotal: (total) => `${total} giao dịch` }}
          locale={{ emptyText: "Chưa có tiền ra đã xử lý" }}
        />
      ) : (
        <CommonTable<OutgoingQueueRow>
          tableKey={`banking-outgoing:${activeTab}`}
          className="data-grid"
          rowKey="id"
          size="small"
          loading={queueQuery.isLoading}
          columns={columnsByTab[activeTab]}
          dataSource={rows}
          rowSelection={activeTab === "review" ? undefined : { selectedRowKeys: selectedKeys, onChange: setSelectedKeys }}
          pagination={{ pageSize: 30, showSizeChanger: false, hideOnSinglePage: true, showTotal: (total) => `${total} giao dịch` }}
          locale={{
            emptyText: queueQuery.isError ? "Không tải được tiền ra" : activeTab === "sure" ? "Không có dòng nào khớp chắc chắn" : activeTab === "review" ? "Không có dòng cần xem" : activeTab === "unknown" ? "Mọi tiền ra đều đã tìm thấy hồ sơ" : "Không có chuyển nội bộ / phí chờ xác nhận",
          }}
        />
      )}

      <TxnMatchDrawer
        transactionId={drawerId}
        onClose={() => setDrawerId(undefined)}
        onIgnore={(id) => { setDrawerId(undefined); setIgnoreReason(""); setIgnoreIds([id]); }}
        onPayable={(id) => { setDrawerId(undefined); onPayable(id); }}
      />

      <Modal className="banking-modal" open={Boolean(ignoreIds)} title={`Bỏ qua ${ignoreIds?.length ?? 0} giao dịch`} okText="Bỏ qua" cancelText="Đóng" width={440} confirmLoading={ignore.isPending}
        onCancel={() => setIgnoreIds(null)}
        onOk={async () => {
          if (ignoreReason.trim().length < 3) return void notify.error("Nhập lý do");
          await ignore.mutateAsync({ ids: ignoreIds!, counterpartyType: "OTHER", reason: ignoreReason.trim() });
          setIgnoreIds(null);
          setSelectedKeys([]);
        }}
      >
        <div className="bank-note" style={{ marginBottom: 8 }}>Dùng cho tiền ra không thuộc hồ sơ chi nào (hoàn tiền, chuyển nhầm…). Khôi phục được ở tab Đã xử lý.</div>
        <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} value={ignoreReason} onChange={(event) => setIgnoreReason(event.target.value)} placeholder="Lý do" />
      </Modal>

      <Modal className="banking-modal" open={Boolean(unmatchRow)} title="Đảo khớp" okText="Đảo khớp" okButtonProps={{ danger: true }} cancelText="Đóng" width={460} confirmLoading={unmatch.isPending}
        onCancel={() => setUnmatchRow(null)}
        onOk={async () => {
          if (unmatchReason.trim().length < 3) return void notify.error("Nhập lý do");
          await unmatch.mutateAsync({ transactionId: unmatchRow!.id, reason: unmatchReason.trim() });
          notify.success("Đã đảo khớp; dòng sao kê quay lại hàng đợi");
          setUnmatchRow(null);
        }}
      >
        <div className="bank-note" style={{ marginBottom: 8 }}>
          Gỡ {unmatchRow?.links.map((link) => link.title).join(", ")}. Lần chi đã ghi nhận vẫn giữ (về "đã chi · chờ khớp"); muốn bỏ lần chi thì xóa ở màn Chi tiền.
        </div>
        <Input.TextArea autoSize={{ minRows: 2, maxRows: 4 }} value={unmatchReason} onChange={(event) => setUnmatchReason(event.target.value)} placeholder="Lý do (lưu nhật ký)" />
      </Modal>
    </>
  );
}
