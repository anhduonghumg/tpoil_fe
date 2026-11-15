import { PaymentQueueView } from "../ui/PaymentQueueView";

/** Duyệt chi của giám đốc: đề nghị mua hàng kèm kế hoạch thanh toán và hồ sơ chi khác chờ duyệt. */
export default function BankingApprovalsPage() {
  return <PaymentQueueView mode="approval" />;
}
