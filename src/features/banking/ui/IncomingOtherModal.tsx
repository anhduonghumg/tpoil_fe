import { useEffect, useMemo, useState } from "react";
import { Input, Modal, Radio, Select, Typography } from "antd";
import dayjs from "dayjs";
import { useIgnoreBankTransactions, useIncomingOtherMatch } from "../hooks";
import type { BankTransactionItem, IncomingOtherResponse, IncomingOtherTarget } from "../types";
import { formatMoney } from "../lib/format";

type Kind = "REFUND" | "DISBURSEMENT" | "OTHER";

const OTHER_CATEGORIES = ["Hoàn tạm ứng", "NCC trả lại tiền thừa", "Thanh lý tài sản", "Lãi tiền gửi", "Thu khác"];

/**
 * Tiền vào không phải khách trả nợ: khớp với phiếu NCC hoàn tiền (quyết toán TERM), đợt giải ngân khoản vay,
 * hoặc ghi "thu khác" có phân loại và lý do (thay cho bỏ qua không dấu vết).
 */
export function IncomingOtherModal({
  transaction,
  data,
  onClose,
}: {
  transaction: BankTransactionItem | null;
  data?: IncomingOtherResponse;
  onClose: () => void;
}) {
  const match = useIncomingOtherMatch();
  const ignore = useIgnoreBankTransactions();
  const suggestions = (transaction && data?.suggestions[transaction.id]) || [];
  const [kind, setKind] = useState<Kind>("REFUND");
  const [targetKey, setTargetKey] = useState<string>();
  const [category, setCategory] = useState(OTHER_CATEGORIES[0]);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!transaction) return;
    const best = suggestions[0] && data?.targets.find((target) => target.key === suggestions[0].key);
    setKind(best?.kind ?? "REFUND");
    setTargetKey(best?.key);
    setCategory(OTHER_CATEGORIES[0]);
    setNote("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transaction?.id]);

  const amount = Number(transaction?.amount ?? 0);
  const options = useMemo(() => {
    if (!transaction || kind === "OTHER") return [];
    const reasonOf = new Map(suggestions.map((item) => [item.key, item]));
    return (data?.targets ?? [])
      .filter((target) => target.kind === kind && (kind === "REFUND" || target.bankAccountId === transaction.bankAccountId))
      .sort((a, b) => Number(reasonOf.has(b.key)) - Number(reasonOf.has(a.key)) || Math.abs(a.amount - amount) - Math.abs(b.amount - amount))
      .map((target) => ({
        value: target.key,
        label: `${target.label} · ${formatMoney(target.amount)} đ${reasonOf.get(target.key) ? ` · ${reasonOf.get(target.key)!.reason}` : ""}`,
        target,
      }));
  }, [data, kind, transaction, suggestions, amount]);
  const target: IncomingOtherTarget | undefined = options.find((item) => item.value === targetKey)?.target;
  const diff = target ? amount - target.amount : 0;

  const submit = async () => {
    if (!transaction) return;
    if (kind === "OTHER") {
      await ignore.mutateAsync({ ids: [transaction.id], counterpartyType: "OTHER", reason: `Thu khác · ${category}${note.trim() ? `: ${note.trim()}` : ""}` });
    } else if (target) {
      await match.mutateAsync({ target, transactionId: transaction.id });
    }
    onClose();
  };

  return (
    <Modal
      open={Boolean(transaction)}
      title="Tiền vào khác"
      width={620}
      okText={kind === "OTHER" ? "Ghi thu khác" : "Khớp"}
      cancelText="Đóng"
      okButtonProps={{ disabled: kind === "OTHER" ? category === "Thu khác" && !note.trim() : !target }}
      confirmLoading={match.isPending || ignore.isPending}
      onOk={submit}
      onCancel={onClose}
      destroyOnClose
    >
      {transaction ? (
        <div className="bank-note" style={{ marginBottom: 10 }}>
          <b>+{formatMoney(amount)} đ</b> · {dayjs(transaction.txnDate).format("DD/MM/YYYY HH:mm")} · {transaction.counterpartyName || "Chưa rõ người chuyển"}
          <div>{transaction.description}</div>
        </div>
      ) : null}
      <Radio.Group
        size="small"
        optionType="button"
        value={kind}
        onChange={(event) => {
          setKind(event.target.value);
          setTargetKey(undefined);
        }}
        options={[
          { value: "REFUND", label: "NCC hoàn tiền" },
          { value: "DISBURSEMENT", label: "Tiền giải ngân" },
          { value: "OTHER", label: "Thu khác" },
        ]}
        style={{ marginBottom: 10 }}
      />
      {kind === "OTHER" ? (
        <div style={{ display: "grid", gap: 8, gridTemplateColumns: "minmax(0, 1fr)" }}>
          <Select size="small" value={category} onChange={setCategory} options={OTHER_CATEGORIES.map((value) => ({ value, label: value }))} />
          <Input.TextArea
            rows={2}
            maxLength={300}
            placeholder={category === "Thu khác" ? "Ghi rõ khoản thu (bắt buộc)" : "Ghi chú thêm (không bắt buộc)"}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Dòng được giữ trên sao kê, không tính vào công nợ khách; vào tab Đã xử lý kèm lý do và khôi phục được.
          </Typography.Text>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8, gridTemplateColumns: "minmax(0, 1fr)" }}>
          <Select
            size="small"
            showSearch
            optionFilterProp="label"
            style={{ width: "100%", minWidth: 0 }}
            placeholder={kind === "REFUND" ? "Chọn phiếu quyết toán NCC phải hoàn" : "Chọn đợt giải ngân (cùng tài khoản nhận)"}
            value={targetKey}
            onChange={setTargetKey}
            options={options.map(({ value, label }) => ({ value, label }))}
            notFoundContent={kind === "REFUND" ? "Không có khoản NCC nào đang chờ hoàn" : "Không có đợt giải ngân nào chờ tiền về ở tài khoản này"}
          />
          {target ? (
            <div className="bank-note">
              {target.detail} · Đơn {target.orderNo}
              {Math.abs(diff) >= 1 ? (
                <span className="bank-flag is-danger" style={{ marginLeft: 6 }}>
                  {diff > 0 ? "Nhiều hơn" : "Ít hơn"} {formatMoney(Math.abs(diff))} đ so với số {kind === "REFUND" ? "phải hoàn" : "giải ngân"}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
