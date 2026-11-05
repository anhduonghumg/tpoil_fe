import { useMemo, useState } from "react";
import { Alert, Button, Modal, Progress, Space, Tabs, Tag, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import { EditOutlined, PlusOutlined, StopOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { PageHeader } from "../../../shared/ui/PageHeader";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { MobileList, MobileListItem, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { QUOTA_PERIOD_LABEL, useCloseSalesQuota, useSalesQuotas, type SalesQuota } from "../salesQuota";
import { QuotaSetupDrawer } from "../ui/QuotaSetupDrawer";
import "../../../shared/ui/page-shell.css";
import "../../../shared/ui/data-grid.css";

const qty = (value?: string | number | null) =>
  new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(Number(value ?? 0));
const dateTime = (value?: string | null) => (value ? dayjs(value).format("DD/MM/YYYY HH:mm") : "—");

const STATE_TAG: Record<SalesQuota["state"], { label: string; color: string }> = {
  ACTIVE: { label: "Đang áp dụng", color: "red" },
  UPCOMING: { label: "Sắp áp dụng", color: "gold" },
  ENDED: { label: "Đã kết thúc", color: "default" },
};

function usage(row: SalesQuota) {
  const quota = Number(row.quotaQty);
  const used = Number(row.usedQty);
  const percent = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 100;
  return { quota, used, percent, status: percent >= 100 ? ("exception" as const) : percent >= 80 ? ("active" as const) : ("normal" as const) };
}

/** Bán hàng / Hạn mức bán — công cụ lúc khan hàng. */
export default function SalesQuotasPage() {
  const isMobile = useIsMobile();
  const { can } = useCan();
  const canManage = can(PERMS.SALES_QUOTA_MANAGE);
  const [tab, setTab] = useState<"OPEN" | "ENDED">("OPEN");
  const query = useSalesQuotas(tab === "ENDED" ? "ENDED" : undefined);
  const close = useCloseSalesQuota();
  const [setupOpen, setSetupOpen] = useState(false);
  const rows = useMemo(() => query.data?.items ?? [], [query.data]);
  const activeCount = rows.filter((row) => row.state === "ACTIVE").length;

  const confirmClose = (row: SalesQuota) =>
    Modal.confirm({
      title: `Kết thúc hạn mức ${row.product.name}?`,
      content: "Hết khan hàng: đơn mới của mặt hàng này không bị giới hạn nữa.",
      okText: "Kết thúc",
      cancelText: "Đóng",
      okButtonProps: { danger: true },
      onOk: () => close.mutateAsync(row.id),
    });

  const actions = (row: SalesQuota) =>
    canManage && row.state !== "ENDED" ? (
      <Space size={4}>
        <Tooltip title="Sửa trong bảng đặt hạn mức">
          <Button size="small" type="text" icon={<EditOutlined />} onClick={() => setSetupOpen(true)} />
        </Tooltip>
        <Tooltip title="Kết thúc hạn mức">
          <Button size="small" type="text" danger icon={<StopOutlined />} onClick={() => confirmClose(row)} />
        </Tooltip>
      </Space>
    ) : null;

  const columns: ColumnsType<SalesQuota> = [
    {
      title: "Mặt hàng",
      key: "product",
      width: 200,
      // Ghi chú đi kèm mặt hàng (rê chuột xem đủ) thay cho một cột riêng, để bảng không phải cuộn ngang.
      render: (_, row) => (
        <div className="data-grid-stack">
          <span className="data-grid-strong data-grid-clip">{row.product.name}</span>
          <Tooltip title={row.note || undefined}>
            <span className="data-grid-sub data-grid-clip">{row.note ? `${row.product.code} · ${row.note}` : row.product.code}</span>
          </Tooltip>
        </div>
      ),
    },
    {
      title: "Kiểu",
      key: "period",
      width: 90,
      render: (_, row) => <Tag color={row.period === "DAILY" ? "purple" : "blue"}>{QUOTA_PERIOD_LABEL[row.period]}</Tag>,
    },
    { title: "Hạn mức", key: "quota", width: 110, align: "right", render: (_, row) => <span className="data-grid-num">{qty(row.quotaQty)}</span> },
    {
      title: <Tooltip title="Đơn lẻ + đơn lô đã duyệt trong đợt (hoặc trong ngày với hạn mức mỗi ngày)">Đã bán</Tooltip>,
      key: "used",
      width: 170,
      render: (_, row) => {
        const u = usage(row);
        return (
          <div className="data-grid-stack">
            <span className="data-grid-num">{qty(row.usedQty)}</span>
            <Progress percent={u.percent} size="small" status={u.status} showInfo={false} />
          </div>
        );
      },
    },
    {
      title: "Còn được bán",
      key: "remaining",
      width: 120,
      align: "right",
      render: (_, row) => <strong className="data-grid-num">{qty(row.remainingQty)}</strong>,
    },
    {
      title: "Hiệu lực",
      key: "window",
      width: 190,
      render: (_, row) => (
        <div className="data-grid-stack">
          <span>Từ {dateTime(row.startsAt)}</span>
          <span className="data-grid-sub">
            {row.closedAt ? `Kết thúc ${dateTime(row.closedAt)}` : row.endsAt ? `Đến ${dateTime(row.endsAt)}` : "Tới khi bấm kết thúc"}
          </span>
        </div>
      ),
    },
    {
      title: "Trạng thái",
      key: "state",
      width: 110,
      render: (_, row) => <Tag color={STATE_TAG[row.state].color}>{STATE_TAG[row.state].label}</Tag>,
    },
    ...(canManage ? [{ title: "", key: "actions", width: 72, render: (_: unknown, row: SalesQuota) => actions(row) }] : []),
  ];

  return (
    <div className="page-shell">
      <PageHeader
        title="Bán hàng / Hạn mức bán"
        subtitle={activeCount ? `${activeCount} mặt hàng đang bị giới hạn` : "Không có mặt hàng nào đang bị giới hạn"}
        actions={
          <Space size={6}>
            {canManage ? (
              <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setSetupOpen(true)}>
                Đặt hạn mức
              </Button>
            ) : null}
            <RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} />
          </Space>
        }
      />
      <Tabs
        size="small"
        activeKey={tab}
        onChange={(key) => setTab(key as "OPEN" | "ENDED")}
        items={[
          { key: "OPEN", label: "Đang & sắp áp dụng" },
          { key: "ENDED", label: "Đã kết thúc" },
        ]}
      />
      {query.isError ? <Alert type="error" showIcon style={{ marginBottom: 8 }} message="Không tải được hạn mức bán" /> : null}
      {isMobile ? (
        <MobileList>
          {rows.map((row) => (
            <MobileListItem
              key={row.id}
              title={row.product.name}
              status={<Tag color={STATE_TAG[row.state].color}>{STATE_TAG[row.state].label}</Tag>}
              description={
                <>
                  <span>{QUOTA_PERIOD_LABEL[row.period]}</span>
                  <span>{row.endsAt ? `Đến ${dateTime(row.endsAt)}` : "Tới khi bấm kết thúc"}</span>
                </>
              }
              moreLabel={`Thao tác hạn mức ${row.product.name}`}
              detailsTitle={row.product.name}
              details={actions(row)}
            >
              <MobileListValues
                items={[
                  { label: "Hạn mức", value: qty(row.quotaQty) },
                  { label: "Đã bán", value: qty(row.usedQty) },
                  { label: "Còn được bán", value: <strong>{qty(row.remainingQty)}</strong> },
                ]}
              />
            </MobileListItem>
          ))}
        </MobileList>
      ) : (
        <CommonTable<SalesQuota>
          tableKey="sales-quotas"
          rowKey="id"
          loading={query.isPending}
          columns={columns}
          dataSource={rows}
          pagination={false}
          locale={{
            emptyText:
              tab === "OPEN"
                ? "Chưa có hạn mức nào. Lúc khan hàng, bấm \"Đặt hạn mức\" để khóa lượng bán ra cho các mặt hàng một lần."
                : "Chưa có hạn mức nào đã kết thúc",
          }}
        />
      )}
      <QuotaSetupDrawer open={setupOpen} onClose={() => setSetupOpen(false)} />
    </div>
  );
}
