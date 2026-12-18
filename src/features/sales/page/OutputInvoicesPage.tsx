import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Checkbox,
  ConfigProvider,
  DatePicker,
  Drawer,
  Empty,
  Input,
  Modal,
  Pagination,
  Space,
  Spin,
  Tag,
  Typography,
  message,
} from "antd";
import { CalendarOutlined, CloudSyncOutlined, SearchOutlined, SyncOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { CommonTable, DateColumnFilter } from "../../../shared/ui/CommonTable";
import { MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { useIsMobile } from "../../../shared/ui/mobile";
import { http } from "../../../shared/lib/http";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { SalesInvoiceDrawer } from "../ui/SalesInvoiceDrawer";
import type { CqtDiff } from "../types";
import viVN from "antd/locale/vi_VN";
import "../../input-invoices/input.css";
import "../output-invoices.css";

/** Lượt đối chiếu qua meInvoice Phát hành (tải XML từng hóa đơn hệ thống đã xuất). */
type Summary = {
  at: string;
  from: string | null;
  to: string | null;
  checked: number;
  matched: number;
  mismatch: number;
  failed: number;
  errors: { invoice: string; error: string }[];
  skipped?: string;
};
type Status = { environment: "TEST" | "PRODUCTION"; mock: boolean; automatic: boolean; pending: number; running: boolean; last: Summary | null };
type Link = {
  id: string;
  invoiceNoInternal: string;
  status: string;
  customer?: { id: string; code: string; name: string } | null;
  salesOrder?: { id: string; orderNo: string } | null;
  withdrawalRequest?: { id: string; requestNo: string } | null;
};
type Row = {
  id: string;
  invoiceNo: string;
  series: string;
  template: string;
  issued: string;
  buyer: string;
  buyerTax: string;
  currency: string;
  net: string;
  vat: string;
  total: string;
  status: string;
  sourceStatus?: number | null;
  cqtCode?: string | null;
  match: string;
  attention: boolean;
  discrepancies: CqtDiff[];
  hash: string;
  reviewNote?: string | null;
  reviewedAt?: string | null;
  reviewer?: string | null;
  issuer?: string | null;
  salesInvoice?: Link | null;
};
type Detail = Row & {
  sourceLabel?: string | null;
  reason?: string | null;
  rejectReason?: string | null;
  items: Record<string, string>[];
  related: Record<string, string>[];
};
type Counts = { attention: number; matched: number; mismatch: number; onlyCqt: number; missing: number };
type Missing = {
  id: string;
  invoiceNoInternal: string;
  misaInvoiceNo?: string | null;
  misaSerial?: string | null;
  invoiceDate: string;
  buyerName: string;
  grandTotal: string;
  salesOrder?: { id: string; orderNo: string } | null;
  withdrawalRequest?: { id: string; requestNo: string } | null;
};

const url = "/output-invoices";
const get = async <T,>(path: string, params?: object) => (await http.get<{ data: T }>(url + path, { params })).data.data;
const post = async <T,>(path: string, data: object) => (await http.post<{ data: T }>(url + path, data)).data.data;
const error = (e: any) => String(e?.response?.data?.message || "Không thể thực hiện. Kiểm tra kết nối rồi thử lại.");
const fmt = (x: unknown) => (x == null || x === "" ? "—" : Number(x).toLocaleString("vi-VN", { maximumFractionDigits: 4 }));
const date = (s?: string | null) => (s ? dayjs(s).format("DD/MM/YYYY") : "—");
const iso = (d: dayjs.Dayjs) => d.format("YYYY-MM-DD");

const STATES = [
  { key: "ATTENTION", label: "Cần xử lý", count: (c: Counts) => c.attention },
  { key: "MISMATCH", label: "Lệch", count: (c: Counts) => c.mismatch },
  { key: "MISSING", label: "Chưa đối chiếu", count: (c: Counts) => c.missing },
  { key: "MATCHED", label: "Khớp", count: (c: Counts) => c.matched },
  { key: "ALL", label: "Tất cả", count: (c: Counts) => c.matched + c.mismatch + c.onlyCqt },
];

function CqtStatus({ r }: { r: Pick<Row, "status" | "sourceStatus"> }) {
  const labels: Record<string, [string, string]> = {
    OTHER: ["Hợp lệ", "blue"],
    CHANGE: ["Có thay thế / điều chỉnh", "gold"],
    REJECTED: ["CQT từ chối", "red"],
    DELETED: ["Đã xóa trên MISA", "red"],
    SELLER: ["Không phải MST công ty", "red"],
  };
  const [label, color] = labels[r.status] ?? [r.status, "default"];
  return <Tag color={color}>{label}</Tag>;
}
function MatchTag({ r }: { r: Pick<Row, "match" | "attention" | "discrepancies"> }) {
  if (r.match === "MATCHED") return <Tag color="green">Khớp</Tag>;
  if (r.match === "ONLY_CQT")
    return <Tag color={r.attention ? "red" : "default"}>{r.attention ? "Không có trong hệ thống" : "Ngoài hệ thống · đã xem"}</Tag>;
  return (
    <Tag color={r.attention ? "red" : "orange"}>
      Lệch {r.discrepancies.length} chỗ{r.attention ? "" : " · đã xem"}
    </Tag>
  );
}
function source(l?: { salesOrder?: { orderNo: string } | null; withdrawalRequest?: { requestNo: string } | null } | null) {
  return l?.salesOrder?.orderNo ?? l?.withdrawalRequest?.requestNo ?? "";
}

function ReviewForm({ d, onSaved }: { d: Detail; onSaved: () => void }) {
  const [note, setNote] = useState("");
  const [reviewed, setReviewed] = useState(true);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await post("/" + d.id + "/review", { hash: d.hash, reviewed, note });
      message.success(reviewed ? "Đã ghi nhận đã xem" : "Đã lưu ghi chú");
      setNote("");
      onSaved();
    } catch (e) {
      message.error(error(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mi-review" style={{ marginTop: 12 }}>
      <h4>Rà soát</h4>
      {d.reviewNote && (
        <p>
          <Typography.Text type="secondary">
            {d.reviewer ?? "—"} · {d.reviewedAt ? dayjs(d.reviewedAt).format("HH:mm DD/MM/YYYY") : ""}
          </Typography.Text>
          <br />
          {d.reviewNote}
        </p>
      )}
      <Input.TextArea
        rows={2}
        maxLength={500}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={d.match === "ONLY_CQT" ? "VD: hóa đơn phát hành trên web meInvoice cho …" : "Lý do lệch / đã xử lý thế nào"}
      />
      <Space style={{ marginTop: 8 }}>
        <Checkbox checked={reviewed} onChange={(e) => setReviewed(e.target.checked)}>
          Đã xem, không cần xử lý thêm
        </Checkbox>
        <Button type="primary" loading={busy} disabled={!note.trim()} onClick={save}>
          Lưu
        </Button>
      </Space>
    </section>
  );
}

function OutputDetail({ id, close, openInvoice, canReview }: { id: string; close: () => void; openInvoice: (id: string) => void; canReview: boolean }) {
  const mobile = useIsMobile();
  const qc = useQueryClient();
  const { data: d, isLoading, isError } = useQuery({ queryKey: ["output-detail", id], queryFn: () => get<Detail>("/" + id) });
  return (
    <Drawer title={d ? `Hóa đơn ${d.series} · ${d.invoiceNo}` : "Bản hóa đơn trên MISA"} open width={mobile ? "100%" : 820} onClose={close}>
      {isLoading ? (
        <Spin />
      ) : isError || !d ? (
        <Alert type="error" message="Không tải được chi tiết." />
      ) : (
        <>
          <Space wrap>
            <MatchTag r={d} />
            <CqtStatus r={d} />
            {d.sourceLabel && <Tag>{d.sourceLabel}</Tag>}
            <Tag>{date(d.issued)}</Tag>
            {d.cqtCode && <Tag>Mã CQT {d.cqtCode}</Tag>}
          </Space>
          <Typography.Title level={5} style={{ marginTop: 12 }}>
            {d.buyer}
          </Typography.Title>
          <p>
            MST mua {d.buyerTax || "—"} · Mẫu {d.template || "—"}
          </p>
          {d.rejectReason && <Alert type="error" showIcon message={"CQT từ chối: " + d.rejectReason} style={{ marginBottom: 8 }} />}
          {d.reason && <Alert type="warning" message={String(d.reason)} style={{ marginBottom: 8 }} />}

          <section style={{ marginBottom: 12 }}>
            <h4>Hóa đơn trong hệ thống</h4>
            {d.salesInvoice ? (
              <Space wrap>
                <Button type="link" style={{ padding: 0 }} onClick={() => openInvoice(d.salesInvoice!.id)}>
                  {d.salesInvoice.invoiceNoInternal}
                </Button>
                {source(d.salesInvoice) && <span>· {source(d.salesInvoice)}</span>}
                {d.salesInvoice.customer && <span>· {d.salesInvoice.customer.name}</span>}
                <span>· Người xuất {d.issuer ?? "—"}</span>
              </Space>
            ) : (
              <Typography.Text type="secondary">
                Không có hóa đơn tương ứng trong hệ thống — có thể phát hành thẳng trên web meInvoice hoặc trước khi dùng phần mềm.
              </Typography.Text>
            )}
          </section>

          {d.discrepancies.length > 0 && (
            <>
              <h4>Lệch ở đâu</h4>
              <CommonTable
                tableKey="output-diffs-v1"
                size="small"
                pagination={false}
                dataSource={d.discrepancies.map((x, i) => ({ ...x, key: i }))}
                columns={[
                  { key: "label", dataIndex: "label", title: "Nội dung", width: 180 },
                  { key: "system", dataIndex: "system", title: "Hệ thống", width: 200 },
                  { key: "cqt", dataIndex: "cqt", title: "Bản trên MISA / CQT", width: 200 },
                ]}
              />
            </>
          )}

          <div className="mi-totals">
            {[
              ["Trước thuế", d.net],
              ["VAT", d.vat],
              ["Tổng " + d.currency, d.total],
            ].map(([name, v]) => (
              <div key={name}>
                {name}
                <strong>{fmt(v)}</strong>
              </div>
            ))}
          </div>
          <h4>Hàng hóa, dịch vụ ({d.items.length})</h4>
          <CommonTable
            tableKey="output-items-v1"
            size="small"
            pagination={false}
            scroll={{ x: 760 }}
            dataSource={d.items.map((x, i) => ({ ...x, key: i }))}
            columns={[
              { key: "name", dataIndex: "ItemName", title: "Mặt hàng", width: 200 },
              { key: "unit", dataIndex: "UnitName", title: "ĐVT", width: 60 },
              ...["Quantity", "UnitPrice", "VatRate", "AmountWithoutVat", "Amount"].map((k, i) => ({
                key: k,
                dataIndex: k,
                title: ["Số lượng", "Đơn giá", "Thuế suất", "Trước thuế", "Thành tiền"][i],
                width: 110,
                align: "right" as const,
                render: (v: string) =>
                  k === "VatRate" ? ({ "-1": "KCT", "-2": "KKKNT", "-3": "Khác" } as Record<string, string>)[String(v)] ?? (v == null ? "—" : v + "%") : fmt(v),
              })),
            ]}
          />
          {!!d.related.length && <h4>Hóa đơn liên quan</h4>}
          {d.related.map((r, i) => (
            <p key={i}>
              {r.Series} · {r.InvoiceNo} · {date(r.InvoiceDate)}
            </p>
          ))}
          {canReview && (d.attention || d.reviewNote || d.match !== "MATCHED") && (
            <ReviewForm
              d={d}
              onSaved={() => {
                void qc.invalidateQueries({ queryKey: ["output-detail", id] });
                void qc.invalidateQueries({ queryKey: ["output-list"] });
              }}
            />
          )}
        </>
      )}
    </Drawer>
  );
}

export default function OutputInvoicesPage() {
  const mobile = useIsMobile();
  const qc = useQueryClient();
  const { can } = useCan();
  const canSync = can(PERMS.SYSTEM_RBAC_ADMIN) || can(PERMS.SALES_INVOICE_ISSUE) || can(PERMS.INPUT_SYNC);
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState("ATTENTION");
  const [filters, setFilters] = useState<{ q?: string; from?: string; to?: string }>({});
  const [page, go] = useState(1);
  const [size, resize] = useState(25);
  const [busy, setBusy] = useState(false);
  const [panel, show] = useState("");
  const [tool, openTool] = useState<string | null>(null);
  const [period, setPeriod] = useState<[dayjs.Dayjs, dayjs.Dayjs]>([dayjs().startOf("month"), dayjs()]);
  const [opened, open] = useState(params.get("open") ?? "");
  const [invoiceId, openInvoice] = useState<string>();

  useEffect(() => {
    if (params.get("open")) {
      params.delete("open");
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const status = useQuery({
    queryKey: ["output-issuer-status"],
    queryFn: () => get<Status>("/issuer/status"),
    refetchInterval: (q) => (q.state.data?.running ? 3000 : 60000),
  });
  const st = status.data;
  const last = st?.last;
  const missingMode = state === "MISSING";
  const query = { page, size, state: missingMode ? "ALL" : state, ...filters };
  const list = useQuery({
    queryKey: ["output-list", query, last?.at, st?.running],
    queryFn: () => get<{ items: Row[]; total: number; counts: Counts }>("", query),
  });
  const missing = useQuery({
    queryKey: ["output-missing", page, size, last?.at, st?.running],
    queryFn: () => get<{ until: string | null; items: Missing[]; total: number }>("/missing", { page, size }),
    enabled: missingMode,
  });
  const counts = list.data?.counts;

  function apply(next: typeof filters) {
    setFilters(next);
    go(1);
  }
  async function run(route: string, data: object, done: string) {
    if (busy) return;
    setBusy(true);
    try {
      const r = await post<{ queued?: boolean; count?: number }>("/issuer/" + route, data);
      show("");
      await qc.invalidateQueries({ queryKey: ["output-issuer-status"] });
      await qc.invalidateQueries({ queryKey: ["output-list"] });
      if (r?.queued === false) message.info("Đang có lượt đối chiếu chạy, chờ xong rồi thử lại.");
      else message.success(done);
    } catch (e) {
      message.error(error(e));
    } finally {
      setBusy(false);
    }
  }

  const running = !!st?.running;
  const actions = canSync && st && !st.mock && (
    <Space wrap>
      <Button icon={<SyncOutlined />} disabled={busy || running} onClick={() => run("rematch", {}, "Đã khớp lại với hóa đơn hệ thống")}>
        {!mobile && "Khớp lại"}
      </Button>
      <Button icon={<CalendarOutlined />} disabled={busy || running} onClick={() => show("period")}>
        {!mobile && "Kiểm tra theo ngày"}
      </Button>
      <Button type="primary" icon={<CloudSyncOutlined />} loading={busy || running} onClick={() => run("check", {}, "Đã xếp lịch đối chiếu")}>
        Đối chiếu ngay
      </Button>
    </Space>
  );
  const search = (
    <Input.Search
      key={filters.q}
      defaultValue={filters.q}
      allowClear
      placeholder="Số HĐ, khách hàng, MST, mã CQT, tên hàng…"
      style={{ width: mobile ? 230 : 300 }}
      onSearch={(q) => apply({ ...filters, q: q.trim() || undefined })}
    />
  );
  const pagination = (
    <Pagination
      size="small"
      simple={mobile}
      current={page}
      pageSize={size}
      total={(missingMode ? missing.data?.total : list.data?.total) || 0}
      showSizeChanger={!mobile}
      pageSizeOptions={[10, 25, 50, 100]}
      onChange={(p, n) => {
        go(n !== size ? 1 : p);
        resize(n);
      }}
    />
  );
  const numberLink = (r: Row) => (
    <Button type="link" className="page-cell-link" onClick={() => open(r.id)}>
      {r.series} · {r.invoiceNo || "Xem"}
    </Button>
  );
  const systemCell = (l?: Link | null, issuer?: string | null) =>
    l ? (
      <>
        <Button
          type="link"
          className="page-cell-link"
          onClick={(e) => {
            e.stopPropagation();
            openInvoice(l.id);
          }}
        >
          {l.invoiceNoInternal}
        </Button>
        <div className="data-grid-sub">{[source(l), issuer].filter(Boolean).join(" · ") || "—"}</div>
      </>
    ) : (
      <Typography.Text type="secondary">—</Typography.Text>
    );
  const lastText = running
    ? "Đang đối chiếu…"
    : last
      ? `Đối chiếu lúc ${dayjs(last.at).format("HH:mm DD/MM/YYYY")} · ${last.checked} HĐ` + (last.failed ? ` · ${last.failed} lỗi` : "")
      : "Chưa đối chiếu lần nào";

  return (
    <ConfigProvider locale={viVN} componentSize="small">
    <div className="mi-page">
      {status.isLoading ? (
        <Spin />
      ) : status.isError || !st ? (
        <Alert type="error" message={error(status.error)} action={<Button onClick={() => status.refetch()}>Thử lại</Button>} />
      ) : (
        <>
          <div className="mi-head">
            <Space wrap>
              <Typography.Text type="secondary">{lastText}</Typography.Text>
              <Tag color={st.mock ? "default" : st.environment === "TEST" ? "blue" : "green"}>
                MISA · {st.mock ? "Giả lập" : st.environment === "TEST" ? "Thử nghiệm" : "Thật"}
              </Tag>
              {st.automatic && <Tag color="cyan">Tự động 30 phút</Tag>}
            </Space>
            {!mobile && actions}
          </div>
          {st.mock && (
            <Alert type="info" showIcon message="Cấu hình MISA đang giả lập nên không có bản hóa đơn thật để đối chiếu." />
          )}
          {!running && last && (last.failed > 0 || last.skipped) && (
            <Alert
              type="warning"
              showIcon
              message={last.skipped ?? `${last.failed} hóa đơn chưa tải được từ MISA ở lượt gần nhất`}
              description={
                last.errors.length ? (
                  <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                    {last.errors.slice(0, 5).map((x, i) => (
                      <li key={i}>
                        <b>{x.invoice}</b>: {x.error}
                      </li>
                    ))}
                  </ul>
                ) : undefined
              }
            />
          )}
          <div className="mi-counts mo-counts">
            {STATES.map((s) => (
              <button
                key={s.key}
                aria-pressed={state === s.key}
                onClick={() => {
                  setState(s.key);
                  go(1);
                }}
              >
                {s.label}
                <b>{counts ? s.count(counts) : "—"}</b>
              </button>
            ))}
          </div>

          {missingMode ? (
            <>
              <Alert
                type={missing.isError ? "error" : missing.data?.total ? "warning" : "success"}
                showIcon
                message={
                  missing.isError
                    ? "Không tải được danh sách"
                    : missing.isLoading
                      ? "Đang kiểm tra…"
                      : missing.data?.total
                        ? `${missing.data.total} hóa đơn đã phát hành chưa đối chiếu với bản trên MISA`
                        : "Mọi hóa đơn đã phát hành đều đã đối chiếu"
                }
                description="Chỉ tính hóa đơn phát hành qua hệ thống ở cấu hình MISA đang dùng, trừ hóa đơn mới phát hành dưới 10 phút. Hóa đơn bán lẻ xuất ở iGas không thuộc phạm vi này."
              />
              {mobile ? <>
                <MobileList>{missing.data?.items.map(r => <MobileListItem key={r.id} title={<Button type="link" onClick={()=>openInvoice(r.id)}>{r.misaSerial} · {r.misaInvoiceNo ?? r.invoiceNoInternal}</Button>} description={r.buyerName}>
                  <MobileListValues items={[{label:"Ngày",value:date(r.invoiceDate)},{label:"Tổng tiền",value:fmt(r.grandTotal)}]}/>
                </MobileListItem>)}</MobileList>
                <MobileListToolbar tools={[]} openTool={null} onToolChange={openTool} actions={actions} summary={(missing.data?.total ?? 0)+" HĐ"} pagination={pagination}/>
              </> : <>
              <CommonTable<Missing>
                tableKey="output-missing-v1"
                size="small"
                rowKey="id"
                loading={missing.isFetching}
                dataSource={missing.data?.items ?? []}
                pagination={false}
                scroll={{ x: 820 }}
                onRow={(r) => ({ onClick: () => openInvoice(r.id), style: { cursor: "pointer" } })}
                columns={[
                  {
                    key: "no",
                    title: "Số HĐ",
                    width: 150,
                    render: (_, r) => (
                      <>
                        <strong>{r.misaInvoiceNo ?? "—"}</strong>
                        <div className="data-grid-sub">{r.misaSerial ?? r.invoiceNoInternal}</div>
                      </>
                    ),
                  },
                  { key: "date", title: "Ngày HĐ", width: 110, dataIndex: "invoiceDate", render: date },
                  { key: "buyer", title: "Người mua", width: 260, dataIndex: "buyerName" },
                  { key: "total", title: "Tổng tiền", width: 140, align: "right", dataIndex: "grandTotal", render: fmt },
                  { key: "source", title: "Chứng từ nguồn", width: 150, render: (_, r) => source(r) || "—" },
                ]}
              />
              {pagination}
              </>}
            </>
          ) : (
            <>
              {!mobile && (
                <Space wrap>
                  {search}
                  {(filters.q || filters.from) && (
                    <Button type="link" onClick={() => apply({})}>
                      Xóa bộ lọc
                    </Button>
                  )}
                </Space>
              )}
              {list.isError ? (
                <Alert type="error" message={error(list.error)} action={<Button onClick={() => list.refetch()}>Thử lại</Button>} />
              ) : mobile ? (
                <Spin spinning={list.isFetching}>
                  <MobileList>
                    {list.data?.items.map((r) => (
                      <MobileListItem key={r.id} title={numberLink(r)} status={<MatchTag r={r} />} description={r.buyer}>
                        <MobileListValues
                          items={[
                            { label: "Ngày", value: date(r.issued) },
                            { label: r.currency, value: fmt(r.total) },
                            { label: "Hệ thống", value: r.salesInvoice?.invoiceNoInternal ?? "—" },
                          ]}
                        />
                      </MobileListItem>
                    ))}
                  </MobileList>
                  {!list.data?.items.length && <Empty description="Không có hóa đơn" />}
                </Spin>
              ) : (
                <CommonTable<Row>
                  size="small"
                  tableKey="sales-output-v1"
                  rowKey="id"
                  loading={list.isFetching}
                  dataSource={list.data?.items ?? []}
                  pagination={false}
                  scroll={{ x: 1250 }}
                  onRow={(r) => ({ onClick: () => open(r.id), style: { cursor: "pointer" } })}
                  locale={{ emptyText: <Empty description={last ? "Không có hóa đơn" : "Bấm Đối chiếu ngay để tải bản hóa đơn từ MISA"} /> }}
                  columnTools={{
                    issued: {
                      label: "Ngày hóa đơn",
                      active: !!filters.from,
                      render: (close) => (
                        <DateColumnFilter from={filters.from} to={filters.to} close={close} onApply={(from, to) => apply({ ...filters, from, to })} />
                      ),
                    },
                  }}
                  columns={[
                    { key: "number", title: "Ký hiệu · Số HĐ", fixed: "left", width: 160, render: (_, r) => numberLink(r) },
                    { key: "issued", title: "Ngày HĐ", width: 105, dataIndex: "issued", render: date },
                    {
                      key: "buyer",
                      title: "Người mua",
                      width: 250,
                      render: (_, r) => (
                        <>
                          <strong>{r.buyer}</strong>
                          <div className="data-grid-sub">{r.buyerTax || "—"}</div>
                        </>
                      ),
                    },
                    {
                      key: "total",
                      title: "Tổng tiền",
                      width: 140,
                      align: "right",
                      render: (_, r) => (
                        <b>
                          {fmt(r.total)} {r.currency === "VND" ? "" : r.currency}
                        </b>
                      ),
                    },
                    {
                      key: "cqt",
                      title: "Mã CQT",
                      width: 170,
                      render: (_, r) => (
                        <>
                          <CqtStatus r={r} />
                          <div className="data-grid-sub">{r.cqtCode || "Không mã"}</div>
                        </>
                      ),
                    },
                    { key: "system", title: "Hóa đơn hệ thống", width: 175, render: (_, r) => systemCell(r.salesInvoice, r.issuer) },
                    {
                      key: "match",
                      title: "Đối chiếu",
                      width: 230,
                      render: (_, r) => (
                        <>
                          <MatchTag r={r} />
                          {r.discrepancies.length > 0 && (
                            <div className="data-grid-sub">{r.discrepancies.map((x) => x.label).join(", ")}</div>
                          )}
                        </>
                      ),
                    },
                  ]}
                />
              )}
              {mobile ? (
                <MobileListToolbar
                  tools={[{ key: "q", label: "Tìm", icon: <SearchOutlined />, active: !!filters.q, content: search }]}
                  openTool={tool}
                  onToolChange={openTool}
                  actions={actions}
                  summary={(list.data?.total ?? 0) + " HĐ"}
                  pagination={pagination}
                />
              ) : (
                <div className="mi-head">
                  <span>{list.data?.total ?? 0} hóa đơn</span>
                  {pagination}
                </div>
              )}
            </>
          )}
        </>
      )}

      {panel === "period" && (
        <Modal
          open
          title="Kiểm tra lại theo ngày hóa đơn"
          okText="Kiểm tra"
          confirmLoading={busy}
          onCancel={() => show("")}
          onOk={() => run("check", { from: iso(period[0]), to: iso(period[1]) }, "Đã xếp lịch kiểm tra")}
        >
          <p>Tải lại bản hóa đơn từ MISA cho mọi hóa đơn đã phát hành trong khoảng này rồi đối chiếu lại, kể cả hóa đơn đã khớp.</p>
          <DatePicker.RangePicker
            format="DD/MM/YYYY"
            allowClear={false}
            value={period}
            onChange={(p) => {
              if (p?.[0] && p[1]) setPeriod([p[0], p[1]]);
            }}
            disabledDate={(d) => d.isAfter(dayjs(), "day")}
          />
        </Modal>
      )}
      {opened && <OutputDetail key={opened} id={opened} close={() => open("")} openInvoice={openInvoice} canReview={canSync} />}
      <SalesInvoiceDrawer id={invoiceId} open={Boolean(invoiceId)} onClose={() => openInvoice(undefined)} />
    </div>
    </ConfigProvider>
  );
}
