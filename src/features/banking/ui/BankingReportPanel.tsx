import { useMemo, useState, type ReactNode } from "react";
import { Alert, Button, DatePicker, Empty, Select, Table } from "antd";
import { DownloadOutlined, FilterOutlined } from "@ant-design/icons";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import dayjs from "dayjs";
import type { Dayjs } from "dayjs";
import { useBankAccountsOptions, useBankTransactions } from "../hooks";
import type { BankTransactionItem } from "../types";
import "../../../shared/ui/data-grid.css";
import "../../../shared/ui/table-filter.css";
import { RECONCILIATION_STATUS, accountText, downloadCsv, formatMoney, isReconciled } from "../lib/format";
import "../banking.css";

const { RangePicker } = DatePicker;
const REPORT_LIMIT = 1000;

type AccountRow = { key: string; account: string; incoming: number; outgoing: number; count: number; pending: number };

/** Dòng tiền theo kỳ, một tab của trang Số dư & dòng tiền. renderTabs: trang vẽ dải tab, bộ lọc nằm bên phải dải tab. */
export function BankingReportPanel({ renderTabs }: { renderTabs?: (extra: ReactNode) => ReactNode }) {
  const mobile = useIsMobile();
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [range, setRange] = useState<[Dayjs, Dayjs]>([dayjs().startOf("month"), dayjs().endOf("day")]);
  const [bankAccountId, setBankAccountId] = useState<string>();
  const accountsQuery = useBankAccountsOptions();
  const query = useBankTransactions({
    page: 1,
    pageSize: REPORT_LIMIT,
    confirmed: "",
    bankAccountId,
    fromDate: range[0].format("YYYY-MM-DD"),
    toDate: range[1].format("YYYY-MM-DD"),
  });
  const rows = useMemo(() => query.data?.data ?? [], [query.data]);
  const total = query.data?.meta?.total ?? rows.length;

  const summary = useMemo(() => {
    const incoming = rows.filter((row) => row.direction === "IN").reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const outgoing = rows.filter((row) => row.direction === "OUT").reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const pending = rows.filter((row) => !isReconciled(row.reconciliationStatus)).length;
    return { incoming, outgoing, net: incoming - outgoing, pending };
  }, [rows]);

  const byAccount = useMemo(() => {
    const grouped = new Map<string, AccountRow>();
    rows.forEach((row) => {
      const key = row.bankAccountId;
      const current = grouped.get(key) ?? { key, account: row.bankAccount ? accountText(row.bankAccount) : key, incoming: 0, outgoing: 0, count: 0, pending: 0 };
      current[row.direction === "IN" ? "incoming" : "outgoing"] += Number(row.amount || 0);
      current.count += 1;
      if (!isReconciled(row.reconciliationStatus)) current.pending += 1;
      grouped.set(key, current);
    });
    return [...grouped.values()];
  }, [rows]);

  const exportCsv = () => {
    downloadCsv(`bao-cao-ngan-hang-${range[0].format("YYYYMMDD")}-${range[1].format("YYYYMMDD")}.csv`, [
      ["Ngày", "Tài khoản", "Chiều", "Số tiền", "Đối tác", "Nội dung", "Trạng thái đối soát"],
      ...rows.map((row: BankTransactionItem) => [
        dayjs(row.txnDate).format("DD/MM/YYYY HH:mm"),
        row.bankAccount ? `${row.bankAccount.bankCode} ${row.bankAccount.accountNo}` : "",
        row.direction === "IN" ? "Thu" : "Chi",
        row.amount,
        row.counterpartyName ?? "",
        row.description,
        RECONCILIATION_STATUS[row.reconciliationStatus ?? "PENDING"]?.label ?? row.reconciliationStatus,
      ]),
    ]);
  };

  const totals: AccountRow = byAccount.reduce(
    (acc, row) => ({ ...acc, incoming: acc.incoming + row.incoming, outgoing: acc.outgoing + row.outgoing, count: acc.count + row.count, pending: acc.pending + row.pending }),
    { key: "total", account: "Tổng cộng", incoming: 0, outgoing: 0, count: 0, pending: 0 },
  );
  const num = (value: number) => <span className="data-grid-num">{formatMoney(value)}</span>;

  const accountOptions = ((accountsQuery.data ?? []) as any[]).map((item) => ({ value: item.id, label: `${accountText(item)}${item.accountName ? ` — ${item.accountName}` : ""}` }));
  const pendingCell = (value: number) => <span className="data-grid-num" style={value ? { color: "#b7791f", fontWeight: 600 } : { color: "#94a3b8" }}>{value}</span>;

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
          { label: "Tháng này", value: [dayjs().startOf("month"), dayjs().endOf("day")] },
          { label: "Tháng trước", value: [dayjs().subtract(1, "month").startOf("month"), dayjs().subtract(1, "month").endOf("month")] },
          { label: "Quý này", value: [dayjs().startOf("month").subtract(dayjs().month() % 3, "month"), dayjs().endOf("day")] },
          { label: "Năm nay", value: [dayjs().startOf("year"), dayjs().endOf("day")] },
        ]}
      />
      <Select size="small" allowClear placeholder="Tất cả tài khoản" value={bankAccountId} onChange={setBankAccountId} style={{ width: 200 }} options={accountOptions} popupMatchSelectWidth={false} />
      <Button size="small" icon={<DownloadOutlined />} onClick={exportCsv} disabled={!rows.length}>Excel</Button>
      <RefreshButton loading={query.isFetching} onClick={() => query.refetch()} />
    </div>
  );

  return (
    <>
      {renderTabs ? renderTabs(toolbar) : null}
      {query.isError && <Alert type="error" showIcon message="Không tải được báo cáo dòng tiền" />}
      {query.data ? (
        <div className="cash-notes">
          <span>{range[0].format("DD/MM/YYYY")} – {range[1].format("DD/MM/YYYY")}</span>
          <span>{total} giao dịch</span>
          {summary.pending ? <span className="bank-flag">{summary.pending} giao dịch chưa đối soát</span> : null}
          {total > rows.length ? <span className="bank-flag is-danger">Chỉ tính {rows.length} giao dịch mới nhất, thu hẹp khoảng ngày để đủ số</span> : null}
        </div>
      ) : null}
      {mobile ? <>
        <MobileActiveFilters items={[
          { key: "range", label: `Kỳ: ${range[0].format("DD/MM/YYYY")} – ${range[1].format("DD/MM/YYYY")}`, onClear: () => setRange([dayjs().startOf("month"), dayjs().endOf("day")]) },
          bankAccountId ? { key: "account", label: `Tài khoản: ${((accountsQuery.data ?? []) as any[]).find((item) => item.id === bankAccountId)?.accountNo ?? bankAccountId}`, onClear: () => setBankAccountId(undefined) } : null,
        ]} />
        {query.data ? byAccount.length ? <MobileList>{byAccount.map((row) => <MobileListItem key={row.key} title={row.account}
          description={<span>{row.count} giao dịch · {row.pending} chưa đối soát</span>}>
          <MobileListValues items={[{ label: "Tiền vào", value: `${formatMoney(row.incoming)} đ` }, { label: "Tiền ra", value: `${formatMoney(row.outgoing)} đ` }, { label: "Thuần", value: `${formatMoney(row.incoming - row.outgoing)} đ` }]} />
        </MobileListItem>)}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có giao dịch trong kỳ" /> : null}
        <MobileListToolbar openTool={activeTool} onToolChange={setActiveTool} tools={[{ key: "filter", label: "Lọc báo cáo", icon: <FilterOutlined />, active: Boolean(bankAccountId), content: <div>
          <RangePicker size="small" allowClear={false} format="DD/MM/YYYY" value={range} onChange={(value) => { if (value?.[0] && value?.[1]) setRange([value[0], value[1]]); }} />
          <Select size="small" aria-label="Tài khoản ngân hàng" allowClear placeholder="Tất cả tài khoản" value={bankAccountId} onChange={setBankAccountId} style={{ width: "100%", marginTop: 8 }} options={((accountsQuery.data ?? []) as any[]).map((item) => ({ value: item.id, label: accountText(item) }))} />
          <Button size="small" type="primary" onClick={() => setActiveTool(null)} style={{ marginTop: 8 }}>Đóng</Button>
        </div> }]} actions={<Button size="small" type="text" aria-label="Xuất Excel" icon={<DownloadOutlined />} onClick={exportCsv} disabled={!rows.length} />}
          summary={mobileListSummary(query, byAccount.length, Boolean(bankAccountId))} />
      </> : <CommonTable<AccountRow>
        tableKey="banking-cash-flow"
        className="data-grid"
        size="small"
        rowKey="key"
        loading={query.isLoading}
        dataSource={byAccount}
        pagination={false}
        locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có giao dịch trong kỳ" /> }}
        columns={[
          { title: "Tài khoản", dataIndex: "account", width: 240 },
          { title: "Số GD", dataIndex: "count", align: "right", width: 90 },
          { title: "Tiền vào", dataIndex: "incoming", align: "right", width: 160, render: (value: number) => <span className={`data-grid-num${value > 0 ? " cash-up" : ""}`}>{formatMoney(value)}</span> },
          { title: "Tiền ra", dataIndex: "outgoing", align: "right", width: 160, render: num },
          { title: "Thuần", key: "net", align: "right", width: 160, render: (_value, row) => <span className="data-grid-num" style={{ color: row.incoming - row.outgoing < 0 ? "#c0392b" : undefined }}>{formatMoney(row.incoming - row.outgoing)}</span> },
          { title: "Chưa đối soát", dataIndex: "pending", align: "right", width: 120, render: pendingCell },
        ]}
        summary={() =>
          byAccount.length ? (
            <Table.Summary.Row>
              <Table.Summary.Cell index={0}><b>{totals.account}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={1} align="right"><b>{totals.count}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={2} align="right"><b>{num(totals.incoming)}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={3} align="right"><b>{num(totals.outgoing)}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={4} align="right"><b>{num(totals.incoming - totals.outgoing)}</b></Table.Summary.Cell>
              <Table.Summary.Cell index={5} align="right">{pendingCell(totals.pending)}</Table.Summary.Cell>
            </Table.Summary.Row>
          ) : null
        }
      />}
    </>
  );
}
