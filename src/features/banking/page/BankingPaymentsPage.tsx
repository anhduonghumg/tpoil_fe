import { PaymentQueueView } from "../ui/PaymentQueueView";

/** Chi tiền: mọi nguồn chi trong một bảng, mỗi dòng một đợt chi, tab theo bước. */
export default function BankingPaymentsPage() {
  return <PaymentQueueView mode="bank" />;
}
