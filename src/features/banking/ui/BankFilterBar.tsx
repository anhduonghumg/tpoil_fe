import React, { useEffect, useMemo, useState } from "react";
import { DatePicker, Input, Select } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { accountText } from "../lib/format";

const { RangePicker } = DatePicker;

export type DateRange = [Dayjs, Dayjs] | null;

/** Ngày gửi lên API (YYYY-MM-DD); backend tính trọn ngày cuối. */
export const rangeQuery = (range: DateRange) => ({
  fromDate: range?.[0]?.format("YYYY-MM-DD"),
  toDate: range?.[1]?.format("YYYY-MM-DD"),
});

/**
 * Thanh lọc chung của Đối soát sao kê (Tiền ra, Tiền vào, Tra cứu): cùng thứ tự, cùng chữ, cùng
 * chỗ — Tìm · Tài khoản · Ngày · (lọc riêng của màn) · Làm mới. Đổi là lọc ngay, không có nút
 * "Áp dụng"; ô tìm tự lọc khi ngừng gõ.
 */
export function BankFilterBar({
  keyword,
  onKeyword,
  accounts,
  bankAccountId,
  onBankAccount,
  range,
  onRange,
  extra,
  status,
  loading,
  onRefresh,
}: {
  keyword: string;
  onKeyword: (value: string) => void;
  accounts: any[];
  bankAccountId?: string;
  onBankAccount: (value?: string) => void;
  range: DateRange;
  onRange: (value: DateRange) => void;
  /** Lọc riêng của màn, đứng sau ô ngày. */
  extra?: React.ReactNode;
  /** Chữ trạng thái nhỏ trước nút làm mới (vd. "Đang nhận diện…"). */
  status?: React.ReactNode;
  loading?: boolean;
  onRefresh: () => void;
}) {
  const [draft, setDraft] = useState(keyword);
  useEffect(() => { if (!keyword) setDraft(""); }, [keyword]);
  useEffect(() => {
    const next = draft.trim();
    if (next === keyword) return;
    const timer = window.setTimeout(() => onKeyword(next), 350);
    return () => window.clearTimeout(timer);
  }, [draft, keyword, onKeyword]);

  const presets = useMemo(() => [
    { label: "Hôm nay", value: [dayjs().startOf("day"), dayjs().endOf("day")] as [Dayjs, Dayjs] },
    { label: "7 ngày qua", value: [dayjs().subtract(6, "day").startOf("day"), dayjs().endOf("day")] as [Dayjs, Dayjs] },
    { label: "Tháng này", value: [dayjs().startOf("month"), dayjs().endOf("day")] as [Dayjs, Dayjs] },
    { label: "Tháng trước", value: [dayjs().subtract(1, "month").startOf("month"), dayjs().subtract(1, "month").endOf("month")] as [Dayjs, Dayjs] },
  ], []);

  return (
    <div className="bank-filter-bar">
      <Input
        size="small"
        allowClear
        className="bank-filter-bar-search"
        prefix={<SearchOutlined />}
        placeholder="Tìm nội dung, đối tác, số TK, mã GD"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onPressEnter={() => onKeyword(draft.trim())}
      />
      <Select
        size="small"
        allowClear
        showSearch
        optionFilterProp="label"
        placeholder="Tất cả tài khoản"
        style={{ width: 190 }}
        popupMatchSelectWidth={false}
        value={bankAccountId}
        onChange={(value) => onBankAccount(value)}
        options={accounts.map((item) => ({ value: item.id, label: `${accountText(item)}${item.accountName ? ` — ${item.accountName}` : ""}` }))}
      />
      <RangePicker
        size="small"
        format="DD/MM/YYYY"
        placeholder={["Từ ngày", "Đến ngày"]}
        style={{ width: 224 }}
        presets={presets}
        value={range}
        onChange={(value) => onRange(value?.[0] && value?.[1] ? [value[0], value[1]] : null)}
      />
      {extra}
      <div className="bank-filter-bar-end">
        {status}
        <RefreshButton loading={loading} onClick={onRefresh} />
      </div>
    </div>
  );
}
