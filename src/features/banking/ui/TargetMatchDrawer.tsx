import { useEffect, useState } from "react";
import { Button, Drawer, Empty, Select, Space, Spin, Tag, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { useOutgoingForTarget, useOutgoingMatch } from "../hooks";
import type { OutgoingSuggestion, OutgoingTxn, PaymentQueueRow } from "../types";
import { accountText, formatMoney, sourceTag } from "../lib/format";
import { notify } from "../../../shared/lib/notification";
import "../../../shared/ui/data-grid.css";
import "../banking.css";

type Row = OutgoingTxn & { suggestion?: OutgoingSuggestion };

/**
 * "Tìm trên sao kê" từ một đợt chi: hiện các dòng tiền ra hệ thống thấy khớp, rồi tới các dòng
 * cùng tài khoản chi. Cùng bộ máy với Đối soát sao kê nên kết quả hai phía luôn như nhau.
 */
export function TargetMatchDrawer({ row, onClose }: { row: PaymentQueueRow | null; onClose: () => void }) {
  const query = useOutgoingForTarget(row?.matchKeys);
  const match = useOutgoingMatch();
  const targets = query.data?.targets ?? [];
  const [targetKey, setTargetKey] = useState<string>();
  useEffect(() => setTargetKey(undefined), [row?.key]);
  const current = targets.find((target) => target.key === targetKey) ?? targets[0];

  const apply = async (txn: Row) => {
    const target = txn.suggestion ?? current;
    if (!target) return;
    const amount = Math.min(target.remaining, txn.remaining);
    const feeVnd = txn.suggestion?.feeDiff;
    await match.mutateAsync({ transactionId: txn.id, targets: [{ key: target.key, amountVnd: amount }], feeVnd });
    notify.success(`Đã khớp ${formatMoney(amount)} đ${feeVnd ? ` · tách phí ${formatMoney(feeVnd)} đ` : ""}`);
    onClose();
  };

  const columns: ColumnsType<Row> = [
    { title: "Ngày / TK chi", key: "date", width: 130, render: (_, txn) => <div className="data-grid-stack"><span>{dayjs(txn.txnDate).format("DD/MM/YYYY HH:mm")}</span><span className="data-grid-sub">{accountText(txn.bankAccount)}</span></div> },
    {
      title: "Người nhận / nội dung", key: "content", width: 300,
      render: (_, txn) => (
        <Tooltip title={txn.description} placement="topLeft">
          <div className="data-grid-stack"><span className="data-grid-clip data-grid-strong">{txn.counterpartyName || "—"}</span><span className="data-grid-clip data-grid-sub">{txn.description}</span></div>
        </Tooltip>
      ),
    },
    { title: "Còn chưa khớp", key: "amount", width: 130, align: "right", render: (_, txn) => <span className="data-grid-num data-grid-strong banking-amount-out">−{formatMoney(txn.remaining)}</span> },
    {
      title: "Căn cứ", key: "reason", width: 200,
      render: (_, txn) => txn.suggestion
        ? <Space size={4} wrap><Tag color={txn.suggestion.confidence === "HIGH" ? "green" : "gold"}>{txn.suggestion.confidence === "HIGH" ? "Chắc chắn" : "Cần xem"}</Tag><span className="data-grid-sub">{txn.suggestion.reasons.join(" · ")}</span></Space>
        : <span className="data-grid-sub">Cùng tài khoản chi</span>,
    },
    { title: "", key: "action", width: 80, align: "right", render: (_, txn) => <Button size="small" type={txn.suggestion ? "primary" : "default"} loading={match.isPending} onClick={() => apply(txn)}>Khớp</Button> },
  ];

  const suggested: Row[] = query.data?.suggested ?? [];
  const others: Row[] = query.data?.others ?? [];

  return (
    <Drawer open={Boolean(row)} onClose={onClose} width={900} destroyOnClose title="Tìm khoản chi trên sao kê">
      {row ? (
        <div className="bank-note" style={{ marginBottom: 10 }}>
          <Space size={6} wrap>
            {sourceTag(row.source)}
            <b>{row.orderNo ?? row.requestNo}</b>
            <span>{row.partyCode ?? row.partyName}</span>
            {row.lineNo ? <span>· đợt {row.lineNo}/{row.lineCount}</span> : null}
            <span>· chờ khớp <b>{formatMoney(row.unmatchedAmount || row.remainingAmount)} đ</b></span>
            {row.sourceAccount ? <span>· chi từ {accountText(row.sourceAccount)}</span> : null}
          </Space>
          {targets.length > 1 ? (
            <div style={{ marginTop: 6 }}>
              Khớp vào:{" "}
              <Select size="small" style={{ width: 420 }} value={current?.key} onChange={setTargetKey} options={targets.map((target) => ({ value: target.key, label: `${target.subtitle} · còn ${formatMoney(target.remaining)}` }))} />
            </div>
          ) : null}
        </div>
      ) : null}
      <Spin spinning={query.isLoading}>
        {!query.isLoading && !targets.length ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Đợt này không còn phần nào chờ khớp" />
        ) : (
          <>
            <div className="banking-section-title" style={{ marginBottom: 6 }}>Hệ thống thấy khớp</div>
            <CommonTable<Row> tableKey="banking-target-match-suggested" className="data-grid" rowKey="id" size="small" columns={columns} dataSource={suggested} pagination={false} locale={{ emptyText: "Chưa thấy dòng sao kê nào khớp — có thể sao kê chưa import" }} />
            <div className="banking-section-title" style={{ margin: "12px 0 6px" }}>Tiền ra khác cùng tài khoản</div>
            <CommonTable<Row> tableKey="banking-target-match-others" className="data-grid" rowKey="id" size="small" columns={columns} dataSource={others} pagination={{ pageSize: 10, hideOnSinglePage: true, showSizeChanger: false }} locale={{ emptyText: "Không còn tiền ra chưa khớp" }} />
          </>
        )}
      </Spin>
    </Drawer>
  );
}
