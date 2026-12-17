import { PaymentReliability } from "../ui/PaymentReliability";
import React, { useState } from "react";
import { Alert, Button, Empty, Skeleton, Tabs, Tag } from "antd";
import { UserSwitchOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { RefreshButton } from "../../../shared/ui/TableFilter";
import { MobileListToolbar } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { extractApiError } from "../../../shared/lib/httpError";
import "../../../shared/ui/page-shell.css";
import "./customer-360.css";
import { useCustomer360 } from "./api";
import { dayText, numberText, shortMoney, uomText } from "./format";
import { ActivitySection, BuyingSection, DebtSection, InProgressSection, ProfileSection, ProfitSection } from "./sections";
import { FUTURE, PAST, TimelineStrip } from "./TimelineStrip";
import type { Customer360 } from "./types";

const JUMPS = [
  { week: -PAST, label: "1 năm trước" },
  { week: -26, label: "6 tháng trước" },
  { week: 0, label: "Hôm nay" },
  { week: 13, label: "3 tháng tới" },
  { week: FUTURE, label: "6 tháng tới" },
];

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  Active: { label: "Đang hoạt động", color: "green" },
  Inactive: { label: "Ngừng hoạt động", color: "default" },
  Blacklisted: { label: "Danh sách đen", color: "red" },
};

type Figure = { label: string; value: string; note: string; hot?: boolean };

/** Chỉ số tại thời điểm đang xem: quá khứ dựng lại từ sổ, tương lai lấy dự báo (không có thì nói rõ). */
function figuresAt(data: Customer360, week: number): Figure[] {
  const { weeks, forecast, buying, debt, inProgress } = data;
  const unit = uomText(buying.uom);
  const qtyOf = (value: number) => (value > 0 ? forecast.volume.weeks[value - 1]?.qty ?? null : weeks[value + PAST]?.qty ?? null);
  const four = [week - 3, week - 2, week - 1, week].map(qtyOf);
  const monthQty = four.some((value) => value == null) ? null : four.reduce((sum: number, value) => sum + value!, 0);
  const figures: Figure[] = [];

  if (debt) {
    const past = week <= 0 ? weeks[week + PAST] : null;
    const future = week > 0 && forecast.debt?.ok ? forecast.debt.weeks[week - 1] : null;
    const amount = past ? past.debt : future?.debt ?? null;
    const limit = past ? (week === 0 ? debt.limit : past.limit) : debt.limit;
    const used = week === 0 ? debt.exposure : amount;
    figures.push({
      label: "Công nợ",
      value: shortMoney(amount),
      note: week > 0 ? (future ? `từ ${shortMoney(future.low)} đến ${shortMoney(future.high)}` : "chưa dự báo được") : "đã ra hóa đơn",
      hot: limit != null && amount != null && amount > limit,
    });
    figures.push(
      week > 0
        ? { label: "Quá hạn", value: "—", note: "không dự báo" }
        : { label: "Quá hạn", value: shortMoney(past?.overdue), note: (past?.overdue ?? 0) <= 1 ? "không có" : week === 0 ? "cần thu ngay" : "tại ngày đó", hot: (past?.overdue ?? 0) > 1 },
    );
    figures.push({
      label: "Dùng hạn mức",
      value: limit && used != null ? `${numberText((used / limit) * 100)}%` : "—",
      note: limit == null ? "chưa đặt hạn mức" : week === 0 ? `của ${shortMoney(limit)}, gồm đơn chưa hóa đơn` : `của ${shortMoney(limit)}, chỉ nợ hóa đơn`,
      hot: Boolean(limit && used != null && used > limit * 0.9),
    });
    const days = week <= 0 ? past?.payDays ?? null : null;
    figures.push({
      label: "Trả sau",
      value: days == null ? "—" : `${numberText(days)} ngày`,
      note: week > 0 ? "giả định giữ nguyên" : days == null ? "chưa đủ lần trả" : "bình quân 90 ngày",
    });
  }
  figures.push({
    label: "Mua 4 tuần",
    value: monthQty == null ? "—" : `${numberText(monthQty)} ${unit}`,
    note: week > 0 ? (forecast.volume.ok ? "dự báo" : "chưa dự báo được") : monthQty == null ? "chưa mua đủ 4 tuần" : "tính tới ngày xem",
  });
  figures.push(
    week === 0
      ? { label: "Hàng lô còn gửi", value: `${numberText(inProgress.lotTotal)} ${unit}`, note: `${inProgress.lots.length} dòng chưa rút hết` }
      : { label: "Hàng lô còn gửi", value: "—", note: "chỉ có số hôm nay" },
  );
  return figures;
}

function whenText(data: Customer360, week: number, day: string) {
  const near = data.events.filter((event) => Math.abs(dayjs(event.day).diff(dayjs(day), "day")) <= 4).slice(0, 2).map((event) => event.title);
  const kind = week === 0 ? "Hôm nay" : week < 0 ? `${-week} tuần trước` : `${week} tuần nữa, số dự báo`;
  return [kind, ...near].join(" · ");
}

function Overview({ data, week, onWeekChange }: { data: Customer360; week: number; onWeekChange: (week: number) => void }) {
  const { customer, forecast, debt, contracts } = data;
  const day = dayjs(data.today).add(week * 7, "day").format("YYYY-MM-DD");
  const status = STATUS_LABELS[customer.status] ?? { label: customer.status, color: "default" };
  return (
    <section className="c360-top">
      <div className="c360-who">
        <div>
          <strong>{`${customer.code} · ${customer.name}`}</strong>
          <Tag color={status.color} style={{ margin: 0 }}>{status.label}</Tag>
          {customer.merchantRole ? <Tag style={{ margin: 0 }}>{customer.merchantRole}</Tag> : null}
        </div>
        <div>
          <span>{`Sale: ${customer.owners.sales?.fullName ?? "chưa gán"}`}</span>
          <span>{`Kế toán: ${customer.owners.accounting?.fullName ?? "chưa gán"}`}</span>
          {customer.contactPhone ? <a href={`tel:${customer.contactPhone}`}>{customer.contactPhone}</a> : null}
          <span>{contracts.tradingUntil ? `Hợp đồng đến ${dayText(contracts.tradingUntil)}` : "Không có hợp đồng mua bán"}</span>
        </div>
      </div>
      <h1 className="c360-headline">{data.headline.text}</h1>
      <div className="c360-when">
        <div className="c360-when-text" aria-live="polite">
          <strong>{dayText(day)}</strong>
          {whenText(data, week, day)}
        </div>
        <div className="c360-jump">
          {JUMPS.map((jump) => (
            <Button key={jump.week} size="small" aria-pressed={week === jump.week} onClick={() => onWeekChange(jump.week)}>{jump.label}</Button>
          ))}
        </div>
      </div>
      <dl className="c360-figs">
        {figuresAt(data, week).map((figure) => (
          <div key={figure.label} className={figure.hot ? "is-hot" : undefined}>
            <dt>{figure.label}</dt>
            <dd>{figure.value}<small>{figure.note}</small></dd>
          </div>
        ))}
      </dl>
      {forecast.debt?.ok && debt?.limit != null && week > 0 && forecast.debt.crossDay ? (
        <div className="c360-when-text">{`Giữ nguyên nhịp mua và trả thì khoảng ${dayText(forecast.debt.crossDay)} vượt hạn mức.`}</div>
      ) : null}
    </section>
  );
}

function ThreeColumns({ data }: { data: Customer360 }) {
  const { attention, insights, forecast, debt } = data;
  const last = forecast.volume.weeks[forecast.volume.weeks.length - 1];
  const lastDebt = forecast.debt?.weeks[forecast.debt.weeks.length - 1];
  const unit = uomText(data.buying.uom);
  const text = (title: string, path: string | null) => (path ? <Link to={path}>{title}</Link> : title);
  return (
    <div className="c360-three">
      <section className="c360-block">
        <h2>Cần chú ý ngay</h2>
        {attention.length ? (
          <ul className="c360-list">
            {attention.map((row) => (
              <li key={row.code} className={row.level === "HIGH" ? "is-high" : undefined}>
                <b>{text(row.title, row.path)}</b>
                <p>{row.detail}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="c360-empty">Không có việc bất thường.</p>
        )}
      </section>
      <section className="c360-block">
        <h2>Quá khứ cho thấy</h2>
        {insights.length ? (
          <ul className="c360-list">
            {insights.map((row) => (
              <li key={row.code} className={row.tone === "BAD" ? "is-bad" : row.tone === "GOOD" ? "is-good" : undefined}>
                <b>{row.title}</b>
                <p>{row.detail}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="c360-empty">Không có thay đổi đáng kể, hoặc chưa đủ dữ liệu để so.</p>
        )}
      </section>
      <section className="c360-block">
        <h2>Sắp tới ra sao</h2>
        <ul className="c360-list">
          <li>
            <b>{forecast.volume.ok && last ? `Sáu tháng nữa mua khoảng ${numberText(last.qty)} ${unit} mỗi tuần` : "Chưa dự báo được sản lượng"}</b>
            <p>{forecast.volume.ok && last ? `Dao động từ ${numberText(last.low)} đến ${numberText(last.high)}. Chưa tính mùa vụ như Tết.` : forecast.volume.reason}</p>
          </li>
          {forecast.debt ? (
            <li className={forecast.debt.crossWeek != null ? "is-bad" : undefined}>
              <b>
                {!forecast.debt.ok
                  ? "Chưa dự báo được công nợ"
                  : forecast.debt.crossWeek === 0
                    ? "Đang vượt hạn mức"
                    : forecast.debt.crossDay
                      ? `Vượt hạn mức khoảng ${dayText(forecast.debt.crossDay)}`
                      : `Sáu tháng nữa nợ khoảng ${shortMoney(lastDebt?.debt)}`}
              </b>
              <p>{forecast.debt.ok && lastDebt ? `Cuối kỳ từ ${shortMoney(lastDebt.low)} đến ${shortMoney(lastDebt.high)} nếu giữ nguyên nhịp mua và trả.` : forecast.debt.reason}</p>
            </li>
          ) : null}
          {debt?.upcoming.slice(0, 5).map((row, index) => (
            <li key={index}>
              <b>{`${dayText(row.day)}: ${shortMoney(row.amount)}`}</b>
              <p>{row.salesOrderId ? <Link to={`/sales/orders/${row.salesOrderId}`}>{row.label}</Link> : row.label}{row.invoiced ? "" : ", chưa xuất hóa đơn"}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Phần thân theo một khách: đổi khách là dựng lại từ đầu (key), thời điểm xem về hôm nay. */
function Body({ data }: { data: Customer360 }) {
  const [week, setWeek] = useState(0);
  return (
    <>
      <Overview data={data} week={week} onWeekChange={setWeek} />
      <section className="c360-block">
        <TimelineStrip data={data} week={week} onWeekChange={setWeek} />
      </section>
      <ThreeColumns data={data} />
      <section className="c360-block">
        <Tabs
          size="small"
          items={[
            { key: "buying", label: "Mua hàng", children: <BuyingSection data={data} /> },
            ...(data.access.debt ? [{ key: "debt", label: "Nợ và trả tiền", children: <><PaymentReliability customerId={data.customer.id} /><DebtSection data={data} /></> }] : []),
            { key: "profit", label: "Lãi lỗ", children: <ProfitSection customerId={data.customer.id} uom={data.buying.uom} /> },
            { key: "progress", label: `Đang dở (${data.inProgress.orderCount + data.inProgress.lots.length})`, children: <InProgressSection data={data} /> },
            { key: "profile", label: "Hồ sơ", children: <ProfileSection data={data} /> },
            { key: "activity", label: "Nhật ký 90 ngày", children: <ActivitySection data={data} /> },
          ]}
        />
      </section>
    </>
  );
}

/** Khách hàng 360°: giám đốc và quản lý sale nắm hiện tại, quá khứ và dự báo của một khách. */
export default function Customer360Page() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const mobile = useIsMobile();
  const [tool, setTool] = useState<string | null>(null);
  const query = useCustomer360(id);
  const data = query.data;

  const picker = (
    <PartySelect
      partyRole="CUSTOMER"
      size="small"
      displayMode="code"
      optionDisplayMode="full"
      aria-label="Chọn khách hàng"
      placeholder="Chọn khách hàng"
      style={{ width: mobile ? "100%" : 260 }}
      value={id}
      fallbackLabel={data?.customer.code}
      onChange={(value) => {
        setTool(null);
        navigate(value ? `/sales/customer-360/${value}` : "/sales/customer-360");
      }}
    />
  );
  const refresh = <RefreshButton loading={query.isFetching} onClick={() => void query.refetch()} />;

  return (
    <div className="page-shell c360">
      {mobile ? null : (
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {picker}
          {id ? refresh : null}
        </div>
      )}
      {query.isError ? (
        <Alert
          type={data ? "warning" : "error"}
          showIcon
          message={data ? "Chưa làm mới được; đang hiển thị dữ liệu lần trước." : "Không tải được thông tin khách hàng."}
          description={data ? undefined : extractApiError(query.error).message}
          action={<Button size="small" loading={query.isFetching} onClick={() => void query.refetch()}>Thử lại</Button>}
        />
      ) : null}
      {!id ? (
        <div className="c360-block">
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chọn một khách để xem hiện tại, quá khứ và dự báo." />
        </div>
      ) : query.isPending ? (
        <Skeleton active paragraph={{ rows: 12 }} />
      ) : data ? (
        <Body key={data.customer.id} data={data} />
      ) : null}
      {mobile ? (
        <MobileListToolbar
          openTool={tool}
          onToolChange={setTool}
          tools={[{ key: "customer", label: "Chọn khách hàng", icon: <UserSwitchOutlined />, content: picker }]}
          actions={id ? refresh : undefined}
          summary={data?.customer.code ?? "Chưa chọn khách"}
        />
      ) : null}
    </div>
  );
}
