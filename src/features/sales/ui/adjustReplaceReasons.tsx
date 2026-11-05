import React from "react";
import { Select } from "antd";

/**
 * Lý do điều chỉnh / thay thế theo quy định CQT (Điều 10 Thông tư 91) — đúng danh sách ô
 * "Lý do thay thế theo quy định của CQT" trên meInvoice. Backend giữ bản gốc ở
 * src/infra/misa/adjust-replace-reasons.ts.
 */
export const ADJUST_REPLACE_REASONS: Array<{ code: number; kind: "ADJUSTMENT" | "REPLACEMENT" | "BOTH"; name: string; basis: string }> = [
  { code: 13, kind: "BOTH", name: "Điều chỉnh/thay thế cho hóa đơn đã lập sai", basis: "Điều 10 TT91" },
  { code: 1, kind: "ADJUSTMENT", name: "Điều chỉnh giá trị quyết toán dự án đầu tư khi thay đổi đơn giá, khối lượng; điều chỉnh giá bán theo quy định của pháp luật chuyên ngành", basis: "Điểm a.1, khoản 5 Điều 10 TT91" },
  { code: 2, kind: "ADJUSTMENT", name: "Điều chỉnh giá trị, khối lượng theo kết luận của cơ quan nhà nước có thẩm quyền", basis: "Điểm a.2, khoản 5 Điều 10 TT91" },
  { code: 3, kind: "ADJUSTMENT", name: "Điều chỉnh giá bán buôn điện giữa EVN với các Tổng công ty / Công ty Điện lực", basis: "Điểm a.3, khoản 5 Điều 10 TT91" },
  { code: 4, kind: "ADJUSTMENT", name: "Điều chỉnh do chiết khấu thương mại", basis: "Điểm b, khoản 5 Điều 10 TT91" },
  { code: 5, kind: "ADJUSTMENT", name: "Điều chỉnh do trả lại hàng hóa (không phải tài sản phải đăng ký quyền sở hữu theo tên người mua)", basis: "Điểm c.1, khoản 5 Điều 10 TT91" },
  { code: 6, kind: "REPLACEMENT", name: "Thay thế do trả lại hàng hóa là tài sản phải đăng ký quyền sử dụng, sở hữu đã đăng ký theo tên người mua", basis: "Điểm c.2, khoản 5 Điều 10 TT91" },
  { code: 7, kind: "ADJUSTMENT", name: "Điều chỉnh do hoàn phí, giảm phí, giảm hoa hồng môi giới bảo hiểm", basis: "Điểm c.3, khoản 5 Điều 10 TT91" },
  { code: 8, kind: "ADJUSTMENT", name: "Điều chỉnh do hủy hoặc chấm dứt giao dịch, hủy một phần dịch vụ đã thu tiền trước nhiều kỳ", basis: "Điểm c.4, khoản 5 Điều 10 TT91" },
  { code: 9, kind: "ADJUSTMENT", name: "Điều chỉnh do hoàn phí dịch vụ ngân hàng, thanh toán không dùng tiền mặt", basis: "Điểm d, khoản 5 Điều 10 TT91" },
  { code: 10, kind: "ADJUSTMENT", name: "Điều chỉnh dịch vụ viễn thông thanh toán bằng thẻ trả trước di động", basis: "Điểm đ, khoản 5 Điều 10 TT91" },
  { code: 11, kind: "ADJUSTMENT", name: "Điều chỉnh do thay đổi giá trị bán khí thiên nhiên khi quy đổi ra VND", basis: "Điểm e, khoản 5 Điều 10 TT91" },
  { code: 12, kind: "ADJUSTMENT", name: "Điều chỉnh hóa đơn đổi, hoàn chứng từ vận chuyển hàng không", basis: "Điểm d, khoản 1 Điều 10 TT91" },
  { code: 14, kind: "REPLACEMENT", name: "Thay thế hóa đơn điện tử đã lập sai là hóa đơn từ máy tính tiền", basis: "Điểm c khoản 1 Điều 10 TT91" },
];

export const DEFAULT_ADJUST_REPLACE_REASON = 13;

export function adjustReplaceReasonLabel(code?: number | null) {
  const reason = ADJUST_REPLACE_REASONS.find((row) => row.code === (code ?? DEFAULT_ADJUST_REPLACE_REASON));
  return reason ? `${reason.code} · ${reason.name}` : String(code ?? "—");
}

/** Ô chọn lý do CQT; chỉ hiện các mã hợp với loại hóa đơn, mã thường dùng (13) đứng đầu. */
export function AdjustReplaceReasonSelect({
  mode,
  value,
  onChange,
  disabled,
  size,
  style,
}: {
  mode: "ADJUSTMENT" | "REPLACEMENT";
  value?: number | null;
  onChange: (code: number) => void;
  disabled?: boolean;
  size?: "small" | "middle";
  style?: React.CSSProperties;
}) {
  return (
    <Select
      size={size}
      style={style}
      disabled={disabled}
      aria-label="Lý do theo quy định CQT"
      value={value ?? DEFAULT_ADJUST_REPLACE_REASON}
      onChange={onChange}
      showSearch
      optionFilterProp="label"
      popupMatchSelectWidth={false}
      styles={{ popup: { root: { maxWidth: "min(560px, calc(100vw - 32px))" } } }}
      options={ADJUST_REPLACE_REASONS.filter((row) => row.kind === "BOTH" || row.kind === mode).map((row) => ({
        value: row.code,
        label: `${row.code} · ${row.name}`,
        basis: row.basis,
      }))}
      optionRender={(option) => (
        <div style={{ whiteSpace: "normal", lineHeight: 1.35, padding: "2px 0" }}>
          <div>{option.label}</div>
          <div style={{ fontSize: 11, color: "#8a94a6" }}>{(option.data as { basis: string }).basis}</div>
        </div>
      )}
    />
  );
}
