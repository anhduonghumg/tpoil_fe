import { Tag, Tooltip } from "antd";
import dayjs from "dayjs";

/** Tóm tắt kế hoạch chi kèm đề nghị (API màn mua hàng trả về). */
export type PaymentPlanSummary = {
  status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | string;
  version?: number;
  decisionNote?: string | null;
  lines?: Array<{
    id: string;
    plannedDate: string;
    amountVnd: number | string;
    method?: string;
    status?: string;
    lenderBankName?: string | null;
    bankAccount?: { bankCode: string; accountNo: string } | null;
  }>;
} | null;

const META: Record<string, { label: string; color: string }> = {
  NONE: { label: "Chưa có kế hoạch", color: "default" },
  DRAFT: { label: "Kế hoạch nháp", color: "default" },
  PENDING_APPROVAL: { label: "KH chờ GĐ duyệt", color: "gold" },
  APPROVED: { label: "KH đã duyệt", color: "green" },
  REJECTED: { label: "GĐ trả lại KH", color: "red" },
};
const money = (value: number | string) => Math.round(Number(value || 0)).toLocaleString("vi-VN");

/**
 * Kế hoạch chi của ngân hàng cho một đề nghị: để mua hàng và sếp biết ngân hàng định chi thế nào (các đợt,
 * ngày, tài khoản). Chỉ để biết — chi tiền và khớp sao kê không phụ thuộc kế hoạch.
 */
export function PaymentPlanTag({ plan, requestStatus }: { plan?: PaymentPlanSummary; requestStatus?: string }) {
  if (requestStatus === "PAID" || requestStatus === "CANCELLED") return null;
  const meta = META[plan?.status ?? "NONE"] ?? { label: plan?.status ?? "", color: "default" };
  const lines = plan?.lines ?? [];
  const title = lines.length ? (
    <div style={{ fontSize: 12 }}>
      {lines.map((line, index) => (
        <div key={line.id}>
          Đợt {index + 1}: {dayjs(line.plannedDate).format("DD/MM")} · {money(line.amountVnd)} đ
          {line.bankAccount ? ` · ${line.bankAccount.bankCode} ${line.bankAccount.accountNo}` : ""}
          {line.method === "DISBURSEMENT" ? ` · giải ngân${line.lenderBankName ? ` ${line.lenderBankName}` : ""}` : ""}
          {line.status === "PAID" ? " · đã chi" : line.status === "PARTIALLY_PAID" ? " · chi một phần" : ""}
        </div>
      ))}
      {plan?.status === "REJECTED" && plan.decisionNote ? <div>GĐ: {plan.decisionNote}</div> : null}
    </div>
  ) : (
    "Ngân hàng chưa lập kế hoạch chi"
  );
  return (
    <Tooltip title={title}>
      <Tag color={meta.color} style={{ marginInlineEnd: 0, cursor: "default" }}>
        {meta.label}
        {lines.length ? ` · ${lines.length} đợt` : ""}
      </Tag>
    </Tooltip>
  );
}
