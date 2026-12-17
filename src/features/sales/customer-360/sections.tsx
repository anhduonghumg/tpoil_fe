import React from "react";
import { Alert, Button, Skeleton, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { Link } from "react-router-dom";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { MobileList, MobileListItem, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { formatMoney, formatQty, OrderKindTag, OrderStatusTag } from "../ui/labels";
import { useCustomer360Profit } from "./api";
import { dayText, numberText, percentText, shortMoney, uomText } from "./format";
import type { C360Lot, C360OpenItem, C360Order, C360Product, C360ProfitPeriod, Customer360 } from "./types";

export function Definition({ rows }: { rows: Array<[React.ReactNode, React.ReactNode]> }) {
  return (
    <dl className="c360-dl">
      {rows.map(([label, value], index) => (
        <div key={index}>
          <dt>{label}</dt>
          <dd>{value == null || value === "" ? "—" : value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ShareBars({ rows, unit, empty }: { rows: Array<{ key: string; label: string; value: number; share: number; color?: string }>; unit: (value: number) => string; empty: string }) {
  if (!rows.length) return <p className="c360-empty">{empty}</p>;
  return (
    <div>
      {rows.map((row) => (
        <div key={row.key} className="c360-bar-row">
          <span>{row.label}</span>
          <span>{`${unit(row.value)} (${numberText(row.share)}%)`}</span>
          <i style={{ "--w": `${Math.max(1, Math.min(100, row.share))}%`, ...(row.color ? { "--bar": row.color } : {}) } as React.CSSProperties} />
        </div>
      ))}
    </div>
  );
}

/** Bảng nhỏ không phân trang trên máy tính, danh sách phẳng trên điện thoại. */
function Records<T extends { id: string }>({ tableKey, rows, columns, mobileRow, empty }: { tableKey: string; rows: T[]; columns: ColumnsType<T>; mobileRow: (row: T) => React.ReactNode; empty: string }) {
  const mobile = useIsMobile();
  if (!rows.length) return <p className="c360-empty">{empty}</p>;
  if (mobile) return <MobileList>{rows.map(mobileRow)}</MobileList>;
  return <CommonTable<T> tableKey={tableKey} rowKey="id" size="small" bordered columns={columns} dataSource={rows} pagination={false} />;
}

const orderLink = (id: string, text: string) => <Link to={`/sales/orders/${id}`}>{text}</Link>;

function OrderRecords({ tableKey, rows, uom, empty }: { tableKey: string; rows: C360Order[]; uom: string; empty: string }) {
  return (
    <Records<C360Order>
      tableKey={tableKey}
      rows={rows}
      empty={empty}
      columns={[
        { title: "Số đơn", key: "orderNo", width: 150, render: (_, row) => orderLink(row.id, row.orderNo) },
        { title: "Ngày đặt", key: "orderDate", width: 105, render: (_, row) => dayText(row.orderDate) },
        { title: "Loại", key: "kind", width: 100, render: (_, row) => <OrderKindTag kind={row.kind} short /> },
        { title: "Mặt hàng", key: "products", width: 150, ellipsis: true, render: (_, row) => row.products.join(", ") },
        { title: "Số lượng", key: "qty", width: 110, align: "right", render: (_, row) => formatQty(row.qty) },
        { title: "Trạng thái", key: "status", width: 150, render: (_, row) => <OrderStatusTag status={row.status} /> },
      ]}
      mobileRow={(row) => (
        <MobileListItem key={row.id} title={orderLink(row.id, row.orderNo)} status={<OrderStatusTag status={row.status} />} description={<><span>{dayText(row.orderDate)}</span><span>{row.products.join(", ")}</span></>}>
          <MobileListValues items={[{ label: "Số lượng", value: `${formatQty(row.qty)} ${uomText(uom)}` }]} />
        </MobileListItem>
      )}
    />
  );
}

export function BuyingSection({ data }: { data: Customer360 }) {
  const { buying } = data;
  const unit = uomText(buying.uom);
  const qty = (value: number) => `${formatQty(value)} ${unit}`;
  return (
    <div className="c360-two">
      <section>
        <h3>Mua bao nhiêu</h3>
        <Definition
          rows={[
            ["90 ngày gần nhất", qty(buying.qty90)],
            ["So với 90 ngày trước đó", percentText(buying.change90)],
            ["So với cùng kỳ năm trước", percentText(buying.changeYear)],
            ["12 tháng", qty(buying.qty365)],
            ["Hàng trả lại 12 tháng", buying.returned365 ? qty(buying.returned365) : "Không có"],
            ["Nhịp đặt hàng", buying.rhythm.typicalGap == null ? "Chưa đủ lần đặt để biết" : `Thường ${buying.rhythm.typicalGap} ngày một lần`],
            ["Lần đặt gần nhất", buying.rhythm.lastDay ? `${dayText(buying.rhythm.lastDay)} (${buying.rhythm.silentDays} ngày trước)` : null],
          ]}
        />
        {buying.hasOtherUom ? <p className="c360-note">{`Chỉ cộng hàng tính theo ${unit}; khách còn mua hàng đơn vị khác.`}</p> : null}
      </section>
      <section>
        <h3>Hay lấy ở đâu, xe nào</h3>
        <ShareBars rows={buying.warehouses.map((row) => ({ key: row.id, label: row.name, value: row.qty, share: row.share }))} unit={qty} empty="Chưa có phiếu xuất trong 12 tháng." />
        {buying.vehicles.length ? <p className="c360-note">{`Xe hay lấy: ${buying.vehicles.map((row) => `${row.plate} (${row.trips} chuyến)`).join(", ")}`}</p> : null}
      </section>
      <section style={{ gridColumn: "1 / -1" }}>
        <h3>Mặt hàng 12 tháng và giá gần nhất</h3>
        <Records<C360Product>
          tableKey="customer-360:products"
          rows={buying.products}
          empty="Chưa có phiếu xuất trong 12 tháng."
          columns={[
            { title: "Mặt hàng", key: "product", width: 220, ellipsis: true, render: (_, row) => <><strong>{row.code}</strong> {row.name}</> },
            { title: "Sản lượng", key: "qty", width: 130, align: "right", render: (_, row) => formatQty(row.qty) },
            { title: "Tỷ trọng", key: "share", width: 90, align: "right", render: (_, row) => `${numberText(row.share)}%` },
            { title: "Đơn giá gần nhất", key: "price", width: 135, align: "right", render: (_, row) => (row.last ? formatMoney(row.last.unitPrice) : "—") },
            { title: "CK/đv gần nhất", key: "discount", width: 120, align: "right", render: (_, row) => (row.last ? formatMoney(row.last.discount) : "—") },
            { title: "Ngày đặt", key: "day", width: 105, render: (_, row) => dayText(row.last?.day) },
          ]}
          mobileRow={(row) => (
            <MobileListItem key={row.id} title={row.code} description={<><span>{row.name}</span><span>{`${numberText(row.share)}%`}</span></>}>
              <MobileListValues items={[{ label: "Sản lượng", value: qty(row.qty) }, { label: "Giá gần nhất", value: row.last ? formatMoney(row.last.unitPrice) : "—" }, { label: "CK/đv", value: row.last ? formatMoney(row.last.discount) : "—" }]} />
            </MobileListItem>
          )}
        />
      </section>
      <section style={{ gridColumn: "1 / -1" }}>
        <h3>10 đơn gần nhất</h3>
        <OrderRecords tableKey="customer-360:recent-orders" rows={buying.recentOrders} uom={buying.uom} empty="Chưa có đơn bán." />
      </section>
    </div>
  );
}

export function DebtSection({ data }: { data: Customer360 }) {
  const { debt } = data;
  if (!debt) return <p className="c360-empty">Bạn chưa có quyền xem công nợ phải thu.</p>;
  const agingTotal = debt.aging.notDue + debt.aging.d1to30 + debt.aging.d31to60 + debt.aging.over60;
  const aging = [
    { key: "notDue", label: "Trong hạn hoặc chưa có hạn", value: debt.aging.notDue, color: "#1f6fd6" },
    { key: "d1", label: "Quá 1–30 ngày", value: debt.aging.d1to30, color: "#f2a600" },
    { key: "d31", label: "Quá 31–60 ngày", value: debt.aging.d31to60, color: "#f47230" },
    { key: "d60", label: "Quá trên 60 ngày", value: debt.aging.over60, color: "#c9480c" },
  ].filter((row) => row.value > 0);
  const pay = (stats: typeof debt.pay.current) =>
    stats.days == null ? "Chưa có lần trả" : `${numberText(stats.days)} ngày${stats.lateDays == null ? "" : `, ${stats.lateDays > 0 ? "trễ" : "sớm"} hạn ${numberText(Math.abs(stats.lateDays))} ngày`}`;
  return (
    <div className="c360-two">
      <section>
        <h3>Nợ và hạn mức</h3>
        <Definition
          rows={[
            ["Đang nợ", `${formatMoney(debt.outstanding)} đ`],
            ["Quá hạn", `${formatMoney(debt.overdue)} đ`],
            ["Đã dùng hạn mức", `${formatMoney(debt.exposure)} đ`],
            ["Hạn mức", debt.limit == null ? "Chưa đặt" : `${formatMoney(debt.limit)} đ`],
            ["Trả sau, 90 ngày gần nhất", pay(debt.pay.current)],
            ["Trả sau, 90 ngày trước đó", pay(debt.pay.previous)],
            ...(debt.payable
              ? ([
                  ["Công ty nợ lại họ", `${formatMoney(debt.payable.outstanding)} đ`],
                  ["Bù trừ hai chiều", `${debt.payable.net >= 0 ? "Họ còn nợ" : "Công ty còn nợ"} ${formatMoney(Math.abs(debt.payable.net))} đ`],
                ] as Array<[string, string]>)
              : []),
          ]}
        />
        <p className="c360-note">Đã dùng hạn mức gồm nợ đã ra hóa đơn và đơn đã duyệt chưa xuất hóa đơn, cùng cách tính lúc duyệt đơn.</p>
      </section>
      <section>
        <h3>Tuổi nợ</h3>
        <ShareBars rows={aging.map((row) => ({ ...row, share: agingTotal ? (row.value / agingTotal) * 100 : 0 }))} unit={(value) => shortMoney(value)} empty="Không còn khoản nợ nào." />
        <h3 style={{ marginTop: 14 }}>Các lần trả gần nhất</h3>
        {debt.receipts.length ? (
          <Definition rows={debt.receipts.map((row) => [dayText(row.day), `${formatMoney(row.amount)} đ`])} />
        ) : (
          <p className="c360-empty">Chưa ghi nhận lần trả nào.</p>
        )}
      </section>
      <section style={{ gridColumn: "1 / -1" }}>
        <h3>{`Khoản chưa trả${debt.openItemCount > debt.openItems.length ? `, ${debt.openItems.length} trong ${debt.openItemCount}` : ""}`}</h3>
        <Records<C360OpenItem>
          tableKey="customer-360:open-items"
          rows={debt.openItems}
          empty="Không còn khoản nợ nào."
          columns={[
            { title: "Chứng từ", key: "document", width: 220, ellipsis: true, render: (_, row) => (row.salesOrderId ? orderLink(row.salesOrderId, row.documentNo) : row.documentNo) },
            { title: "Hạn thanh toán", key: "due", width: 120, render: (_, row) => dayText(row.dueDay) },
            { title: "Tình trạng", key: "overdue", width: 130, render: (_, row) => (row.overdueDays ? <Tag color="red">{`Quá ${row.overdueDays} ngày`}</Tag> : <Tag color="blue">Trong hạn</Tag>) },
            { title: "Còn phải thu", key: "outstanding", width: 150, align: "right", render: (_, row) => <strong>{formatMoney(row.outstanding)}</strong> },
          ]}
          mobileRow={(row) => (
            <MobileListItem key={row.id} title={row.salesOrderId ? orderLink(row.salesOrderId, row.documentNo) : row.documentNo} status={row.overdueDays ? <Tag color="red">{`Quá ${row.overdueDays} ngày`}</Tag> : <Tag color="blue">Trong hạn</Tag>} description={<span>{`Hạn ${dayText(row.dueDay)}`}</span>}>
              <MobileListValues items={[{ label: "Còn phải thu", value: `${formatMoney(row.outstanding)} đ` }]} />
            </MobileListItem>
          )}
        />
      </section>
    </div>
  );
}

function profitRows(period: C360ProfitPeriod, unit: string): Array<[string, React.ReactNode]> {
  return [
    ["Doanh thu chưa thuế", `${formatMoney(period.revenue)} đ`],
    ["Giá vốn", period.hasCost ? `${formatMoney(period.cost)} đ` : "Chưa có"],
    ["Lãi gộp", period.hasCost ? `${formatMoney(period.profit)} đ` : "Chưa tính được"],
    ["Biên lãi", period.hasCost && period.marginPercent != null ? `${numberText(period.marginPercent, 2)}%` : "—"],
    ["Lãi mất do khách nợ", period.lostInterest == null ? "Không có quyền xem" : `${formatMoney(period.lostInterest)} đ`],
    ["Lãi sau chi phí nợ", period.hasCost && period.netProfit != null ? <strong>{`${formatMoney(period.netProfit)} đ`}</strong> : "Chưa tính được"],
    [`Lãi gộp mỗi ${unit}`, period.hasCost && period.profitPerUnit != null ? `${numberText(period.profitPerUnit)} đ` : "—"],
    [`Lãi sau chi phí nợ mỗi ${unit}`, period.hasCost && period.netPerUnit != null ? <strong>{`${numberText(period.netPerUnit)} đ`}</strong> : "—"],
  ];
}

export function ProfitSection({ customerId, uom }: { customerId: string; uom: string }) {
  const query = useCustomer360Profit(customerId);
  const unit = uomText(uom);
  if (query.isPending) return <Skeleton active paragraph={{ rows: 6 }} />;
  if (!query.data) return <Alert type="error" showIcon message="Không tải được lãi lỗ." action={<Button size="small" onClick={() => void query.refetch()}>Thử lại</Button>} />;
  const { year, recent, company } = query.data;
  const warnings = [
    !year.hasCost && year.revenue > 0 ? "Hàng đã xuất chưa có giá vốn nên chưa tính được lãi." : null,
    year.provisionalOrders ? `${year.provisionalOrders} đơn đang dùng giá vốn tạm tính, lãi có thể đổi.` : null,
    year.noCostOrders ? `${year.noCostOrders} đơn chưa có giá vốn, lãi đang bị tính cao.` : null,
    year.missingRateDays ? `Có ${year.missingRateDays} ngày còn nợ mà chưa nhập lãi suất tiền gửi, lãi mất đang bị tính thấp.` : null,
    year.lossOrders ? `${year.lossOrders} đơn đang lỗ.` : null,
  ].filter(Boolean) as string[];
  const better = recent.hasCost && company.hasCost && recent.netPerUnit != null && company.netPerUnit != null ? recent.netPerUnit - company.netPerUnit : null;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      {warnings.length ? <Alert type="warning" showIcon message={warnings.join(" ")} /> : null}
      <div className="c360-two">
        <section>
          <h3>12 tháng qua</h3>
          <Definition rows={profitRows(year, unit)} />
        </section>
        <section>
          <h3>90 ngày, so với toàn công ty</h3>
          <Definition
            rows={[
              [`Khách này, lãi sau chi phí nợ mỗi ${unit}`, recent.hasCost && recent.netPerUnit != null ? <strong>{`${numberText(recent.netPerUnit)} đ`}</strong> : "Chưa tính được"],
              ["Bình quân công ty", company.hasCost && company.netPerUnit != null ? `${numberText(company.netPerUnit)} đ` : "Chưa tính được"],
              ["Chênh lệch", better == null ? "—" : `${better >= 0 ? "Cao" : "Thấp"} hơn ${numberText(Math.abs(better))} đ`],
              ["Tỷ trọng sản lượng", company.deliveredQty ? `${numberText((recent.deliveredQty / company.deliveredQty) * 100, 1)}%` : "—"],
              ["Tỷ trọng lãi gộp", recent.hasCost && company.hasCost && company.profit > 0 ? `${numberText((recent.profit / company.profit) * 100, 1)}%` : "—"],
            ]}
          />
          <p className="c360-note">Lãi lấy theo ngày xuất hàng, cùng cách tính với Báo cáo điều hành. Lãi mất do nợ tính theo lãi suất tiền gửi đã nhập.</p>
        </section>
      </div>
    </div>
  );
}

export function InProgressSection({ data }: { data: Customer360 }) {
  const { inProgress, buying } = data;
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <section>
        <h3>{`Đơn đang xử lý (${inProgress.orderCount})`}</h3>
        <OrderRecords tableKey="customer-360:open-orders" rows={inProgress.orders} uom={buying.uom} empty="Không có đơn đang dở." />
        {inProgress.orderCount > inProgress.orders.length ? <p className="c360-note">{`Đang hiện ${inProgress.orders.length} đơn mới nhất.`}</p> : null}
      </section>
      <section>
        <h3>Hàng lô còn gửi</h3>
        <Records<C360Lot>
          tableKey="customer-360:lots"
          rows={inProgress.lots}
          empty="Không còn hàng lô gửi lại."
          columns={[
            { title: "Đơn lô", key: "orderNo", width: 150, render: (_, row) => orderLink(row.salesOrderId, row.orderNo) },
            { title: "Ngày đặt", key: "orderDate", width: 105, render: (_, row) => dayText(row.orderDate) },
            { title: "Mặt hàng", key: "product", width: 110, dataIndex: "productCode" },
            { title: "Kho / khu vực", key: "place", width: 190, ellipsis: true, render: (_, row) => row.place ?? "—" },
            { title: "Tổng lô", key: "total", width: 115, align: "right", render: (_, row) => formatQty(row.total) },
            { title: "Chưa rút", key: "remaining", width: 115, align: "right", render: (_, row) => <strong>{formatQty(row.remaining)}</strong> },
            { title: "Số ngày", key: "age", width: 85, align: "right", render: (_, row) => row.ageDays },
          ]}
          mobileRow={(row) => (
            <MobileListItem key={row.id} title={orderLink(row.salesOrderId, row.orderNo)} description={<><span>{row.productCode}</span><span>{row.place ?? "—"}</span><span>{`${row.ageDays} ngày`}</span></>}>
              <MobileListValues items={[{ label: "Chưa rút", value: `${formatQty(row.remaining)} / ${formatQty(row.total)} ${uomText(row.uom)}` }]} />
            </MobileListItem>
          )}
        />
      </section>
    </div>
  );
}

const CONTRACT_STATES: Record<string, { label: string; color?: string }> = {
  Active: { label: "Đang hiệu lực", color: "green" },
  Upcoming: { label: "Sắp hiệu lực", color: "blue" },
  Expired: { label: "Hết hạn" },
  Draft: { label: "Nháp" },
  Pending: { label: "Chờ duyệt", color: "gold" },
  Terminated: { label: "Đã chấm dứt", color: "red" },
  Cancelled: { label: "Đã hủy" },
};

export function ProfileSection({ data }: { data: Customer360 }) {
  const { customer, contracts } = data;
  const phone = (value?: string | null) => (value ? <a href={`tel:${value}`}>{value}</a> : null);
  const owner = (value: (typeof customer.owners)["sales"]) => (value ? <>{value.fullName}{value.phone ? <> · {phone(value.phone)}</> : null}</> : "Chưa gán");
  return (
    <div className="c360-two">
      <section>
        <h3>Thông tin khách</h3>
        <Definition
          rows={[
            ["Mã số thuế", customer.taxCode],
            ["Loại thương nhân", customer.merchantRole ? `${customer.merchantRole} (${customer.merchantLabel})` : "Chưa phân loại"],
            ["Nhóm khách", customer.groupName],
            ["Điện thoại", phone(customer.contactPhone)],
            ["Email", customer.contactEmail ? <a href={`mailto:${customer.contactEmail.split(/[;,\s]+/).filter(Boolean).join(",")}`}>{customer.contactEmail}</a> : null],
            ["Địa chỉ xuất hóa đơn", customer.billingAddress],
            ["Địa chỉ giao hàng", customer.shippingAddress],
            ["Kỳ thanh toán", customer.paymentTermDays == null ? null : `${customer.paymentTermDays} ngày`],
            ["Lấy hàng lần đầu", dayText(customer.firstDay)],
            ["Ghi chú", customer.note],
          ]}
        />
      </section>
      <section>
        <h3>Người phụ trách</h3>
        <Definition rows={[["Kinh doanh", owner(customer.owners.sales)], ["Kế toán", owner(customer.owners.accounting)], ["Pháp chế", owner(customer.owners.legal)]]} />
        <h3 style={{ marginTop: 14 }}>Người liên hệ của khách</h3>
        {customer.contacts.length ? <Definition rows={customer.contacts.map((row) => [`${row.fullName}${row.position ? `, ${row.position}` : ""}`, phone(row.phone) ?? row.email])} /> : <p className="c360-empty">Chưa khai báo.</p>}
        <h3 style={{ marginTop: 14 }}>Tài khoản ngân hàng</h3>
        {customer.bankAccounts.length ? <Definition rows={customer.bankAccounts.map((row) => [row.bankName, row.accountNo])} /> : <p className="c360-empty">Chưa khai báo.</p>}
      </section>
      <section style={{ gridColumn: "1 / -1" }}>
        <h3>Hợp đồng</h3>
        <Records
          tableKey="customer-360:contracts"
          rows={contracts.items}
          empty="Chưa có hợp đồng."
          columns={[
            { title: "Mã hợp đồng", key: "code", width: 170, dataIndex: "code" },
            { title: "Loại", key: "type", width: 190, ellipsis: true, dataIndex: "typeName" },
            { title: "Cho phép mua bán", key: "trading", width: 130, render: (_, row) => (row.allowsTrading ? "Có" : "Không") },
            { title: "Hiệu lực", key: "start", width: 110, render: (_, row) => dayText(row.startDate) },
            { title: "Hết hạn", key: "end", width: 110, render: (_, row) => dayText(row.endDate) },
            { title: "Trạng thái", key: "state", width: 130, render: (_, row) => <Tag color={CONTRACT_STATES[row.state]?.color}>{CONTRACT_STATES[row.state]?.label ?? row.state}</Tag> },
          ]}
          mobileRow={(row) => (
            <MobileListItem key={row.id} title={row.code} status={<Tag color={CONTRACT_STATES[row.state]?.color}>{CONTRACT_STATES[row.state]?.label ?? row.state}</Tag>} description={<><span>{row.typeName}</span><span>{`${dayText(row.startDate)} – ${dayText(row.endDate)}`}</span></>} />
          )}
        />
      </section>
    </div>
  );
}

const ACTIVITY_LABELS: Record<string, string> = { ORDER: "Đơn", DELIVERY: "Xuất kho", INVOICE: "Hóa đơn", RECEIPT: "Thu tiền", RETURN: "Trả hàng", ADJUSTMENT: "Điều chỉnh" };

export function ActivitySection({ data }: { data: Customer360 }) {
  if (!data.activities.length) return <p className="c360-empty">Không có hoạt động trong 90 ngày.</p>;
  return (
    <ul className="c360-list">
      {data.activities.map((row, index) => (
        <li key={index}>
          <time dateTime={row.at}>{dayjs(row.at).format("DD/MM/YYYY HH:mm")}</time> <Tag>{ACTIVITY_LABELS[row.type] ?? row.type}</Tag>
          {row.path ? <Link to={row.path}>{row.title}</Link> : row.title}
        </li>
      ))}
    </ul>
  );
}
