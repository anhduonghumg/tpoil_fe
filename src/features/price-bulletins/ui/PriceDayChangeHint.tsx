import { Button, Popover, Space, Tag, Typography } from "antd";
import dayjs from "dayjs";
import type { PriceDayChange } from "../../purchases/types";

const fmt = (value: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(value);

/**
 * Ngày đơn trùng ngày đổi giá (bảng giá thường áp dụng từ 15:00): đơn chỉ ghi ngày nên hệ
 * thống không biết khách đặt trước hay sau giờ đổi. Thẻ nhỏ này cho người nhập chọn mức giá
 * đúng; giá đang chọn được tô đậm.
 */
export function PriceDayChangeHint({
  change,
  value,
  onPick,
  disabled,
}: {
  change: PriceDayChange;
  value?: number | null;
  onPick: (price: number) => void;
  disabled?: boolean;
}) {
  const hhmm = dayjs(change.changeAt).format("HH:mm");
  const before = Number(change.priceBefore);
  const after = Number(change.priceAfter);
  const current = value === after ? "after" : value === before ? "before" : null;
  const label = current === "after" ? `Sau ${hhmm}` : current === "before" ? `Trước ${hhmm}` : `Đổi ${hhmm}`;

  const content = (
    <Space direction="vertical" size={4} style={{ maxWidth: 220 }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        Ngày này đổi giá lúc {hhmm}. Chọn theo giờ khách đặt:
      </Typography.Text>
      <Button size="small" block disabled={disabled} type={current === "before" ? "primary" : "default"} onClick={() => onPick(before)}>
        Trước {hhmm}: {fmt(before)}
      </Button>
      <Button size="small" block disabled={disabled} type={current === "after" ? "primary" : "default"} onClick={() => onPick(after)}>
        Từ {hhmm}: {fmt(after)}
      </Button>
    </Space>
  );

  return (
    <Popover content={content} trigger="click" placement="bottomRight">
      <Tag
        color="orange"
        style={{ cursor: "pointer", margin: 0, fontSize: 11, lineHeight: "16px", padding: "0 4px" }}
        title="Ngày đổi giá — bấm để chọn giá trước/sau giờ đổi"
      >
        {label}
      </Tag>
    </Popover>
  );
}
