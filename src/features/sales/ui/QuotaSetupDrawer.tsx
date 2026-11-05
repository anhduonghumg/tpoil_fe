import { useEffect, useMemo, useState } from "react";
import { Alert, Button, DatePicker, Drawer, Input, InputNumber, Segmented, Skeleton, Space, Table, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { ThunderboltOutlined } from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import { useIsMobile } from "../../../shared/ui/mobile";
import { QUOTA_PERIOD_LABEL, useBulkApplySalesQuotas, useSalesQuotaSetup, type SalesQuotaPeriod, type SalesQuotaSetupItem } from "../salesQuota";
import { formatQty } from "./labels";
import "../../../shared/ui/data-grid.css";

type StartMode = "NOW" | "AT";
type EndMode = "OPEN" | "TODAY" | "D3" | "D7" | "AT";

const END_OPTIONS: Array<{ value: EndMode; label: string }> = [
  { value: "OPEN", label: "Tới khi tắt" },
  { value: "TODAY", label: "Hết hôm nay" },
  { value: "D3", label: "3 ngày" },
  { value: "D7", label: "7 ngày" },
  { value: "AT", label: "Chọn ngày" },
];

const thousands = (value?: number | string | null) =>
  value === undefined || value === null || value === "" ? "" : `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const parseThousands = (value?: string) => {
  const digits = (value ?? "").replace(/\./g, "");
  return digits === "" ? (null as unknown as number) : Number(digits);
};

function resolveEnd(mode: EndMode, start: Dayjs, at: Dayjs | null) {
  if (mode === "OPEN") return null;
  if (mode === "TODAY") return dayjs().endOf("day");
  if (mode === "D3") return start.add(3, "day");
  if (mode === "D7") return start.add(7, "day");
  return at;
}

/**
 * Đặt hạn mức bán cho mọi mặt hàng một lần (lúc khan hàng): chọn kiểu + thời gian chung, rồi điền
 * lượng cho từng mặt hàng — có thể điền nhanh theo % tồn được bán. Ô trống = không giới hạn; xóa
 * lượng của mặt hàng đang bị giới hạn = bỏ giới hạn mặt hàng đó.
 */
export function QuotaSetupDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const isMobile = useIsMobile();
  const setup = useSalesQuotaSetup(open);
  const apply = useBulkApplySalesQuotas();
  const items = useMemo(() => setup.data?.items ?? [], [setup.data]);

  const [period, setPeriod] = useState<SalesQuotaPeriod>("CAMPAIGN");
  const [startMode, setStartMode] = useState<StartMode>("NOW");
  const [startAt, setStartAt] = useState<Dayjs | null>(null);
  const [endMode, setEndMode] = useState<EndMode>("OPEN");
  const [endAt, setEndAt] = useState<Dayjs | null>(null);
  const [note, setNote] = useState("");
  const [percent, setPercent] = useState<number | null>(50);
  const [draft, setDraft] = useState<Record<string, number | null>>({});

  // Mở bảng: nạp hạn mức đang áp dụng để sửa tiếp, không phải gõ lại.
  useEffect(() => {
    if (!open || !setup.data) return;
    const current = setup.data.items.filter((item) => item.current);
    setDraft(Object.fromEntries(setup.data.items.map((item) => [item.product.id, item.current ? Number(item.current.quotaQty) : null])));
    setPeriod(current[0]?.current?.period ?? "CAMPAIGN");
    const firstEnd = current.find((item) => item.current?.endsAt)?.current?.endsAt;
    setEndMode(firstEnd ? "AT" : "OPEN");
    setEndAt(firstEnd ? dayjs(firstEnd) : null);
    setStartMode("NOW");
    setStartAt(null);
    setNote("");
  }, [open, setup.data]);

  const start = startMode === "AT" && startAt ? startAt : dayjs();
  const end = resolveEnd(endMode, start, endAt);
  const limited = items.filter((item) => draft[item.product.id] != null);
  const removed = items.filter((item) => item.current && draft[item.product.id] == null);
  const endInvalid = Boolean(end && !end.isAfter(start));
  const nothing = !limited.length && !removed.length;

  const fillByPercent = () => {
    if (percent == null) return;
    setDraft((current) => ({
      ...current,
      ...Object.fromEntries(
        items
          .filter((item) => Number(item.sellableQty) > 0)
          .map((item) => [item.product.id, Math.floor((Number(item.sellableQty) * percent) / 100 / 1000) * 1000]),
      ),
    }));
  };

  const submit = async () => {
    try {
      await apply.mutateAsync({
        period,
        startsAt: startMode === "AT" && startAt ? startAt.toISOString() : undefined,
        endsAt: end ? end.toISOString() : null,
        note: note.trim() || undefined,
        items: [
          ...limited.map((item) => ({ productId: item.product.id, quotaQty: draft[item.product.id] as number })),
          ...removed.map((item) => ({ productId: item.product.id, quotaQty: null })),
        ],
      });
      onClose();
    } catch {
      // Lỗi đã được báo ở hook.
    }
  };

  const columns: ColumnsType<SalesQuotaSetupItem> = [
    {
      title: "Mặt hàng",
      key: "product",
      render: (_, item) => (
        <div className="data-grid-stack">
          <span className="data-grid-strong data-grid-clip">{item.product.name}</span>
          <span className="data-grid-sub">{item.product.code}</span>
        </div>
      ),
    },
    {
      title: <Tooltip title="Tồn được bán của công ty lúc này (khả dụng + chờ mở xuất)">Tồn được bán</Tooltip>,
      key: "sellable",
      width: 120,
      align: "right",
      render: (_, item) => <span className="data-grid-num">{formatQty(item.sellableQty)}</span>,
    },
    {
      title: "Đang áp dụng",
      key: "current",
      width: 150,
      render: (_, item) =>
        item.current ? (
          <div className="data-grid-stack">
            <span className="data-grid-num">
              {formatQty(item.current.quotaQty)} <span className="data-grid-sub">{QUOTA_PERIOD_LABEL[item.current.period].toLowerCase()}</span>
            </span>
            <span className="data-grid-sub">đã bán {formatQty(item.current.usedQty)}</span>
          </div>
        ) : (
          <span className="data-grid-sub">Không giới hạn</span>
        ),
    },
    {
      title: period === "DAILY" ? "Mỗi ngày tối đa" : "Cả đợt tối đa",
      key: "qty",
      width: 170,
      render: (_, item) => (
        <InputNumber<number>
          size="small"
          min={0}
          controls={false}
          style={{ width: "100%" }}
          placeholder="Không giới hạn"
          value={draft[item.product.id] ?? null}
          formatter={thousands}
          parser={parseThousands}
          addonAfter="lít"
          onChange={(value) => setDraft((current) => ({ ...current, [item.product.id]: value ?? null }))}
        />
      ),
    },
  ];

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={isMobile ? "100%" : 760}
      title="Đặt hạn mức bán"
      destroyOnHidden
      footer={
        <Space style={{ width: "100%", justifyContent: "space-between" }} wrap>
          <Typography.Text type="secondary">
            {limited.length ? `Giới hạn ${limited.length} mặt hàng` : "Chưa giới hạn mặt hàng nào"}
            {removed.length ? ` · bỏ giới hạn ${removed.length}` : ""}
          </Typography.Text>
          <Space>
            <Button onClick={onClose}>Đóng</Button>
            <Button type="primary" loading={apply.isPending} disabled={nothing || endInvalid} onClick={submit}>
              Áp dụng
            </Button>
          </Space>
        </Space>
      }
    >
      {setup.isPending ? (
        <Skeleton active />
      ) : (
        <Space direction="vertical" size={14} style={{ width: "100%" }}>
          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "120px 1fr", gap: "10px 12px", alignItems: "center" }}>
            <Typography.Text type="secondary">Kiểu</Typography.Text>
            <Segmented<SalesQuotaPeriod>
              value={period}
              onChange={setPeriod}
              options={[
                { value: "CAMPAIGN", label: "Cả đợt" },
                { value: "DAILY", label: "Mỗi ngày (tính lại từ 0 giờ)" },
              ]}
            />
            <Typography.Text type="secondary">Bắt đầu</Typography.Text>
            <Space wrap size={8}>
              <Segmented<StartMode>
                value={startMode}
                onChange={setStartMode}
                options={[
                  { value: "NOW", label: "Ngay bây giờ" },
                  { value: "AT", label: "Hẹn giờ" },
                ]}
              />
              {startMode === "AT" ? (
                <DatePicker
                  size="small"
                  showTime={{ format: "HH:mm" }}
                  format="DD/MM/YYYY HH:mm"
                  value={startAt}
                  onChange={setStartAt}
                  disabledDate={(day) => day.isBefore(dayjs(), "day")}
                />
              ) : null}
            </Space>
            <Typography.Text type="secondary">Kết thúc</Typography.Text>
            <Space wrap size={8}>
              <Segmented<EndMode> value={endMode} onChange={setEndMode} options={END_OPTIONS} />
              {endMode === "AT" ? (
                <DatePicker
                  size="small"
                  showTime={{ format: "HH:mm" }}
                  format="DD/MM/YYYY HH:mm"
                  value={endAt}
                  onChange={setEndAt}
                  disabledDate={(day) => day.isBefore(dayjs(), "day")}
                />
              ) : end ? (
                <Typography.Text type="secondary">đến {end.format("DD/MM/YYYY HH:mm")}</Typography.Text>
              ) : null}
            </Space>
          </div>

          {endInvalid ? <Alert type="error" showIcon message="Thời điểm kết thúc phải sau thời điểm bắt đầu." /> : null}

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Typography.Text strong style={{ marginRight: "auto" }}>
              Lượng cho từng mặt hàng
            </Typography.Text>
            <span className="data-grid-sub">Điền nhanh</span>
            <InputNumber<number>
              size="small"
              min={1}
              max={100}
              value={percent}
              onChange={setPercent}
              addonAfter="% tồn được bán"
              style={{ width: 170 }}
            />
            <Button size="small" icon={<ThunderboltOutlined />} onClick={fillByPercent} disabled={percent == null}>
              Điền
            </Button>
            <Button size="small" onClick={() => setDraft({})}>
              Xóa hết
            </Button>
          </div>

          <Table<SalesQuotaSetupItem>
            className="data-grid"
            size="small"
            rowKey={(item) => item.product.id}
            pagination={false}
            columns={columns}
            dataSource={items}
            scroll={{ x: 620 }}
          />

          <Input.TextArea
            rows={2}
            maxLength={500}
            placeholder="Ghi chú chung (lý do khan hàng, nhà máy giảm cấp…)"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Đơn lẻ và đơn lô tính vào hạn mức lúc được duyệt (đơn lô tính cả lô). Mặt hàng đang có hạn mức cùng kiểu thì
            chỉ đổi lượng và thời điểm kết thúc, phần đã bán giữ nguyên. Xóa trống lượng = bỏ giới hạn mặt hàng đó.
          </Typography.Text>
        </Space>
      )}
    </Drawer>
  );
}
