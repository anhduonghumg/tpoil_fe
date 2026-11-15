import { useState } from "react";
import { Button, Modal } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { toAbsUrl } from "../../../shared/lib/url";
import { dateText, formatMoney } from "../lib/format";
import { UndoReasonModal, type UndoRequest } from "./UndoReasonModal";
import "../../../shared/ui/data-grid.css";

export type PaymentLite = {
  id: string;
  paidAt: string;
  amountVnd: number | string;
  fundingSource?: string;
  lenderBankName?: string | null;
  sourceBankAccount?: { bankCode: string; accountNo: string } | null;
  proofFileUrl?: string | null;
  proofFileName?: string | null;
  note?: string | null;
};

/** Các lần chi đã ghi nhận của một hồ sơ; xóa lần ghi sai (đang khớp sao kê thì phải đảo khớp trước). */
export function PaymentsListModal({
  open,
  title,
  payments,
  removeRoute,
  onClose,
}: {
  open: boolean;
  title: string;
  payments: PaymentLite[];
  /** Tạo yêu cầu xóa cho một lần chi; không truyền = chỉ xem. */
  removeRoute?: (payment: PaymentLite) => UndoRequest;
  onClose: () => void;
}) {
  const [undo, setUndo] = useState<UndoRequest | null>(null);
  const columns: ColumnsType<PaymentLite> = [
    { title: "Ngày", key: "paidAt", width: 100, render: (_, row) => dateText(row.paidAt) },
    {
      title: "Nguồn", key: "source", width: 190,
      render: (_, row) => row.fundingSource === "DIRECT_DISBURSEMENT" ? `Giải ngân thẳng · ${row.lenderBankName ?? ""}` : row.sourceBankAccount ? `${row.sourceBankAccount.bankCode} · ${row.sourceBankAccount.accountNo}` : "—",
    },
    { title: "Số tiền", key: "amount", width: 130, align: "right", render: (_, row) => <span className="data-grid-num">{formatMoney(row.amountVnd)}</span> },
    { title: "Chứng từ", key: "proof", width: 150, render: (_, row) => row.proofFileUrl ? <a href={toAbsUrl(row.proofFileUrl) ?? row.proofFileUrl} target="_blank" rel="noreferrer">{row.proofFileName ?? "Mở"}</a> : <span className="data-grid-sub">Chưa đính kèm</span> },
    { title: "Ghi chú", key: "note", width: 200, render: (_, row) => <span className="data-grid-clip">{row.note || "—"}</span> },
    ...(removeRoute ? [{ title: "", key: "remove", width: 60, align: "right" as const, render: (_: unknown, row: PaymentLite) => <Button size="small" type="link" danger style={{ padding: 0 }} onClick={() => setUndo(removeRoute(row))}>Xóa</Button> }] : []),
  ];
  return (
    <>
      <Modal className="banking-modal" open={open} title={title} footer={<Button size="small" onClick={onClose}>Đóng</Button>} onCancel={onClose} width={860} destroyOnHidden>
        <CommonTable<PaymentLite> tableKey="banking-payments-list" className="data-grid" rowKey="id" size="small" columns={columns} dataSource={payments} pagination={false} locale={{ emptyText: "Chưa có lần chi nào" }} />
      </Modal>
      <UndoReasonModal request={undo} onClose={() => setUndo(null)} />
    </>
  );
}
