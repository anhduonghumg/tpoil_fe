import { useEffect, useMemo, useState } from "react";
import { Button, Checkbox, Drawer, Dropdown, Empty, Input, InputNumber, Space, Spin, Tag, Tooltip } from "antd";
import { MoreOutlined, SearchOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useOutgoingMatch, useOutgoingTargets } from "../hooks";
import type { OutgoingSuggestion, OutgoingTarget } from "../types";
import { FEE_TOLERANCE, accountText, formatMoney, parseMoneyInput, sourceTag } from "../lib/format";
import { notify } from "../../../shared/lib/notification";
import "../banking.css";

type Picked = Record<string, number>;

/**
 * Khớp MỘT dòng tiền ra với một hay nhiều hồ sơ chi. Tick nhiều đợt và chia số tiền khi một lệnh trả
 * gộp nhiều đợt / nhiều đơn; tổng không được vượt phần còn lại của dòng sao kê.
 */
export function TxnMatchDrawer({
  transactionId,
  onClose,
  onIgnore,
  onPayable,
}: {
  transactionId?: string;
  onClose: () => void;
  /** Không phải chi theo hồ sơ: bỏ qua (nội bộ, phí, khác). */
  onIgnore?: (transactionId: string) => void;
  /** Trừ thẳng công nợ NCC (không có hồ sơ chi) — luồng cũ. */
  onPayable?: (transactionId: string) => void;
}) {
  const [keywordDraft, setKeywordDraft] = useState("");
  const [keyword, setKeyword] = useState("");
  const [picked, setPicked] = useState<Picked>({});
  const [note, setNote] = useState("");
  /** Phần của dòng sao kê tách làm phí ngân hàng (phí chuyển tiền trừ chung vào lệnh). */
  const [fee, setFee] = useState(0);
  const query = useOutgoingTargets(transactionId, keyword);
  const match = useOutgoingMatch();
  const data = query.data;
  const txn = data?.transaction;
  const remaining = Number(txn?.remaining ?? 0);

  /* Mở dòng mới: tick sẵn gợi ý đầu nếu chắc chắn và đúng số tiền. */
  useEffect(() => {
    setNote("");
    setKeyword("");
    setKeywordDraft("");
  }, [transactionId]);
  useEffect(() => {
    const top = data?.suggestions[0];
    const ready = top && top.confidence === "HIGH" && (top.exact || top.feeDiff);
    setPicked(ready ? { [top.key]: Math.min(top.remaining, Number(data?.transaction.remaining ?? 0)) } : {});
    setFee(ready && top.feeDiff ? top.feeDiff : 0);
    // Chỉ chạy khi đổi dòng sao kê; tìm kiếm thêm không xóa lựa chọn đang có.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.transaction.id]);

  const allTargets = useMemo(() => {
    const map = new Map<string, OutgoingTarget>();
    for (const item of [...(data?.suggestions ?? []), ...(data?.others ?? [])]) map.set(item.key, item);
    return map;
  }, [data]);
  const total = Object.values(picked).reduce((sum, value) => sum + Number(value || 0), 0);
  const diff = remaining - total - fee;
  /* Còn dư một khoản nhỏ sau khi chọn hồ sơ: gợi ý tách làm phí ngân hàng. */
  const feeCandidate = total > 0 && !fee && diff > 0.5 && diff <= FEE_TOLERANCE ? Math.round(diff) : 0;

  const toggle = (target: OutgoingTarget, checked: boolean) => {
    setPicked((current) => {
      const next = { ...current };
      if (!checked) delete next[target.key];
      else {
        const used = Object.values(next).reduce((sum, value) => sum + Number(value || 0), 0);
        next[target.key] = Math.max(0, Math.min(target.remaining, remaining - used)) || target.remaining;
      }
      return next;
    });
  };

  const submit = async () => {
    if (!transactionId) return;
    const targets = Object.entries(picked).filter(([, amount]) => Number(amount) > 0).map(([key, amountVnd]) => ({ key, amountVnd: Number(amountVnd) }));
    if (!targets.length && !fee) return notify.warning("Chọn ít nhất một hồ sơ chi");
    await match.mutateAsync({ transactionId, targets, feeVnd: fee || undefined, note: note.trim() || undefined });
    notify.success(`Đã khớp ${formatMoney(total)} đ${fee ? ` · tách phí ${formatMoney(fee)} đ` : ""}`);
    onClose();
  };

  const renderTarget = (target: OutgoingTarget | OutgoingSuggestion) => {
    const suggestion = "confidence" in target ? target : null;
    const checked = target.key in picked;
    const exceeds = checked && picked[target.key] > target.remaining + 0.5;
    return (
      <div key={target.key} className={`bank-target${checked ? " is-checked" : ""}`}>
        <Checkbox checked={checked} onChange={(event) => toggle(target, event.target.checked)} aria-label={`Chọn ${target.title}`} />
        <div className="bank-target-main">
          <div className="data-grid-clip">
            <Space size={4}>
              {sourceTag(target.source)}
              <b>{target.title}</b>
              <Tooltip title={target.partyName}><span>{target.partyCode ?? target.partyName}</span></Tooltip>
              <span className="data-grid-num">· còn {formatMoney(target.remaining)}</span>
              {suggestion ? <Tag color={suggestion.confidence === "HIGH" ? "green" : "gold"} style={{ marginInlineEnd: 0 }}>{suggestion.confidence === "HIGH" ? "Chắc chắn" : "Cần xem"}</Tag> : null}
            </Space>
          </div>
          <div className="data-grid-clip data-grid-sub">{target.subtitle}{suggestion?.reasons.length ? ` · ${suggestion.reasons.join(" · ")}` : ""}</div>
        </div>
        {checked ? (
          <InputNumber
            size="small"
            min={0}
            max={target.remaining}
            status={exceeds ? "error" : undefined}
            value={picked[target.key]}
            precision={0}
            style={{ width: "100%" }}
            formatter={(value) => formatMoney(value)}
            parser={parseMoneyInput}
            onChange={(value) => setPicked((current) => ({ ...current, [target.key]: Number(value || 0) }))}
            aria-label={`Số tiền khớp ${target.title}`}
          />
        ) : <span />}
      </div>
    );
  };

  const moreItems = [
    ...(onIgnore && transactionId ? [{ key: "ignore", label: "Không phải chi theo hồ sơ — bỏ qua", onClick: () => onIgnore(transactionId) }] : []),
    ...(onPayable && transactionId ? [{ key: "payable", label: "Trừ thẳng công nợ NCC (không có hồ sơ chi)", onClick: () => onPayable(transactionId) }] : []),
  ];

  return (
    <Drawer
      open={Boolean(transactionId)}
      onClose={onClose}
      width={780}
      destroyOnClose
      title="Khớp tiền ra với hồ sơ chi"
      extra={
        <Space size={6}>
          {moreItems.length ? (
            <Dropdown trigger={["click"]} menu={{ items: moreItems }} placement="bottomRight">
              <Button size="small" icon={<MoreOutlined />}>Khác</Button>
            </Dropdown>
          ) : null}
          <Button size="small" type="primary" loading={match.isPending} disabled={(!total && !fee) || diff < -0.5} onClick={submit}>
            Khớp {total ? `${formatMoney(total)} đ` : ""}{fee ? ` + phí ${formatMoney(fee)}` : ""}
          </Button>
        </Space>
      }
    >
      <Spin spinning={query.isLoading}>
        {txn ? (
          <div className="bank-note" style={{ marginBottom: 10, lineHeight: 1.6 }}>
            <div>
              <b className="banking-amount-out">−{formatMoney(txn.amount)} đ</b>
              {Number(txn.matched) > 0 ? <span> · đã khớp {formatMoney(txn.matched)} · còn <b>{formatMoney(txn.remaining)}</b></span> : null}
              <span> · {dayjs(txn.txnDate).format("DD/MM/YYYY HH:mm")} · {accountText(txn.bankAccount)}</span>
            </div>
            <div style={{ color: "#334155" }}>{txn.counterpartyName ? <b>{txn.counterpartyName} · </b> : null}{txn.description}</div>
          </div>
        ) : null}

        {data?.links.length ? (
          <div className="bank-note" style={{ marginBottom: 8 }}>
            Đã khớp: {data.links.map((link) => `${link.title} (${formatMoney(link.amount)})`).join(", ")}
          </div>
        ) : null}

        <div className="banking-section-title" style={{ margin: "4px 0 6px" }}>Gợi ý của hệ thống</div>
        {data?.suggestions.length ? (
          <div className="bank-target-list">{data.suggestions.map(renderTarget)}</div>
        ) : (
          <div className="bank-note">Không tìm thấy hồ sơ theo mã đơn, STK người nhận hay số tiền. Tìm hồ sơ bên dưới.</div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "12px 0 6px", gap: 8 }}>
          <div className="banking-section-title">Hồ sơ khác cùng tài khoản chi</div>
          <Input
            size="small"
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Mã đơn, số hồ sơ, mã NCC"
            style={{ width: 240 }}
            value={keywordDraft}
            onChange={(event) => { setKeywordDraft(event.target.value); if (!event.target.value) setKeyword(""); }}
            onPressEnter={() => setKeyword(keywordDraft.trim())}
          />
        </div>
        {data?.others.length ? (
          <div className="bank-target-list">{data.others.map(renderTarget)}</div>
        ) : (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={keyword ? "Không có hồ sơ khớp từ khóa" : "Không còn hồ sơ chờ chi từ tài khoản này"} />
        )}

        {/* Hồ sơ đã tick nhưng không còn trong danh sách đang lọc vẫn được tính. */}
        {Object.keys(picked).some((key) => !allTargets.has(key)) ? <div className="bank-note" style={{ marginTop: 6 }}>Có hồ sơ đã chọn đang bị ẩn bởi ô tìm kiếm.</div> : null}

        <div className="bank-match-summary">
          <span>Còn lại của dòng sao kê: <b>{formatMoney(remaining)}</b> · Đã chọn: <b>{formatMoney(total)}</b></span>
          <span style={{ color: diff < -0.5 ? "#b42318" : diff > 0.5 ? "#b45309" : "#1f8a4c" }}>
            {diff < -0.5 ? `Vượt ${formatMoney(-diff)}` : diff > 0.5 ? `Còn ${formatMoney(diff)} chưa khớp (khớp tiếp sau được)` : total || fee ? "Khớp đủ" : ""}
          </span>
        </div>
        {/* Phí chuyển tiền ngân hàng trừ chung vào lệnh: tách khỏi dòng sao kê, không tính vào hồ sơ chi nào. */}
        {fee ? (
          <div className="bank-match-summary" style={{ marginTop: 4 }}>
            <Space size={6}>
              <span>Phí ngân hàng tách ra:</span>
              <InputNumber
                size="small"
                min={0}
                max={FEE_TOLERANCE}
                precision={0}
                value={fee}
                style={{ width: 120 }}
                formatter={(value) => formatMoney(value)}
                parser={parseMoneyInput}
                onChange={(value) => setFee(Number(value || 0))}
                aria-label="Phí ngân hàng"
              />
            </Space>
            <Button size="small" type="link" style={{ padding: 0 }} onClick={() => setFee(0)}>Không phải phí</Button>
          </div>
        ) : feeCandidate ? (
          <div className="bank-match-summary" style={{ marginTop: 4 }}>
            <span>Phần dư {formatMoney(feeCandidate)} đ có phải phí chuyển tiền ngân hàng trừ chung vào lệnh?</span>
            <Button size="small" onClick={() => setFee(feeCandidate)}>Tách làm phí NH</Button>
          </div>
        ) : null}
        <Input.TextArea size="small" style={{ marginTop: 8 }} autoSize={{ minRows: 1, maxRows: 3 }} placeholder="Ghi chú (không bắt buộc)" value={note} onChange={(event) => setNote(event.target.value)} />
      </Spin>
    </Drawer>
  );
}
