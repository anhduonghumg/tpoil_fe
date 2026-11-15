import { useMemo, useState, type ReactNode } from "react";
import { Alert, Button, DatePicker, Drawer, Empty, Select, Table, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { DownloadOutlined, FilterOutlined } from "@ant-design/icons";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { FilterTags, RefreshButton } from "../../../shared/ui/TableFilter";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import dayjs from "dayjs";
import type { Dayjs } from "dayjs";
import { Link } from "react-router-dom";
import { useCashLedger, useCashPosition } from "../hooks";
import type { CashAccountRow, CashLedger } from "../types";
import "../../../shared/ui/data-grid.css";
import "../../../shared/ui/table-filter.css";
import { RECONCILIATION_STATUS, dateText, downloadCsv, formatMoney, statusTag } from "../lib/format";
import "../banking.css";

const { RangePicker } = DatePicker;

/* Sao kê cũ hơn ngần này ngày thì số dư không còn đáng tin: có thể đã có giao dịch chưa nhập. */
const STALE_AFTER_DAYS = 3;
const UPCOMING_OPTIONS = [7, 14, 30].map((value) => ({ value, label: `Sắp chi ${value} ngày tới` }));

const signed = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${formatMoney(Math.abs(value))}`;
const changeClass = (value: number) => (value > 0 ? "cash-up" : value < 0 ? "cash-down" : undefined);
const num = (value: number, negativeRed = true) => (
  <span className="data-grid-num" style={negativeRed && value < 0 ? { color: "#c0392b" } : undefined}>{formatMoney(value)}</span>
);

function staleness(lastTransactionDate: string | null, asOf: string) {
  if (!lastTransactionDate) return { text: "Chưa có sao kê", stale: true };
  const days = dayjs(asOf).diff(dayjs(lastTransactionDate), "day");
  return { text: `Sao kê đến ${dateText(lastTransactionDate)}`, stale: days > STALE_AFTER_DAYS };
}

/** renderTabs: trang vẽ dải tab, bộ lọc của bảng nằm bên phải dải tab (giống các màn bán hàng). */
export function BankCashPositionPanel({ renderTabs }: { renderTabs?: (extra: ReactNode) => ReactNode }) {
  const mobile = useIsMobile();
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs().startOf("month"), dayjs().endOf("day")]);
  const [upcomingDays, setUpcomingDays] = useState(7);
  const [bankFilter, setBankFilter] = useState<string>();
  const [ledgerAccount, setLedgerAccount] = useState<CashAccountRow | null>(null);
  const period = { fromDate: range[0].format("YYYY-MM-DD"), toDate: range[1].format("YYYY-MM-DD") };
  const query = useCashPosition({ ...period, upcomingDays });
  const data = query.data;

  const accounts = useMemo(
    () => (data?.accounts ?? []).filter((row) => !bankFilter || row.bankCode === bankFilter),
    [data?.accounts, bankFilter],
  );
  const total = (pick: (row: CashAccountRow) => number) => accounts.reduce((sum, row) => sum + pick(row), 0);
  const shortAccounts = (data?.accounts ?? []).filter((row) => row.projected < 0);
  const bankOptions = (data?.banks ?? []).map((bank) => ({ value: bank.bankCode, label: bank.bankName && bank.bankName !== bank.bankCode ? `${bank.bankCode} · ${bank.bankName}` : bank.bankCode }));

  const exportCsv = () => {
    if (!data) return;
    downloadCsv(`tien-tai-ngan-hang-${data.asOf.replaceAll("-", "")}.csv`, [
      ["Ngân hàng", "Số tài khoản", "Tên tài khoản", "Đầu kỳ", "Tiền vào", "Tiền ra", "Hiện có", `Sắp chi ${data.upcomingDays} ngày`, "Giải ngân sắp tới", "Còn lại dự kiến", "Sao kê đến", "Chưa đối soát"],
      ...data.accounts.map((row) => [
        row.bankCode, row.accountNo, row.accountName ?? "", row.periodOpening, row.periodIncoming, row.periodOutgoing, row.current,
        row.upcomingTransfer, row.upcomingDisbursement, row.projected, row.lastTransactionDate ?? "", row.pendingReconciliation,
      ]),
    ]);
  };

  const columns: ColumnsType<CashAccountRow> = [
    {
      title: "Tài khoản", key: "account", width: 215,
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-clip data-grid-strong">{row.bankCode} · {row.accountNo}</span>
          <span className="data-grid-clip data-grid-sub">
            {row.hasOpening ? row.accountName || "—" : <span style={{ color: "#b7791f" }}>Chưa nhập số dư đầu kỳ</span>}
          </span>
        </div>
      ),
    },
    { title: "Đầu kỳ", dataIndex: "periodOpening", width: 125, align: "right", render: (value) => num(value) },
    { title: "Tiền vào", dataIndex: "periodIncoming", width: 125, align: "right", render: (value) => num(value, false) },
    { title: "Tiền ra", dataIndex: "periodOutgoing", width: 125, align: "right", render: (value) => num(value, false) },
    {
      title: "Hiện có", dataIndex: "current", width: 135, align: "right",
      render: (value) => <b>{num(value)}</b>,
    },
    {
      /* Chỉ tính các đợt chuyển khoản của kế hoạch đã duyệt. Đợt giải ngân có tiền vay bù vào nên
         hiện riêng ở dòng phụ, không trừ vào tiền sẵn có. */
      title: `Sắp chi ${data?.upcomingDays ?? upcomingDays} ngày`, key: "upcoming", width: 135, align: "right",
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-num">{row.upcomingTransfer ? formatMoney(row.upcomingTransfer) : "—"}</span>
          {row.upcomingDisbursement ? <span className="data-grid-sub">Giải ngân {formatMoney(row.upcomingDisbursement)}</span> : null}
          {row.upcomingOverdueCount ? <span className="data-grid-sub" style={{ color: "#c0392b" }}>{row.upcomingOverdueCount} đợt quá hạn</span> : null}
        </div>
      ),
    },
    {
      title: "Còn lại dự kiến", dataIndex: "projected", width: 135, align: "right",
      render: (value: number) => (value < 0 ? <Tooltip title="Tiền hiện có không đủ cho các đợt sắp chi"><b>{num(value)}</b></Tooltip> : num(value)),
    },
    {
      title: "Sao kê", key: "statement", width: 140,
      render: (_, row) => {
        const state = staleness(row.lastTransactionDate, data?.asOf ?? dayjs().format("YYYY-MM-DD"));
        return (
          <div className="data-grid-stack">
            <span className="data-grid-clip" style={state.stale ? { color: "#b7791f" } : undefined}>{state.text.replace("Sao kê đến ", "Đến ")}</span>
            {row.pendingReconciliation ? <span className="data-grid-sub">{row.pendingReconciliation} dòng chưa đối soát</span> : null}
          </div>
        );
      },
    },
  ];

  const toolbar = mobile ? null : (
    <div className="bank-tabs-extra">
      <RangePicker
        size="small"
        allowClear={false}
        format="DD/MM/YYYY"
        style={{ width: 220 }}
        value={range}
        onChange={(value) => value?.[0] && value?.[1] && setRange([value[0], value[1]])}
        presets={[
          { label: "Hôm nay", value: [dayjs().startOf("day"), dayjs().endOf("day")] },
          { label: "Tháng này", value: [dayjs().startOf("month"), dayjs().endOf("day")] },
          { label: "Tháng trước", value: [dayjs().subtract(1, "month").startOf("month"), dayjs().subtract(1, "month").endOf("month")] },
          { label: "Năm nay", value: [dayjs().startOf("year"), dayjs().endOf("day")] },
        ]}
      />
      <Select size="small" value={upcomingDays} onChange={setUpcomingDays} options={UPCOMING_OPTIONS} style={{ width: 160 }} />
      <Button size="small" icon={<DownloadOutlined />} onClick={exportCsv} disabled={!data?.accounts.length}>Excel</Button>
      <RefreshButton loading={query.isFetching} onClick={() => query.refetch()} />
    </div>
  );

  const columnTools = {
    account: {
      label: "Lọc ngân hàng",
      active: Boolean(bankFilter),
      render: (close: () => void) => (
        <Select size="small" style={{ width: 180 }} allowClear placeholder="Mọi ngân hàng" value={bankFilter} options={bankOptions} onChange={(value) => { setBankFilter(value); close(); }} />
      ),
    },
  };

  /* Số quan trọng nhất của màn: tổng tiền hiện có, kèm từng ngân hàng (bấm để lọc bảng). Một dải mảnh, không thẻ to. */
  const totalStrip = data ? (
    <div className="cash-total">
      <div className="cash-total-main">
        <span className="cash-total-label">Tiền hiện có tại ngân hàng · đến {dateText(data.asOf)}</span>
        <span className={`cash-total-value${data.totals.current < 0 ? " cash-down" : ""}`}>{formatMoney(data.totals.current)}<small>đ</small></span>
      </div>
      {data.banks.length > 1 || bankFilter ? (
        <div className="cash-total-banks">
          {data.banks.map((bank) => (
            <button
              key={bank.bankCode}
              type="button"
              className={`cash-total-bank${bankFilter === bank.bankCode ? " is-active" : ""}`}
              title={bankFilter === bank.bankCode ? "Bấm để xem tất cả ngân hàng" : `Chỉ xem tài khoản ${bank.bankCode}`}
              onClick={() => setBankFilter(bankFilter === bank.bankCode ? undefined : bank.bankCode)}
            >
              <span className="cash-total-label">{bank.bankCode} · {bank.accountCount} TK</span>
              <span className={`cash-total-bank-value${bank.current < 0 ? " cash-down" : ""}`}>{formatMoney(bank.current)}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="cash-total-side">
        <span>Sắp chi {data.upcomingDays} ngày <b>{formatMoney(data.totals.upcomingTransfer)}</b></span>
        <span>Còn lại dự kiến <b className={data.totals.projected < 0 ? "cash-down" : undefined}>{formatMoney(data.totals.projected)}</b></span>
      </div>
    </div>
  ) : null;

  /* Chú thích và cảnh báo gom một dòng nhỏ dưới dải tổng. */
  const notes = data ? (
    <div className="cash-notes">
      <span>Hôm nay <b className={changeClass(data.totals.changeToday)}>{signed(data.totals.changeToday)}</b></span>
      <span>Từ đầu tháng <b className={changeClass(data.totals.changeThisMonth)}>{signed(data.totals.changeThisMonth)}</b></span>
      {shortAccounts.length ? (
        <span className="bank-flag is-danger">
          Thiếu tiền cho đợt sắp chi: {shortAccounts.map((row) => `${row.bankCode} ${row.accountNo} thiếu ${formatMoney(-row.projected)}`).join("; ")}
        </span>
      ) : null}
      {data.totals.missingOpeningCount ? (
        <span className="bank-flag">
          {data.totals.missingOpeningCount} TK chưa có số dư đầu kỳ, số hiện có chưa đúng · <Link to="/settings/opening-balances">Nhập số dư đầu kỳ</Link>
        </span>
      ) : null}
    </div>
  ) : null;

  return (
    <>
      {renderTabs ? renderTabs(toolbar) : null}
      {totalStrip}
      {notes}
      {!mobile && bankFilter ? <FilterTags items={[{ key: "bank", label: `Ngân hàng: ${bankFilter}`, onClear: () => setBankFilter(undefined) }]} /> : null}

      {query.isError && <Alert type="error" showIcon message="Không tải được số dư ngân hàng" />}
      {mobile ? <>
        <MobileActiveFilters items={[
          { key: "range", label: `Kỳ: ${range[0].format("DD/MM/YYYY")} – ${range[1].format("DD/MM/YYYY")}`, onClear: () => setRange([dayjs().startOf("month"), dayjs().endOf("day")]) },
          upcomingDays !== 7 ? { key: "days", label: `Sắp chi ${upcomingDays} ngày`, onClear: () => setUpcomingDays(7) } : null,
          bankFilter ? { key: "bank", label: `Ngân hàng: ${bankFilter}`, onClear: () => setBankFilter(undefined) } : null,
        ]} />
        {data ? accounts.length ? <MobileList>{accounts.map((row) => <MobileListItem key={row.bankAccountId}
          title={`${row.bankCode} · ${row.accountNo}`} description={<><span>{row.hasOpening ? row.accountName || "—" : "Chưa có số dư đầu kỳ"}</span><span>{staleness(row.lastTransactionDate, data.asOf).text}</span></>}
          moreLabel={`Sổ tài khoản ${row.accountNo}`} detailsTitle={row.accountNo} details={<Button size="small" onClick={() => setLedgerAccount(row)}>Xem sổ chi tiết</Button>}>
          <MobileListValues items={[{ label: "Hiện có", value: `${formatMoney(row.current)} đ` }, { label: "Còn lại dự kiến", value: `${formatMoney(row.projected)} đ` }, { label: "Tiền vào", value: `${formatMoney(row.periodIncoming)} đ` }, { label: "Tiền ra", value: `${formatMoney(row.periodOutgoing)} đ` }, { label: "Sắp chi", value: `${formatMoney(row.upcomingTransfer)} đ` }, { label: "Chưa đối soát", value: row.pendingReconciliation }]} />
        </MobileListItem>)}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có tài khoản ngân hàng nào đang dùng" /> : null}
        <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool} tools={[{ key: "filter", label: "Lọc báo cáo", icon: <FilterOutlined />, active: Boolean(bankFilter) || upcomingDays !== 7, content: <div>
          <RangePicker size="small" allowClear={false} format="DD/MM/YYYY" value={range} onChange={(value) => { if (value?.[0] && value?.[1]) setRange([value[0], value[1]]); }} />
          <Select size="small" aria-label="Số ngày sắp chi" value={upcomingDays} onChange={setUpcomingDays} options={UPCOMING_OPTIONS} style={{ width: "100%", marginTop: 8 }} />
          <Select size="small" aria-label="Ngân hàng" allowClear placeholder="Tất cả ngân hàng" value={bankFilter} onChange={setBankFilter} options={bankOptions} style={{ width: "100%", marginTop: 8 }} />
          <Button size="small" type="primary" onClick={() => setActiveTool(null)} style={{ marginTop: 8 }}>Đóng</Button>
        </div> }]}
          actions={<Button size="small" type="text" aria-label="Xuất Excel" icon={<DownloadOutlined />} onClick={exportCsv} disabled={!data?.accounts.length} />}
          summary={mobileListSummary(query, accounts.length, Boolean(bankFilter))} />
      </> : <CommonTable<CashAccountRow>
        tableKey="banking-cash-position"
        className="data-grid"
        size="small"
        rowKey="bankAccountId"
        loading={query.isLoading}
        dataSource={accounts}
        columns={columns}
        pagination={false}
        columnTools={columnTools}
        scroll={{ x: 1040 }}
        onRow={(row) => ({ onClick: () => setLedgerAccount(row), style: { cursor: "pointer" } })}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có tài khoản ngân hàng nào đang dùng" /> }}
        summary={() =>
          accounts.length ? (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0}><b>{bankFilter ? `Tổng ${bankFilter}` : "Tổng cộng"}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={1} align="right"><b>{num(total((row) => row.periodOpening))}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={2} align="right"><b>{num(total((row) => row.periodIncoming), false)}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={3} align="right"><b>{num(total((row) => row.periodOutgoing), false)}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={4} align="right"><b>{num(total((row) => row.current))}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={5} align="right"><b>{num(total((row) => row.upcomingTransfer), false)}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={6} align="right"><b>{num(total((row) => row.projected))}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={7} />
            </Table.Summary.Row>
          ) : null
        }
      />}

      <CashLedgerDrawer account={ledgerAccount} period={period} onClose={() => setLedgerAccount(null)} />
    </>
  );
}

/* Sổ chi tiết một tài khoản: số dư đầu kỳ xem, từng giao dịch và số dư sau giao dịch đó. */
function CashLedgerDrawer({ account, period, onClose }: { account: CashAccountRow | null; period: { fromDate: string; toDate: string }; onClose: () => void }) {
  const query = useCashLedger(account?.bankAccountId, period);
  const ledger = query.data;
  type Row = CashLedger["transactions"][number];
  const columns: ColumnsType<Row> = [
    { title: "Ngày", dataIndex: "txnDate", width: 130, render: (value) => dayjs(value).format("DD/MM/YYYY HH:mm") },
    {
      title: "Nội dung", dataIndex: "description",
      render: (value, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-clip">{value}</span>
          {row.counterpartyName ? <span className="data-grid-clip data-grid-sub">{row.counterpartyName}</span> : null}
        </div>
      ),
    },
    { title: "Tiền vào", key: "in", width: 150, align: "right", render: (_, row) => (row.direction === "IN" ? <span className="data-grid-num cash-up">{formatMoney(row.amount)}</span> : "") },
    { title: "Tiền ra", key: "out", width: 150, align: "right", render: (_, row) => (row.direction === "OUT" ? <span className="data-grid-num cash-down">{formatMoney(row.amount)}</span> : "") },
    { title: "Số dư", dataIndex: "balanceAfter", width: 165, align: "right", render: (value) => <b>{num(value)}</b> },
    { title: "Đối soát", dataIndex: "reconciliationStatus", width: 140, render: (value) => statusTag(RECONCILIATION_STATUS, value ?? "PENDING") },
  ];

  return (
    <Drawer open={Boolean(account)} onClose={onClose} width={1080} destroyOnClose title={account ? `Sổ chi tiết · ${account.bankCode} · ${account.accountNo}` : ""}>
      {ledger ? (
        <>
          <div className="cash-notes">
            <span>Đầu {dateText(ledger.fromDate)} <b>{formatMoney(ledger.openingBalance)}</b></span>
            <span>Cuối {dateText(ledger.toDate)} <b className={ledger.closingBalance < 0 ? "cash-down" : undefined}>{formatMoney(ledger.closingBalance)}</b></span>
            <span>{ledger.transactions.length} giao dịch</span>
            {ledger.opening ? <span>Số dư đầu kỳ theo đợt {ledger.opening.batchNo}, chốt {dateText(ledger.opening.cutoverDate)}</span> : null}
            {!ledger.hasOpening ? <span className="bank-flag">Chưa nhập số dư đầu kỳ: số dư chỉ cộng dồn vào − ra</span> : null}
            {ledger.truncated ? <span className="bank-flag">Chỉ hiện 2.000 dòng đầu, thu hẹp khoảng ngày để xem đủ</span> : null}
          </div>
        </>
      ) : null}
      <Table<Row>
        className="data-grid"
        size="small"
        rowKey="id"
        loading={query.isLoading}
        dataSource={ledger?.transactions ?? []}
        columns={columns}
        pagination={{ pageSize: 50, hideOnSinglePage: true, showSizeChanger: false }}
        scroll={{ x: 900 }}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có giao dịch trong kỳ" /> }}
      />
    </Drawer>
  );
}
