import { extractApiError } from "../../../shared/lib/httpError";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Checkbox, Drawer, Dropdown, Empty, Input, InputNumber, Modal, Pagination, Select, Space, Table, Tabs, Tag, Tooltip, Typography } from "antd";
import type { MenuProps } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { DownloadOutlined, FilterOutlined, MoreOutlined, PlusOutlined, SearchOutlined, SyncOutlined } from "@ant-design/icons";
import { CommonTable, TextColumnFilter } from "../../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { Link, useSearchParams } from "react-router-dom";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { useBankAccountsOptions, useIncomingBankTransactions, useIgnoreBankTransactions, useIncomingOther, useIncomingOtherMatch, useIncomingOtherUndo, useRecognizeBankTransactions, useRestoreBankTransaction } from "../../banking/hooks";
import { IncomingOtherModal } from "../../banking/ui/IncomingOtherModal";
import ImportStatementModal from "../../banking/ui/ImportStatementModal";
import { ManualBankTransactionModal } from "../../banking/ui/ManualBankTransactionModal";
import type { BankTransactionItem } from "../../banking/types";
import { useAllocateBankReceipt, useBankReceiptSuggestions, usePostBankReceiptsFifo, useReceivables, useReverseBankReceipt } from "../hooks";
import { ReverseReceiptModal } from "../ui/ReverseReceiptModal";
import { formatMoney } from "../ui/labels";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { FilterTags } from "../../../shared/ui/TableFilter";
import "../../../shared/ui/data-grid.css";
import "../../banking/banking.css";
import { RecognitionTag } from "../../banking/ui/RecognitionTag";
import { BankFilterBar, rangeQuery, type DateRange } from "../../banking/ui/BankFilterBar";

const receiptStatusLabel: Record<string, { label: string; color: string }> = {
  PENDING: { label: "Chờ xử lý", color: "gold" },
  SUGGESTED: { label: "Có gợi ý", color: "blue" },
  PARTIALLY_ALLOCATED: { label: "Phân bổ một phần", color: "orange" },
  ALLOCATED: { label: "Đã phân bổ", color: "green" },
  IGNORED: { label: "Bỏ qua", color: "default" },
};

function ReceiptDrawer({ transaction, onClose }: { transaction?: BankTransactionItem; onClose: () => void }) {
  const [customerPartyId, setCustomerPartyId] = useState<string>();
  const [draft, setDraft] = useState<Record<string, number>>({});
  const suggestionsQuery = useBankReceiptSuggestions(transaction?.id, Boolean(transaction));
  const customerItemsQuery = useReceivables(
    { customerPartyId, onlyOpen: true, page: 1, limit: 100 },
    Boolean(customerPartyId && transaction),
  );
  const allocateMutation = useAllocateBankReceipt();
  const suggestionRows = suggestionsQuery.data?.suggestions ?? [];

  useEffect(() => {
    if (!transaction) return;
    setCustomerPartyId(undefined);
    setDraft(Object.fromEntries((suggestionsQuery.data?.suggestions ?? []).map((row) => [row.openItemId, Number(row.suggestedAmount)])));
  }, [transaction?.id, suggestionsQuery.data?.transaction?.id]);

  const candidateRows = useMemo(() => {
    const byId = new Map<string, any>();
    for (const row of suggestionRows) byId.set(row.openItemId, row);
    for (const row of customerItemsQuery.data?.items ?? []) {
      byId.set(row.id, {
        openItemId: row.id,
        customer: row.customer,
        salesOrder: row.salesOrder,
        dueDate: row.dueDate,
        outstandingAmount: row.outstandingAmount,
        suggestedAmount: "0",
        score: 0,
      });
    }
    return [...byId.values()];
  }, [suggestionRows, customerItemsQuery.data?.items]);

  const amount = Number(transaction?.amount ?? 0);
  const alreadyAllocated = Number(transaction?.allocatedAmount ?? 0);
  const receivableLeft = Math.max(amount - alreadyAllocated, 0);
  const totalDraft = Object.values(draft).reduce((sum, value) => sum + Number(value || 0), 0);

  const columns: ColumnsType<any> = [
    {
      title: "Khách hàng / chứng từ",
      key: "document",
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <strong>{row.customer?.name}</strong>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {row.salesInvoice?.misaInvoiceNo || row.salesInvoice?.invoiceNoInternal || row.salesOrder?.orderNo || "Khoản phải thu"}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Hạn TT",
      dataIndex: "dueDate",
      width: 105,
      render: (value) => (value ? dayjs(value).format("DD/MM/YYYY") : "—"),
    },
    { title: "Còn nợ", dataIndex: "outstandingAmount", align: "right", width: 135, render: (value) => formatMoney(value) },
    {
      title: "Phân bổ",
      width: 155,
      render: (_, row) => (
        <InputNumber
          min={0}
          max={Math.min(Number(row.outstandingAmount), receivableLeft)}
          value={draft[row.openItemId] || undefined}
          onChange={(value) => setDraft((current) => ({ ...current, [row.openItemId]: Number(value || 0) }))}
          style={{ width: "100%" }}
          controls={false}
        />
      ),
    },
    {
      title: "Gợi ý",
      width: 78,
      align: "center",
      render: (_, row) => (row.score ? <Tag color={row.score >= 80 ? "green" : "blue"}>{row.score}%</Tag> : "—"),
    },
  ];

  return (
    <Drawer
      title="Đối soát tiền khách trả"
      width={980}
      open={Boolean(transaction)}
      onClose={onClose}
      extra={<Button onClick={onClose}>Đóng</Button>}
      footer={
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <Typography.Text type={totalDraft > receivableLeft ? "danger" : "secondary"}>
            Phân bổ: <strong>{formatMoney(totalDraft)}</strong> / còn dùng được {formatMoney(receivableLeft)}
          </Typography.Text>
          <Button
            type="primary"
            disabled={!transaction || totalDraft <= 0 || totalDraft > receivableLeft}
            loading={allocateMutation.isPending}
            onClick={async () => {
              if (!transaction) return;
              await allocateMutation.mutateAsync({
                bankTransactionId: transaction.id,
                allocations: Object.entries(draft)
                  .filter(([, value]) => Number(value) > 0)
                  .map(([openItemId, value]) => ({ openItemId, amount: Number(value) })),
              });
              onClose();
            }}
          >
            Xác nhận thu tiền
          </Button>
        </div>
      }
    >
      <Card size="small" style={{ marginBottom: 12, background: "#f6ffed" }}>
        <Space size={28} wrap>
          <div><Typography.Text type="secondary">Tiền về</Typography.Text><br /><strong>{formatMoney(amount)}</strong></div>
          <div><Typography.Text type="secondary">Ngày giao dịch</Typography.Text><br />{transaction?.txnDate ? dayjs(transaction.txnDate).format("DD/MM/YYYY HH:mm") : "—"}</div>
          <div><Typography.Text type="secondary">Người chuyển</Typography.Text><br />{transaction?.counterpartyName || "Chưa rõ"}</div>
          <div><Typography.Text type="secondary">Nội dung</Typography.Text><br />{transaction?.description || "—"}</div>
        </Space>
      </Card>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 10 }}>
        <Typography.Text strong>Khoản phải thu có thể phân bổ</Typography.Text>
        <PartySelect
          partyRole="CUSTOMER"
          allowClear
          value={customerPartyId}
          onChange={(value) => setCustomerPartyId(value || undefined)}
          placeholder="Chọn khách để tìm thủ công"
          style={{ width: 300 }}
        />
      </div>
      <Table
        size="small"
        rowKey="openItemId"
        loading={suggestionsQuery.isLoading || customerItemsQuery.isLoading}
        columns={columns}
        dataSource={candidateRows}
        pagination={{ pageSize: 8, showSizeChanger: false }}
        locale={{ emptyText: "Chưa có gợi ý. Chọn khách hàng để phân bổ thủ công." }}
        scroll={{ x: 760 }}
      />
    </Drawer>
  );
}

type QueueTab = "ready" | "review" | "other" | "internal" | "done";
type Choice = { customerPartyId: string; label: string };

const isPending = (row: BankTransactionItem) => !["ALLOCATED", "PARTIALLY_ALLOCATED", "IGNORED"].includes(row.reconciliationStatus || "PENDING");

/**
 * Hàng đợi tiền về: hệ thống nhận ra khách, kế toán chỉ xác nhận rồi ghi nhận hàng loạt.
 * Công nợ trừ theo lũy kế (FIFO, khoản đến hạn sớm nhất trước) nên không phải chọn đơn;
 * phân bổ theo từng khoản vẫn còn trong menu "⋯" cho trường hợp đặc biệt.
 */
export function SalesReceiptsPanel({ embedded = false }: { embedded?: boolean }) {
  const mobile = useIsMobile();
  const [mobilePage, setMobilePage] = useState(1);
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState("");
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<QueueTab>("ready");
  const [bankAccountId, setBankAccountId] = useState<string>();
  const [bankAccountSearch, setBankAccountSearch] = useState<string>();
  const [range, setRange] = useState<DateRange>(null);
  const [keyword, setKeyword] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [selected, setSelected] = useState<BankTransactionItem>();
  const [choices, setChoices] = useState<Record<string, Choice | null>>({});
  const [searchMode, setSearchMode] = useState<Record<string, boolean>>({});
  /* Dòng người dùng nói "không phải nội bộ": đưa về nhóm cần xác định khách. */
  const [notInternal, setNotInternal] = useState<Record<string, boolean>>({});
  /* Dòng người dùng nói "là tiền khách" dù có gợi ý NCC hoàn / giải ngân. */
  const [notOther, setNotOther] = useState<Record<string, boolean>>({});
  const [otherRow, setOtherRow] = useState<BankTransactionItem | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
  const [rememberAccount, setRememberAccount] = useState(true);
  const [bulkCustomerOpen, setBulkCustomerOpen] = useState(false);
  const [bulkCustomerId, setBulkCustomerId] = useState<string | null>(null);
  const [postFailures, setPostFailures] = useState<Array<{ bankTransactionId: string; message?: string }>>([]);
  const accountsQuery = useBankAccountsOptions();
  const postFifo = usePostBankReceiptsFifo();
  const reverseBankReceipt = useReverseBankReceipt();
  const restore = useRestoreBankTransaction();
  const [reversingRow, setReversingRow] = useState<BankTransactionItem | null>(null);
  const ignoreMany = useIgnoreBankTransactions();
  const txQuery = useIncomingBankTransactions({ direction: "IN", bankAccountId, bankAccountSearch, keyword: keyword || undefined, confirmed: "", ...rangeQuery(range) });
  const rows: BankTransactionItem[] = (txQuery.data as any)?.data ?? [];
  const pendingRows = useMemo(() => rows.filter(isPending), [rows]);
  const recognitionQuery = useRecognizeBankTransactions(pendingRows.map((row) => row.id));
  const recognitionById = useMemo(
    () => new Map((recognitionQuery.data ?? []).map((item) => [item.id, item] as const)),
    [recognitionQuery.data],
  );
  /* Tiền vào khác: gợi ý cho dòng chưa xử lý, nhãn khoản đã khớp cho dòng đã xử lý. */
  const otherQuery = useIncomingOther(rows.map((row) => row.id));
  const otherMatch = useIncomingOtherMatch();
  const otherUndo = useIncomingOtherUndo();
  const otherOf = (row: BankTransactionItem) => (notOther[row.id] ? undefined : otherQuery.data?.suggestions[row.id]?.[0]);
  const otherTargetOf = (key?: string) => otherQuery.data?.targets.find((target) => target.key === key);

  useEffect(() => {
    const transactionId = searchParams.get("transactionId");
    if (!transactionId || selected) return;
    const transaction = rows.find((row) => row.id === transactionId);
    if (transaction) setSelected(transaction);
  }, [rows, searchParams, selected]);

  const groupOf = (row: BankTransactionItem): QueueTab => {
    if (!isPending(row)) return "done";
    const recognition = recognitionById.get(row.id);
    if (!notInternal[row.id] && (recognition?.kind === "INTERNAL" || recognition?.kind === "BANK_FEE")) return "internal";
    // NCC hoàn / giải ngân chắc chắn đứng trước khách: NCC có thể đồng thời là khách, không được trừ nhầm công nợ.
    const other = otherOf(row);
    if (other?.confidence === "HIGH" && choices[row.id] === undefined) return "other";
    // Chỉ căn cứ chắc chắn mới vào "Sẵn sàng". Dòng kế toán vừa chọn khách vẫn ở yên nhóm cũ để
    // không biến mất khỏi màn đang xem; bấm ghi nhận ngay tại đó.
    if (recognition?.party && recognition.confidence === "HIGH" && recognition.kind === "CUSTOMER" && choices[row.id] !== null) return "ready";
    if (other && choices[row.id] === undefined) return "other";
    return "review";
  };
  const groups = useMemo(() => {
    const result: Record<QueueTab, BankTransactionItem[]> = { ready: [], review: [], other: [], internal: [], done: [] };
    for (const row of rows) result[groupOf(row)].push(row);
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, recognitionById, choices, notInternal, notOther, otherQuery.data]);
  const sum = (list: BankTransactionItem[]) => list.reduce((total, row) => total + Number(row.amount || 0), 0);

  /** Khách sẽ ghi nhận cho dòng này: người dùng chọn, không thì lấy khách hệ thống nhận ra. */
  const customerOf = (row: BankTransactionItem): Choice | null => {
    const choice = choices[row.id];
    if (choice !== undefined) return choice;
    const party = recognitionById.get(row.id)?.party;
    return party ? { customerPartyId: party.partyId, label: party.partyName } : null;
  };

  const visible = groups[tab];
  const selectable = tab === "ready" || tab === "review" || tab === "internal";
  const selectedRows = visible.filter((row) => selectedKeys.includes(row.id));
  const postable = selectedRows.filter((row) => customerOf(row));
  const visiblePostable = visible.filter((row) => customerOf(row));
  const queueLoading = txQuery.isFetching || recognitionQuery.isFetching || otherQuery.isFetching;
  const queueError = txQuery.isError || recognitionQuery.isError || otherQuery.isError;
  const busy = queueLoading || queueError || postFifo.isPending || ignoreMany.isPending;

  useEffect(() => {
    setSelectedKeys([]);
    setMobilePage(1);
  }, [bankAccountId, bankAccountSearch, keyword, range]);

  const switchTab = (next: QueueTab) => {
    setTab(next);
    setMobilePage(1);
    setSelectedKeys([]);
  };

  const postRows = async (list: BankTransactionItem[]) => {
    const items = [...list]
      .sort((a, b) => dayjs(a.txnDate).valueOf() - dayjs(b.txnDate).valueOf() || a.id.localeCompare(b.id))
      .map((row) => {
        const customer = customerOf(row);
        if (!customer) return null;
        const recognition = recognitionById.get(row.id);
        // Chỉ ghép khoản sale đã báo khi đúng khách hệ thống đã khớp khoản đó.
        const reported = recognition?.reportedReceipt && recognition.party?.partyId === customer.customerPartyId ? recognition.reportedReceipt.id : undefined;
        return {
          bankTransactionId: row.id,
          customerPartyId: customer.customerPartyId,
          customerReceiptId: reported,
          rememberAccount: rememberAccount && Boolean(row.counterpartyAcc || recognition?.payerAccount),
        };
      })
      .filter(Boolean) as Array<{ bankTransactionId: string; customerPartyId: string; customerReceiptId?: string; rememberAccount: boolean }>;
    if (!items.length) return;
    setPostFailures([]);
    const result = await postFifo.mutateAsync(items);
    setPostFailures(result.results.filter((item) => !item.ok));
    const posted = new Set(result.results.filter((item) => item.ok).map((item) => item.bankTransactionId));
    setSelectedKeys((keys) => keys.filter((key) => !posted.has(String(key))));
  };

  const confirmPost = (list: BankTransactionItem[]) => {
    if (busy) return;
    const withCustomer = list.filter((row) => customerOf(row));
    if (!withCustomer.length) return;
    Modal.confirm({
      title: `Ghi nhận ${withCustomer.length} giao dịch vào công nợ khách?`,
      content: (
        <div>
          Tổng <b>{formatMoney(sum(withCustomer))} đ</b>. Hệ thống trừ vào các khoản phải thu có hạn sớm nhất trước, ngày trừ nợ là ngày giao dịch trên
          sao kê.
          {withCustomer.length < list.length ? <div style={{ marginTop: 6 }}>{list.length - withCustomer.length} dòng chưa chọn khách sẽ được giữ lại.</div> : null}
        </div>
      ),
      okText: "Ghi nhận",
      cancelText: "Hủy",
      onOk: () => postRows(withCustomer),
    });
  };

  const markIgnored = (list: BankTransactionItem[], counterpartyType: "INTERNAL" | "OTHER", reason?: string) =>
    ignoreMany.mutateAsync({ ids: list.map((row) => row.id), counterpartyType, reason }).then(() => setSelectedKeys([]));

  const confirmInternal = (list: BankTransactionItem[]) => {
    const internal = list.filter((row) => recognitionById.get(row.id)?.kind !== "BANK_FEE");
    const fees = list.filter((row) => recognitionById.get(row.id)?.kind === "BANK_FEE");
    Modal.confirm({
      title: `Xác nhận ${list.length} giao dịch không phải tiền khách?`,
      content: "Các dòng này được đánh dấu chuyển nội bộ / phí ngân hàng và không tính vào công nợ.",
      okText: "Xác nhận",
      cancelText: "Hủy",
      onOk: async () => {
        if (internal.length) await markIgnored(internal, "INTERNAL", "Chuyển nội bộ giữa các tài khoản công ty");
        if (fees.length) await markIgnored(fees, "OTHER", "Phí / lãi ngân hàng");
      },
    });
  };

  const customerCell = (row: BankTransactionItem) => {
    const recognition = recognitionById.get(row.id);
    const customer = customerOf(row);
    const candidates = recognition?.candidates ?? [];
    const setChoice = (value: Choice | null) => setChoices((current) => ({ ...current, [row.id]: value }));
    if (candidates.length > 1 && !customer && !searchMode[row.id]) {
      return (
        <Select
          size="small"
          placeholder={`Chọn 1 trong ${candidates.length} khách gợi ý`}
          style={{ width: "100%" }}
          onChange={(value: string) => {
            if (value === "__search") return setSearchMode((current) => ({ ...current, [row.id]: true }));
            const hit = candidates.find((candidate) => candidate.partyId === value);
            if (hit) setChoice({ customerPartyId: hit.partyId, label: hit.partyName });
          }}
          options={[
            ...candidates.map((candidate) => ({ value: candidate.partyId, label: `${candidate.partyName} · ${candidate.reason}` })),
            { value: "__search", label: "Tìm khách khác…" },
          ]}
        />
      );
    }
    return (
      <PartySelect
        size="small"
        partyRole="CUSTOMER"
        allowClear
        placeholder="Chọn khách"
        value={customer?.customerPartyId ?? null}
        fallbackLabel={customer?.label ?? null}
        onChange={(value) => setChoice(value ? { customerPartyId: value, label: "" } : null)}
        style={{ width: "100%" }}
      />
    );
  };

  const rowMenu = (row: BankTransactionItem): MenuProps["items"] => [
    { key: "detail", label: "Phân bổ chi tiết theo khoản", onClick: () => setSelected(row) },
    { key: "other", label: "Tiền vào khác (NCC hoàn, giải ngân, thu khác)…", onClick: () => setOtherRow(row) },
    {
      key: "ignore",
      label: "Không phải tiền khách (bỏ qua)",
      danger: true,
      onClick: () =>
        Modal.confirm({
          title: "Bỏ qua giao dịch này?",
          content: "Giao dịch được giữ trên sao kê nhưng không tính vào công nợ khách.",
          okText: "Bỏ qua",
          okButtonProps: { danger: true },
          cancelText: "Hủy",
          onOk: () => markIgnored([row], "OTHER", "Không phải tiền khách trả"),
        }),
    },
  ];

  const baseColumns: ColumnsType<BankTransactionItem> = [
    {
      title: "Ngày / TK nhận",
      dataIndex: "txnDate",
      width: 130,
      render: (value, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-clip">{dayjs(value).format("DD/MM/YYYY HH:mm")}</span>
          <span className="data-grid-clip data-grid-sub">{row.bankAccount ? `${row.bankAccount.bankCode} · ${row.bankAccount.accountNo}` : "—"}</span>
        </div>
      ),
    },
    {
      title: "Người chuyển / nội dung",
      key: "content",
      render: (_, row) => {
        const recognition = recognitionById.get(row.id);
        const payer = row.counterpartyName || recognition?.payerName;
        const account = row.counterpartyAcc || recognition?.payerAccount;
        return (
          <Tooltip title={row.description} placement="topLeft">
            <div className="data-grid-stack">
              <span className="data-grid-clip data-grid-strong">
                {payer || "Chưa rõ người chuyển"}
                {account ? <span className="data-grid-sub-inline"> · {account}</span> : null}
              </span>
              <span className="data-grid-clip data-grid-sub">{row.description || "—"}</span>
            </div>
          </Tooltip>
        );
      },
    },
    {
      title: "Tiền về",
      dataIndex: "amount",
      align: "right",
      width: 135,
      render: (value) => <span className="data-grid-num data-grid-strong banking-amount-in">+{formatMoney(value)}</span>,
    },
  ];

  const queueColumns: ColumnsType<BankTransactionItem> = [
    ...baseColumns,
    {
      title: "Khách",
      key: "customer",
      width: 270,
      render: (_, row) => customerCell(row),
    },
    {
      title: "Căn cứ",
      key: "reason",
      width: 210,
      render: (_, row) => {
        const recognition = recognitionById.get(row.id);
        if (choices[row.id]) return <span className="data-grid-sub">Kế toán chọn</span>;
        return <RecognitionTag recognition={recognition} />;
      },
    },
    {
      title: "",
      key: "action",
      width: 118,
      fixed: "right",
      align: "right",
      render: (_, row) => (
        <Space size={2}>
          <Button size="small" type="primary" disabled={busy || !customerOf(row)} loading={postFifo.isPending} onClick={() => confirmPost([row])}>
            Ghi nhận
          </Button>
          <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items: rowMenu(row) }}>
            <Button size="small" type="text" icon={<MoreOutlined />} aria-label="Thêm thao tác" />
          </Dropdown>
        </Space>
      ),
    },
  ];

  const quickMatch = (row: BankTransactionItem) => {
    const target = otherTargetOf(otherOf(row)?.key);
    if (target) otherMatch.mutate({ target, transactionId: row.id });
  };
  const otherColumns: ColumnsType<BankTransactionItem> = [
    ...baseColumns,
    {
      title: "Khoản khớp",
      key: "target",
      width: 330,
      render: (_, row) => {
        const suggestion = otherOf(row);
        const target = otherTargetOf(suggestion?.key);
        if (!suggestion || !target) return <span className="data-grid-sub">Không có gợi ý</span>;
        const diff = Number(row.amount) - target.amount;
        return (
          <div className="data-grid-stack">
            <span className="data-grid-clip data-grid-strong">{target.label}</span>
            <span className="data-grid-clip data-grid-sub">
              <span className={`bank-flag${suggestion.confidence === "HIGH" ? "" : " is-danger"}`}>{suggestion.confidence === "HIGH" ? "Chắc chắn" : "Cần xem"}</span>{" "}
              {suggestion.reason}
              {Math.abs(diff) >= 1 ? ` · lệch ${formatMoney(Math.abs(diff))}` : ""}
            </span>
          </div>
        );
      },
    },
    {
      title: "",
      key: "action",
      width: 118,
      fixed: "right",
      align: "right",
      render: (_, row) => (
        <Space size={2}>
          <Button size="small" type="primary" disabled={!otherOf(row)} loading={otherMatch.isPending} onClick={() => quickMatch(row)}>
            Khớp
          </Button>
          <Dropdown
            trigger={["click"]}
            placement="bottomRight"
            menu={{
              items: [
                { key: "pick", label: "Chọn khoản khác / thu khác…", onClick: () => setOtherRow(row) },
                { key: "customer", label: "Là tiền khách trả", onClick: () => setNotOther((current) => ({ ...current, [row.id]: true })) },
              ],
            }}
          >
            <Button size="small" type="text" icon={<MoreOutlined />} aria-label="Thêm thao tác" />
          </Dropdown>
        </Space>
      ),
    },
  ];

  const internalColumns: ColumnsType<BankTransactionItem> = [
    ...baseColumns,
    { title: "Nhận diện", key: "recognition", width: 280, render: (_, row) => <RecognitionTag recognition={recognitionById.get(row.id)} /> },
    {
      title: "",
      key: "action",
      width: 150,
      align: "right",
      render: (_, row) => (
        <Button size="small" type="link" onClick={() => setNotInternal((current) => ({ ...current, [row.id]: true }))}>
          Là tiền khách trả
        </Button>
      ),
    },
  ];

  const doneAction = (row: BankTransactionItem) => {
    const link = otherQuery.data?.links[row.id];
    if (otherQuery.isPending || otherQuery.isError) return <Button size="small" disabled>Đang xác định khoản khớp</Button>;
    if (link) return <Button size="small" danger disabled={otherQuery.isFetching} loading={otherUndo.isPending} onClick={() => Modal.confirm({
      title: "Gỡ khớp khoản tiền vào này?",
      content: <div><p>{link.label} sẽ trở lại chờ tiền về. Dòng sao kê quay lại hàng đợi để chọn khoản đúng.</p><p>Chỉ gỡ liên kết trong hệ thống; không xóa sao kê và không chuyển tiền tại ngân hàng.</p></div>,
      okText: "Gỡ khớp", okButtonProps: { danger: true, size: "small" }, cancelButtonProps: { size: "small" }, cancelText: "Hủy",
      onOk: () => otherUndo.mutateAsync(link),
    })}>Gỡ khớp</Button>;
    if (row.reconciliationStatus === "IGNORED") return <Button size="small" loading={restore.isPending} onClick={() => restore.mutate(row.id)}>Khôi phục</Button>;
    return <Button size="small" danger disabled={otherQuery.isFetching} onClick={() => setReversingRow(row)}>Đảo ghi nhận</Button>;
  };

  const doneColumns: ColumnsType<BankTransactionItem> = [
    ...baseColumns,
    { title: "Đã trừ nợ", dataIndex: "allocatedAmount", align: "right", width: 130, render: (value) => <span className="data-grid-num">{formatMoney(value || 0)}</span> },
    {
      title: "Trạng thái",
      key: "status",
      width: 170,
      render: (_, row: any) => {
        const item = receiptStatusLabel[row.reconciliationStatus || "PENDING"] || receiptStatusLabel.PENDING;
        return (
          <div className="data-grid-stack">
            <span>
              <Tag color={item.color} style={{ margin: 0 }}>{item.label}</Tag>
            </span>
            <span className="data-grid-clip data-grid-sub">
              {otherQuery.data?.links[row.id]?.label ?? (row.reconciliationStatus === "PARTIALLY_ALLOCATED" ? `Khách trả thừa ${formatMoney(row.remainingAmount)}` : row.ignoredReason || "")}
            </span>
          </div>
        );
      },
    },
    {
      /* Làm lại được: dòng đã ghi nhận thì đảo, dòng bỏ qua nhầm thì khôi phục về hàng đợi. */
      title: "",
      key: "action",
      width: 120,
      align: "right",
      render: (_, row) => doneAction(row),
    },
  ];

  const columns = tab === "internal" ? internalColumns : tab === "done" ? doneColumns : tab === "other" ? otherColumns : queueColumns;
  const undeclared = [...new Set(groups.internal.map((row) => recognitionById.get(row.id)?.undeclaredCompanyAccount).filter(Boolean))];

  const clearAccountFilter = () => { setBankAccountId(undefined); setBankAccountSearch(undefined); };
  const accountFilterTag = bankAccountSearch
    ? { key: "accountSearch", label: `TK nhận: ${bankAccountSearch}`, onClear: clearAccountFilter }
    : bankAccountId ? { key: "account", label: `TK nhận: ${(accountsQuery.data || []).find((item: any) => item.id === bankAccountId)?.accountNo ?? bankAccountId}`, onClear: clearAccountFilter } : null;
  const accountFilter = (close: () => void) => <div style={{ display: "grid", gap: 8 }}>
    <Select size="small" allowClear showSearch optionFilterProp="label" aria-label="Chọn một tài khoản nhận"
      placeholder="Chọn một tài khoản nhận" value={bankAccountId} style={{ width: "100%" }}
      onChange={(value) => { setBankAccountId(value); setBankAccountSearch(undefined); close(); }}
      options={(accountsQuery.data || []).map((item: any) => ({ value: item.id, label: `${item.bankCode} · ${item.accountNo}` }))} />
    <Typography.Text strong>Hoặc tìm nhiều tài khoản nhận</Typography.Text>
    <TextColumnFilter value={bankAccountSearch} label="5010561429, 22343555"
      onApply={(value) => { setBankAccountSearch(value); setBankAccountId(undefined); }} close={close} />
    <Typography.Text type="secondary" style={{ fontSize: 12, overflowWrap: "anywhere" }}>
      Dấu phẩy hoặc OR: lấy một trong các tài khoản. Ví dụ: 5010561429, 22343555.
      <br />AND: phải khớp cả hai từ. Ví dụ: BIDV AND 501.
      <br />Tìm theo số tài khoản, mã/tên ngân hàng và tên tài khoản. Khi dùng chung, AND được xét trước OR.
    </Typography.Text>
  </div>;

  return (
    <div className="page-shell" style={{ padding: embedded ? 0 : 16 }}>
      {/* Nhúng trong Đối soát sao kê của ngân hàng: màn cha đã có tiêu đề và nút import. */}
      {!embedded && <PageHeader
        title="Thu tiền & đối soát"
        subtitle="Hệ thống nhận ra khách từ sao kê; kế toán xác nhận rồi ghi nhận — công nợ trừ theo lũy kế, khoản đến hạn sớm nhất trước."
        actions={!mobile ?
          <>
            <Button size="small" icon={<PlusOutlined />} onClick={() => setManualOpen(true)}>Ghi nhận thủ công</Button>
            <Button size="small" type="primary" icon={<DownloadOutlined />} onClick={() => setImportOpen(true)}>Import sao kê</Button>
          </> : undefined
        }
      />}
      {/* Cùng khung Đối soát sao kê tiền ra: thanh lọc chung ở trên, nhóm việc là tab có số đếm ở dưới. */}
      {!mobile ? (
        <>
        <BankFilterBar
          keyword={keyword}
          onKeyword={setKeyword}
          accounts={(accountsQuery.data ?? []) as any[]}
          bankAccountId={bankAccountId}
          onBankAccount={(value) => { setBankAccountId(value); setBankAccountSearch(undefined); }}
          range={range}
          onRange={setRange}
          status={recognitionQuery.isFetching ? <span className="bank-note">Đang nhận diện…</span> : null}
          loading={txQuery.isFetching}
          onRefresh={() => { txQuery.refetch(); recognitionQuery.refetch(); otherQuery.refetch(); }}
        />
        <div className="bank-tabs">
          <Tabs
            activeKey={tab}
            onChange={(key) => switchTab(key as QueueTab)}
            items={([
              ["ready", "Sẵn sàng", groups.ready.length, false],
              ["review", "Cần xác định khách", groups.review.length, true],
              ["other", "Tiền vào khác", groups.other.length, true],
              ["internal", "Nội bộ / phí", groups.internal.length, false],
              ["done", "Đã xử lý", groups.done.length, false],
            ] as [QueueTab, string, number, boolean][]).map(([key, label, count, attention]) => {
              const text = `${label}${count ? ` (${count})` : ""}`;
              return { key, label: attention && count ? <span className="bank-tab-attention">{text}</span> : text };
            })}
          />
        </div>
        </>
      ) : (
        <Select size="small" style={{ width: "100%" }} value={tab} onChange={(key) => switchTab(key)} options={[
          { value: "ready", label: `Sẵn sàng ghi nhận (${groups.ready.length})` },
          { value: "review", label: `Cần xác định khách (${groups.review.length})` },
          { value: "other", label: `Tiền vào khác (${groups.other.length})` },
          { value: "internal", label: `Nội bộ / phí NH (${groups.internal.length})` },
          { value: "done", label: `Đã xử lý (${groups.done.length})` },
        ]} />
      )}
      {mobile && <MobileActiveFilters items={[
        keyword ? { key: "keyword", label: `Tìm: ${keyword}`, onClear: () => { setKeyword(""); setSearchDraft(""); setMobilePage(1); } } : null,
        accountFilterTag,
      ]} />}
      {queueError && <Alert type="error" showIcon message="Chưa tải đủ giao dịch hoặc căn cứ nhận diện. Tải lại trước khi xử lý hàng loạt." description={txQuery.isError ? extractApiError(txQuery.error).message : undefined} />}
      {postFifo.isPending && <Alert type="info" showIcon message={`Đang ghi nhận ${postFifo.progress.completed}/${postFifo.progress.total} giao dịch…`} />}
      {postFailures.length > 0 && <Alert type="warning" showIcon closable onClose={() => setPostFailures([])}
        message={`${postFailures.length} giao dịch cần kiểm tra lại`}
        description={<>{postFailures.slice(0, 5).map((item) => {
          const row = rows.find((row) => row.id === item.bankTransactionId);
          return <div key={item.bankTransactionId}>{row ? `${dayjs(row.txnDate).format("DD/MM HH:mm")} · ${formatMoney(row.amount)} đ` : item.bankTransactionId}: {item.message}</div>;
        })}{postFailures.length > 5 && <div>Còn {postFailures.length - 5} dòng khác. Các dòng chưa ghi nhận được giữ lại để kiểm tra.</div>}</>} />}
      {tab === "done" && <details className="bank-note" style={{ marginBottom: 4 }}>
        <summary style={{ cursor: "pointer", width: "fit-content" }}>Gỡ khớp / Đảo ghi nhận</summary>
        <div style={{ marginTop: 4, maxWidth: 560 }}>
          Gỡ khớp: chọn lại khoản tiền vào khác. Đảo ghi nhận: hoàn lại công nợ khách đã trừ.
          <br />Cả hai chỉ điều chỉnh ghi nhận trong hệ thống, giữ lịch sử và dòng sao kê; không chuyển tiền tại ngân hàng.
        </div>
      </details>}
      {selectable && visible.length > 0 && <div className="banking-bulkbar">
        <Checkbox disabled={busy} checked={selectedRows.length === visible.length} indeterminate={selectedRows.length > 0 && selectedRows.length < visible.length}
          onChange={(event) => setSelectedKeys(event.target.checked ? visible.map((row) => row.id) : [])}>
          Chọn toàn bộ {visible.length} giao dịch trong nhóm (mọi trang)
        </Checkbox>
        {selectedRows.length === 0 && (tab === "ready" || tab === "review") && visiblePostable.length > 0 && <Button size="small" type="primary" disabled={busy} onClick={() => confirmPost(visiblePostable)}>Ghi nhận các dòng đã rõ khách ({visiblePostable.length})</Button>}
      </div>}

      {tab === "internal" && undeclared.length ? (
        <div className="bank-note">
          <span className="bank-flag">Chưa khai báo</span> Tài khoản {undeclared.join(", ")} có vẻ của công ty — khai ở <Link to="/bank-accounts">Tài khoản công ty</Link> để nhận ra chuyển nội bộ.
        </div>
      ) : null}

      {selectedRows.length ? (
        <div className="banking-bulkbar">
          <span className="banking-bulkbar-count">
            Đã chọn {selectedRows.length} giao dịch · {formatMoney(sum(selectedRows))} đ
          </span>
          {tab === "internal" ? (
            <Button size="small" type="primary" disabled={busy} loading={ignoreMany.isPending} onClick={() => confirmInternal(selectedRows)}>
              Xác nhận không phải tiền khách
            </Button>
          ) : (
            <>
              <Button size="small" disabled={busy} onClick={() => { setBulkCustomerId(null); setBulkCustomerOpen(true); }}>Chọn khách cho {selectedRows.length} dòng</Button>
              <Checkbox disabled={busy} checked={rememberAccount} onChange={(event) => setRememberAccount(event.target.checked)}>
                Ghi nhớ STK người chuyển cho khách
              </Checkbox>
              <Button size="small" type="primary" disabled={busy || !postable.length} loading={postFifo.isPending} onClick={() => confirmPost(selectedRows)}>
                Ghi nhận vào công nợ ({postable.length})
              </Button>
            </>
          )}
          <Button size="small" type="text" disabled={postFifo.isPending} onClick={() => setSelectedKeys([])}>Bỏ chọn</Button>
        </div>
      ) : tab === "other" && groups.other.some((row) => otherOf(row)?.confidence === "HIGH") ? (
        <div className="banking-bulkbar">
          <span className="banking-bulkbar-count">
            {groups.other.filter((row) => otherOf(row)?.confidence === "HIGH").length} giao dịch khớp chắc chắn với khoản NCC hoàn / giải ngân
          </span>
          <Button
            size="small"
            type="primary"
            loading={otherMatch.isPending}
            onClick={async () => {
              for (const row of groups.other.filter((item) => otherOf(item)?.confidence === "HIGH")) {
                const target = otherTargetOf(otherOf(row)?.key);
                if (target) await otherMatch.mutateAsync({ target, transactionId: row.id }).catch(() => undefined);
              }
            }}
          >
            Khớp tất cả chắc chắn
          </Button>
        </div>
      ) : null}

      {mobile ? <>
        {txQuery.data && (visible.length ? <MobileList>{visible.slice((mobilePage - 1) * 30, mobilePage * 30).map((row) => <MobileListItem key={row.id}
          title={row.counterpartyName || row.description || "Chưa rõ người chuyển"}
          status={tab === "done" ? <Tag color={(receiptStatusLabel[row.reconciliationStatus || "PENDING"] || receiptStatusLabel.PENDING).color}>{(receiptStatusLabel[row.reconciliationStatus || "PENDING"] || receiptStatusLabel.PENDING).label}</Tag> : undefined}
          description={<><span>{dayjs(row.txnDate).format("DD/MM/YYYY HH:mm")} · {row.bankAccount ? `${row.bankAccount.bankCode} · ${row.bankAccount.accountNo}` : "—"}</span><span>{row.description || "—"}</span></>}
          moreLabel={`Thao tác giao dịch ${row.id}`} detailsTitle="Giao dịch" details={<Space direction="vertical" style={{ width: "100%" }}>
            {selectable && <Checkbox disabled={busy} checked={selectedKeys.includes(row.id)} onChange={(event) => setSelectedKeys((keys) => event.target.checked ? [...keys, row.id] : keys.filter((key) => key !== row.id))}>Chọn để xử lý hàng loạt</Checkbox>}
            {(tab === "ready" || tab === "review") && <>{customerCell(row)}<RecognitionTag recognition={recognitionById.get(row.id)} /><Button size="small" type="primary" disabled={busy || !customerOf(row)} loading={postFifo.isPending} onClick={() => confirmPost([row])}>Ghi nhận</Button><Dropdown trigger={["click"]} menu={{ items: rowMenu(row) }}><Button size="small">Thao tác khác</Button></Dropdown></>}
            {tab === "other" && <><span>{otherTargetOf(otherOf(row)?.key)?.label ?? "Không có gợi ý"}</span><Button size="small" type="primary" disabled={!otherOf(row)} loading={otherMatch.isPending} onClick={() => quickMatch(row)}>Khớp</Button><Button size="small" onClick={() => setOtherRow(row)}>Chọn khoản khác / thu khác</Button></>}
            {tab === "internal" && <><RecognitionTag recognition={recognitionById.get(row.id)} /><Button size="small" onClick={() => setNotInternal((current) => ({ ...current, [row.id]: true }))}>Là tiền khách trả</Button></>}
            {tab === "done" && doneAction(row)}
          </Space>}><MobileListValues items={[{ label: "Tiền về", value: `+${formatMoney(row.amount)} đ` }, { label: "Đã phân bổ", value: `${formatMoney(row.allocatedAmount || 0)} đ` }]} /></MobileListItem>)}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có giao dịch trong nhóm này" />)}
        <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool} tools={[
          { key: "search", label: "Mở tìm kiếm", icon: <SearchOutlined />, active: Boolean(keyword), content: <Input.Search size="small" aria-label="Tìm giao dịch thu" allowClear value={searchDraft} onChange={(event) => { setSearchDraft(event.target.value); if (!event.target.value) { setKeyword(""); setMobilePage(1); } }} onSearch={(value) => { setKeyword(value.trim()); setMobilePage(1); setActiveTool(null); }} /> },
          { key: "filter", label: "Lọc tài khoản", icon: <FilterOutlined />, active: Boolean(bankAccountId || bankAccountSearch), content: accountFilter(() => setActiveTool(null)) },
        ]} actions={<><Button size="small" type="text" aria-label="Tải lại" icon={<SyncOutlined />} onClick={() => { txQuery.refetch(); recognitionQuery.refetch(); }} /><Button size="small" type="text" aria-label="Ghi nhận thủ công" icon={<PlusOutlined />} onClick={() => setManualOpen(true)} /><Button size="small" type="text" aria-label="Import sao kê" icon={<DownloadOutlined />} onClick={() => setImportOpen(true)} /></>}
          summary={queueLoading ? "Đang tải…" : queueError ? "Chưa tải được" : `${keyword || accountFilterTag ? "Kết quả" : "Toàn bộ"} trong nhóm: ${visible.length} giao dịch`}
          pagination={visible.length > 30 ? <Pagination size="small" simple current={mobilePage} pageSize={30} total={visible.length} onChange={setMobilePage} /> : null} />
      </> : <CommonTable<BankTransactionItem>
        tableKey={`banking-receipts:${tab}`}
        className="data-grid"
        rowKey="id"
        size="small"
        loading={txQuery.isLoading || (recognitionQuery.isLoading && pendingRows.length > 0)}
        columns={columns}
        columnTools={{ txnDate: { label: "Tìm TK nhận (AND / OR)", active: Boolean(bankAccountId || bankAccountSearch), render: accountFilter } }}
        toolbar={accountFilterTag ? <FilterTags items={[accountFilterTag]} /> : undefined}
        dataSource={visible}
        rowSelection={selectable ? { selectedRowKeys: selectedKeys, onChange: setSelectedKeys, preserveSelectedRowKeys: true, getCheckboxProps: () => ({ disabled: busy }) } : undefined}
        pagination={{ pageSize: 30, showSizeChanger: false, hideOnSinglePage: true, showTotal: (count) => `${count} giao dịch` }}
        scroll={{ x: 1000 }}
        locale={{
          emptyText:
            tab === "ready"
              ? "Không có giao dịch đã rõ khách chờ ghi nhận"
              : tab === "review"
                ? "Không còn giao dịch cần xác định khách"
                : tab === "other"
                  ? "Không có khoản NCC hoàn / giải ngân chờ khớp"
                : tab === "internal"
                  ? "Không có chuyển nội bộ / phí chờ xác nhận"
                  : "Chưa có giao dịch đã xử lý",
        }}
      />}
      <Modal className="banking-modal" title={`Chọn khách cho ${selectedRows.length} giao dịch`} open={bulkCustomerOpen}
        okText="Áp dụng khách cho các dòng đã chọn" cancelText="Hủy" okButtonProps={{ disabled: !bulkCustomerId || busy || !selectedRows.length, size: "small" }} cancelButtonProps={{ size: "small" }}
        onCancel={() => setBulkCustomerOpen(false)} onOk={() => {
          if (!bulkCustomerId || busy) return;
          setChoices((current) => ({ ...current, ...Object.fromEntries(selectedRows.map((row) => [row.id, { customerPartyId: bulkCustomerId, label: "" }])) }));
          setBulkCustomerOpen(false);
        }}>
        <p>Chỉ chọn chung khi tất cả các dòng đã tích đều là tiền của cùng một khách. Khách đã chọn trên các dòng này sẽ được thay thế.</p>
        <PartySelect size="small" partyRole="CUSTOMER" aria-label="Khách cho các giao dịch đã chọn" placeholder="Chọn khách chung" value={bulkCustomerId} onChange={setBulkCustomerId} style={{ width: "100%" }} />
        <p className="banking-hint">Áp dụng chỉ điền khách. Kiểm tra lại danh sách rồi bấm “Ghi nhận vào công nợ” để xác nhận cả nhóm một lần.</p>
      </Modal>
      <IncomingOtherModal transaction={otherRow} data={otherQuery.data} onClose={() => setOtherRow(null)} />
      <ImportStatementModal open={importOpen} onCancel={() => setImportOpen(false)} onSuccess={() => txQuery.refetch()} />
      <ManualBankTransactionModal open={manualOpen} defaultDirection="IN" onCancel={() => setManualOpen(false)} onSuccess={() => txQuery.refetch()} />
      <ReverseReceiptModal
        open={Boolean(reversingRow)}
        summary={
          reversingRow
            ? `+${formatMoney(reversingRow.amount)} đ · ${dayjs(reversingRow.txnDate).format("DD/MM/YYYY")} · ${reversingRow.counterpartyName || reversingRow.description}`
            : undefined
        }
        warning={reversingRow ? `Sẽ hoàn lại ${formatMoney(reversingRow.allocatedAmount || 0)} đ công nợ đã trừ từ giao dịch này. Ví dụ: đã trừ nợ 100 triệu thì công nợ tăng lại 100 triệu, sau đó có thể chọn đúng khách để ghi nhận lại.` : undefined}
        loading={reverseBankReceipt.isPending}
        onCancel={() => setReversingRow(null)}
        onConfirm={(payload) =>
          reversingRow &&
          reverseBankReceipt.mutate({ bankTransactionId: reversingRow.id, ...payload }, { onSuccess: () => setReversingRow(null) })
        }
      />
      <ReceiptDrawer transaction={selected} onClose={() => {
        setSelected(undefined);
        if (searchParams.has("transactionId")) {
          const next = new URLSearchParams(searchParams);
          next.delete("transactionId");
          setSearchParams(next, { replace: true });
        }
        txQuery.refetch();
      }} />
    </div>
  );
}

export default function SalesReceiptsPage() {
  return <SalesReceiptsPanel />;
}
