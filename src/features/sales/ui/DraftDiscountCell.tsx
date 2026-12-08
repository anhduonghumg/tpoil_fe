import { useState } from "react";
import { InputNumber } from "antd";
import { useAdjustDraftLineDiscount } from "../hooks";

type Field = "discountBaseAmount" | "discountAdjustmentAmount";

const toNumber = (value?: string | number | null) => Number(value ?? 0) || 0;

/**
 * Ô sửa CK trên bảng Nháp. Sale hay nhập đơn cho ngày mai rồi hôm sau mới chốt chiết
 * khấu, nên sửa thẳng ở đây thay vì mở form sửa cả đơn.
 *
 * Ghi khi rời ô hoặc nhấn Enter, và chỉ khi con số thật sự đổi. Lỗi (CK cuối âm, vượt đơn
 * giá…) thì trả ô về giá trị đang lưu — thông báo lỗi do hook hiện.
 */
export function DraftDiscountCell({
  lineId,
  field,
  value,
  disabled,
}: {
  lineId: string;
  field: Field;
  value?: string | number | null;
  disabled?: boolean;
}) {
  const saved = toNumber(value);
  const [draft, setDraft] = useState<number | null>(null);
  // Ghi xong vẫn giữ con số vừa gõ cho tới khi danh sách tải lại giá trị mới, để ô
  // không nháy về số cũ trong lúc chờ.
  const [lastSaved, setLastSaved] = useState(saved);
  if (saved !== lastSaved) {
    setLastSaved(saved);
    setDraft(null);
  }
  const mutation = useAdjustDraftLineDiscount();

  const commit = () => {
    if (draft == null || mutation.isPending) return;
    if (draft === saved) {
      setDraft(null);
      return;
    }
    mutation.mutate({ lineId, [field]: draft }, { onError: () => setDraft(null) });
  };

  return (
    <InputNumber
      size="small"
      controls={false}
      style={{ width: "100%" }}
      className="sales-grid-num"
      aria-label={field === "discountBaseAmount" ? "CK gốc" : "CK điều chỉnh"}
      min={field === "discountBaseAmount" ? 0 : undefined}
      disabled={disabled || mutation.isPending}
      value={draft ?? saved}
      formatter={(input) => `${input ?? ""}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}
      parser={(input) => Number(`${input ?? ""}`.replace(/\./g, "")) as unknown as number}
      onChange={(next) => setDraft(next == null ? 0 : Number(next))}
      onBlur={commit}
      onPressEnter={commit}
      onClick={(event) => event.stopPropagation()}
    />
  );
}
