import { FilterOutlined } from "@ant-design/icons";
import React, { useState } from "react";
import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Empty,
  Space,
  Spin,
  Tag,
} from "antd";
import dayjs from "dayjs";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { apiCall } from "../../../shared/lib/api";
import { CommonTable } from "../../../shared/ui/CommonTable";
import {
  MobileList,
  MobileListItem,
  MobileListToolbar,
} from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { PartySelect } from "../../../shared/ui/PartySelect";
import { EmployeeSelect } from "../../../shared/ui/EmployeeSelect";

type Plan = {
  id: string;
  due: string;
  planned: string;
  timely: string;
  late: string;
  remaining: string;
  delay: number;
  review: boolean;
  kept: boolean;
  alert: boolean;
  baseline: string;
  carried: boolean;
  priorDue: string | null;
  receipts: { id: string; day: string; amount: string }[];
};
type Row = {
  customer: {
    id: string;
    name: string;
    accountingOwnerEmp: { fullName: string } | null;
  };
  plans: Plan[];
  alerts: number;
  rate: string | null;
  scored: number;
  kept: number;
  review: number;
};
const money = (s: string) => Number(s).toLocaleString("vi-VN");
const date = (s: string) => dayjs(s).format("DD/MM/YYYY");
const rate = (r: Row) => (r.rate == null ? "Chưa đủ dữ liệu" : r.rate + "%");
function PlanDetails({ plans }: { plans: Plan[] }) {
  return (
    <MobileList>
      {plans.map((p) => (
        <MobileListItem
          key={p.id}
          title={"Hẹn " + date(p.due) + " · " + money(p.planned) + " đ"}
          status={
            <Tag color={p.kept ? "green" : "orange"}>
              {p.review
                ? "Cần đối chiếu"
                : p.kept
                  ? "Đúng hẹn"
                  : "Trễ " + p.delay + " ngày"}
            </Tag>
          }
        >
          {p.alert && (
            <Alert
              type="warning"
              message={
                (p.review ? "Ưu tiên đối chiếu" : "Trả trễ bất thường") +
                " · Trước đó giữ hẹn " +
                p.baseline +
                " lần"
              }
            />
          )}
          <div>
            Đúng hẹn {money(p.timely)} · Trả muộn {money(p.late)} · Còn thiếu{" "}
            {money(p.remaining)} đ
          </div>
          {p.priorDue && <div>Hẹn lại từ ngày {date(p.priorDue)}</div>}
          {p.carried && <div>Đã chuyển phần thiếu sang lịch mới</div>}
          {p.receipts.length > 0 && (
            <details>
              <summary>Phiếu thu liên quan ({p.receipts.length})</summary>
              {p.receipts.map((r) => (
                <div key={r.id}>
                  {date(r.day)} · {money(r.amount)} đ · {r.id}
                </div>
              ))}
            </details>
          )}
        </MobileListItem>
      ))}
    </MobileList>
  );
}
export function PaymentReliability({ customerId }: { customerId?: string }) {
  const url = new URLSearchParams(window.location.search);
  const [customer, setCustomer] = useState<string | undefined>(
    url.get("customer") || undefined,
  );
  const [owner, setOwner] = useState<string>();
  const [from, setFrom] = useState(
    url.get("from") || dayjs().subtract(55, "day").format("YYYY-MM-DD"),
  );
  const [to, setTo] = useState(url.get("to") || dayjs().format("YYYY-MM-DD"));
  const [selected, setSelected] = useState<string>();
  const mobile = useIsMobile();
  const [openTool, setOpenTool] = useState<string | null>(null);
  const params = {
    customerPartyId: customerId || customer,
    accountingOwnerEmpId: owner,
    fromDate: from,
    toDate: to,
  };
  const query = useQuery({
    queryKey: ["payment-reliability", params],
    queryFn: async () => {
      const res = await apiCall<Row[] | { data: Row[] }>(
        "receivables.paymentReliability",
        { query: params },
      );
      return Array.isArray(res.data) ? res.data : res.data.data;
    },
  });
  const rows = query.data ?? [];
  const detail = rows.find((r) => r.customer.id === selected);
  const label = (r: Row) =>
    r.alerts ? <Tag color="red">Cần chú ý ({r.alerts})</Tag> : null;
  const tools = (
    <Space wrap style={{ marginBottom: 12 }}>
      {customerId && <strong>Uy tín trả hẹn</strong>}
      <DatePicker.RangePicker
        size="small"
        allowClear={false}
        format="DD/MM/YYYY"
        value={[dayjs(from), dayjs(to)]}
        onChange={(r) => {
          if (r?.[0] && r[1]) {
            setFrom(r[0].format("YYYY-MM-DD"));
            setTo(r[1].format("YYYY-MM-DD"));
          }
        }}
      />
      {!customerId && (
        <>
          <PartySelect
            size="small"
            style={{ width: 200 }}
            partyRole="CUSTOMER"
            placeholder="Mọi khách hàng"
            allowClear
            value={customer}
            onChange={(v) => setCustomer(v ?? undefined)}
          />
          <EmployeeSelect
            style={{ width: 180 }}
            departmentCode="TCKT"
            placeholder="Mọi kế toán"
            value={owner}
            onChange={(v) => setOwner(v ?? undefined)}
          />
        </>
      )}
      {customerId && (
        <Link
          to={
            "/sales/receivables?" +
            new URLSearchParams({
              tab: "reliability",
              customer: customerId,
              from,
              to,
            })
          }
        >
          Xem báo cáo chi tiết
        </Link>
      )}
      <Button
        size="small"
        loading={query.isFetching}
        onClick={() => query.refetch()}
      >
        Làm mới
      </Button>
    </Space>
  );
  return (
    <section>
      {mobile ? (
        <MobileListToolbar
          openTool={openTool}
          onToolChange={setOpenTool}
          tools={[
            {
              key: "filters", icon: <FilterOutlined />,
              label: "Bộ lọc",
              content: tools,
              active: Boolean(customer || owner),
            },
          ]}
          summary={rows.length + " khách hàng"}
        />
      ) : (
        tools
      )}
      {query.isError ? (
        <Alert
          type="error"
          message="Không tải được báo cáo"
          action={
            <Button size="small" onClick={() => query.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : query.isLoading ? (
        <Spin />
      ) : !rows.length ? (
        <Empty description="Chưa đủ dữ liệu trong kỳ" />
      ) : customerId || mobile ? (
        <MobileList>
          {rows.map((r) => (
            <MobileListItem
              key={r.customer.id}
              title={r.customer.name}
              status={label(r)}
              description={
                rate(r) +
                " tiền đúng hẹn · Giữ hẹn " +
                r.kept +
                "/" +
                r.scored +
                " lần · " +
                r.review +
                " cần đối chiếu"
              }
            >
              {customerId ? (
                <PlanDetails plans={r.plans.slice(0, 3)} />
              ) : (
                <Button size="small" onClick={() => setSelected(r.customer.id)}>
                  Xem lịch hẹn
                </Button>
              )}
            </MobileListItem>
          ))}
        </MobileList>
      ) : (
        <CommonTable<Row>
          tableKey="payment-reliability"
          size="small"
          rowKey={(r) => r.customer.id}
          dataSource={rows}
          scroll={{ x: 900 }}
          columns={[
            {
              title: "Khách hàng",
              key: "customer",
              width: 260,
              render: (_, r) => (
                <>
                  {label(r)}
                  <Button
                    type="link"
                    size="small"
                    onClick={() => setSelected(r.customer.id)}
                  >
                    {r.customer.name}
                  </Button>
                </>
              ),
            },
            {
              title: "Kế toán",
              key: "owner",
              width: 160,
              render: (_, r) =>
                r.customer.accountingOwnerEmp?.fullName ?? "Chưa phân công",
            },
            {
              title: "Tiền đúng hẹn",
              key: "rate",
              width: 135,
              render: (_, r) => rate(r),
            },
            {
              title: "Giữ hẹn",
              key: "kept",
              width: 100,
              render: (_, r) => r.kept + "/" + r.scored,
            },
            {
              title: "Lần trễ",
              key: "late",
              width: 90,
              render: (_, r) => r.scored - r.kept,
            },
            { title: "Cần đối chiếu", dataIndex: "review", width: 135 },
          ]}
        />
      )}
      <Drawer
        open={Boolean(detail)}
        title={detail?.customer.name}
        onClose={() => setSelected(undefined)}
        width={520}
      >
        {detail && <PlanDetails plans={detail.plans} />}
      </Drawer>
    </section>
  );
}
