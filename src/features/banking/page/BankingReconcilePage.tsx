import { useState } from "react";
import { Button, Segmented, Typography } from "antd";
import { ArrowLeftOutlined, ImportOutlined, PlusOutlined, SearchOutlined } from "@ant-design/icons";
import { useSearchParams } from "react-router-dom";
import { useBankTransactionDetail } from "../hooks";
import type { BankTransactionItem } from "../types";
import { OutgoingReconcilePanel } from "../ui/OutgoingReconcilePanel";
import { TxnMatchDrawer } from "../ui/TxnMatchDrawer";
import { AllTransactionsPanel } from "../ui/AllTransactionsPanel";
import { StatementMatchDrawer } from "../ui/StatementMatchDrawer";
import ImportStatementModal from "../ui/ImportStatementModal";
import { ManualBankTransactionModal } from "../ui/ManualBankTransactionModal";
import { SalesReceiptsPanel } from "../../sales/page/SalesReceiptsPage";
import "../banking.css";

type Direction = "out" | "in" | "all";

/**
 * Đối soát sao kê: một chỗ cho mọi dòng sao kê. Hàng chuyển chỉ có hai việc cần làm — Tiền ra →
 * hồ sơ chi (mua TM, bảng kê TERM, chi khác); Tiền vào → công nợ khách (dùng chung màn Thu tiền
 * của bán hàng). Tra cứu toàn bộ giao dịch là nút riêng, để không lẫn "xem lại" với "xử lý".
 * Import xong mở thẳng các dòng của lô vừa import.
 */
export default function BankingReconcilePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const directionParam = searchParams.get("direction");
  const direction: Direction = directionParam === "in" || directionParam === "all" ? directionParam : "out";
  const importId = searchParams.get("import") ?? undefined;
  const [importOpen, setImportOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [payableId, setPayableId] = useState<string>();
  const [matchId, setMatchId] = useState<string>();
  const payableQuery = useBankTransactionDetail(payableId, Boolean(payableId));
  const payableTxn = payableId ? (((payableQuery.data as any)?.data ?? payableQuery.data) as BankTransactionItem | undefined) ?? ({ id: payableId } as BankTransactionItem) : null;

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setSearchParams(next, { replace: true });
  };

  const lookup = direction === "all";

  return (
    <div className="bank-page">
      <div className="bank-page-header">
        <div className="bank-page-heading">
          <Typography.Title level={4}>
            Ngân hàng <span className="bank-page-separator">/</span> {lookup ? "Tra cứu sao kê" : "Đối soát sao kê"}
          </Typography.Title>
          {lookup ? null : (
            <Segmented<Direction>
              className="bank-direction-switch"
              value={direction}
              onChange={(value) => update({ direction: value === "out" ? undefined : value })}
              options={[
                { value: "out", label: "Tiền ra" },
                { value: "in", label: "Tiền vào" },
              ]}
            />
          )}
        </div>
        <div className="bank-page-actions">
          {lookup ? (
            <Button size="small" icon={<ArrowLeftOutlined />} onClick={() => update({ direction: undefined })}>Về đối soát</Button>
          ) : (
            <Button size="small" icon={<SearchOutlined />} onClick={() => update({ direction: "all", import: undefined })}>Tra cứu sao kê</Button>
          )}
          <Button size="small" icon={<PlusOutlined />} onClick={() => setManualOpen(true)}>Thêm giao dịch</Button>
          <Button size="small" type="primary" icon={<ImportOutlined />} onClick={() => setImportOpen(true)}>Import sao kê</Button>
        </div>
      </div>

      {direction === "out" ? (
        <OutgoingReconcilePanel importId={importId} onClearImport={() => update({ import: undefined })} onPayable={setPayableId} />
      ) : direction === "in" ? (
        <SalesReceiptsPanel embedded />
      ) : (
        <AllTransactionsPanel
          onOpenOutgoing={(row) => {
            if (row.direction === "IN") update({ direction: "in" });
            else setMatchId(row.id);
          }}
        />
      )}

      <ImportStatementModal
        open={importOpen}
        onCancel={() => setImportOpen(false)}
        onSuccess={(newImportId) => update({ import: newImportId, direction: undefined })}
      />
      <ManualBankTransactionModal open={manualOpen} onCancel={() => setManualOpen(false)} onSuccess={() => undefined} />
      <TxnMatchDrawer transactionId={matchId} onClose={() => setMatchId(undefined)} onPayable={(id) => { setMatchId(undefined); setPayableId(id); }} />
      <StatementMatchDrawer open={Boolean(payableId)} transaction={payableTxn} onClose={() => setPayableId(undefined)} />
    </div>
  );
}
