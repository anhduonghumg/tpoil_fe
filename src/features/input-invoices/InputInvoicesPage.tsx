import { InvoiceReview, MonthReview } from "./InputReview"
import { DraftAction } from "./InputDraftPicker"
import { useState } from "react"
import viVN from "antd/locale/vi_VN"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  Alert,
  Button,
  ConfigProvider,
  Checkbox,
  DatePicker,
  Drawer,
  Empty,
  Form,
  Input,
  Modal,
  Pagination,
  Select,
  Segmented,
  Popconfirm,
  Space,
  Spin,
  Switch,
  Tag,
  Typography,
  message,
} from "antd"
import {
  CheckCircleFilled,
  SwapOutlined,
  CalendarOutlined,
  DeleteOutlined,
  CloudSyncOutlined,
  FilterOutlined,
  HistoryOutlined,
  SearchOutlined,
  SettingOutlined,
  FileSearchOutlined,
} from "@ant-design/icons"
import dayjs from "dayjs"
import { CommonTable, TextColumnFilter, DateColumnFilter } from "../../shared/ui/CommonTable"
import {
  MobileActiveFilters,
  MobileList,
  MobileListItem,
  MobileListToolbar,
  MobileListValues,
} from "../../shared/ui/MobileList"
import { useIsMobile } from "../../shared/ui/mobile"
import { http } from "../../shared/lib/http"
import { useCan } from "../../shared/authz/useCan"
import { PERMS } from "../../shared/authz/perms"
import "./input.css"

type Run = {
  id: string
  state: string
  fromDate: string
  toDate: string
  count: number
  error?: string
  createdAt: string
  byDate: boolean
}
type Env = "TEST" | "PRODUCTION"
const envName = { TEST: "Thử nghiệm", PRODUCTION: "Thật" }
type Connection = {
  environment: Env
  active: boolean
  legalEntityId: string
  id: string
  name: string
  taxCode: string
  lastSync?: string
  automatic: boolean
  runs: Run[]
  fromDate: string
}
type Entity = { id: string; code: string; party: { name: string; taxCode: string } }
type RecordRow = {
  updatedAt: string
  draft?: { supplierInvoice?: { status: string } | null } | null
  id: string
  invoiceNo: string
  series: string
  template: string
  issued: string
  seller: string
  sellerTax: string
  buyerTax: string
  currency: string
  net: string
  vat: string
  total: string
  status: string
  hasXml: boolean
  hasPdf: boolean
}
type Detail = RecordRow & {
  reason?: string
  sourceStatus?: number
  risk?: number
  signature?: number
  accountingDate?: string
  items: Record<string, string>[]
  related: Record<string, string>[]
  vatRates: Record<string, string>[]
}
type Result = { items: RecordRow[]; total: number; attention: number; missing: number; all: number }
type Discovery = { ticket: string; orgs: { id: string; name: string }[] }
const url = "/input-invoices"
const get = async <T,>(path: string, params?: object) =>
  (await http.get<{ data: T }>(url + path, { params })).data.data
const post = async <T,>(path: string, data: object) => (await http.post<{ data: T }>(url + path, data)).data.data
const error = (e: any) =>
  String(e?.response?.data?.message || "Không thể thực hiện. Kiểm tra kết nối rồi thử lại.")
const fmt = (x: unknown) => (x == null ? "—" : Number(x).toLocaleString("vi-VN", { maximumFractionDigits: 6 }))
const date = (s?: string) => (s ? dayjs(s).format("DD/MM/YYYY") : "—")
const iso = (d: dayjs.Dayjs) => d.format("YYYY-MM-DD")
const labels: Record<string, string> = {
  ATTENTION: "Cần xem",
  CHANGE: "Có thay đổi",
  BUYER: "Kiểm tra MST mua",
  RISK: "Cảnh báo kiểm tra",
  DELETED: "Đã xóa tại nguồn",
  OTHER: "Đã nhận",
  NO_XML: "Thiếu XML",
}
const runs: Record<string, string> = {
  QUEUED: "Chờ xử lý",
  RUNNING: "Đang đồng bộ",
  FAILED: "Thất bại",
  DONE: "Hoàn tất",
}
const badge = (r: RecordRow) => (
  <Tag color={r.status === "OTHER" ? "blue" : r.status === "CHANGE" ? "gold" : "red"}>
    {r.draft
      ? (r.draft.supplierInvoice
          ? ({ DRAFT: "Đã tạo nháp", POSTED: "Đã ghi sổ", VOIDED: "Đã hủy" } as Record<string, string>)[
              r.draft.supplierInvoice.status
            ]
          : "Chờ TERM") + (r.status === "OTHER" ? "" : " · " + labels[r.status])
      : labels[r.status] || r.status}
  </Tag>
)
const active = (c?: Connection) => ["QUEUED", "RUNNING"].includes(c?.runs[0]?.state ?? "")
function Setup({
  initial,
  onActivated,
  entities,
  connections,
  onDone,
  onCancel,
  refresh,
}: {
  entities: Entity[]
  initial?: Connection
  onActivated: (id: string) => void
  connections: Connection[]
  onDone: (id: string) => void
  onCancel: () => void
  refresh: () => Promise<Connection[]>
}) {
  const [tab, change] = useState<Env>(
    initial?.environment ?? (connections.length === 1 ? connections[0].environment : "TEST"),
  )
  const [busy, setBusy] = useState(false)

  const [adding, setAdding] = useState(false)
  const [picked, pick] = useState(initial?.id ?? "")
  const [pending, stage] = useState<Record<string, boolean>>({})
  const [entityId, setEntityId] = useState(
    initial?.legalEntityId ?? connections[0]?.legalEntityId ?? entities[0]?.id,
  )
  const entity = entities.find((e) => e.id === entityId)
  const scoped = connections.filter((x) => x.legalEntityId === entityId)
  const running = scoped.find((x) => x.active)?.environment
  const rows = scoped.filter((x) => x.environment === tab)
  const current = rows.find((x) => x.id === picked) ?? rows.find((x) => x.active) ?? rows[0]
  const test = tab === "TEST"
  const profile = !adding && current ? current : undefined
  const slot = profile?.id ?? "new"
  const automatic = !test && (pending[slot] ?? profile?.automatic ?? false)
  const dirty = !!profile?.active && automatic !== !!profile.automatic
  function clearPending(key: string) {
    stage((old) => {
      const next = { ...old }
      delete next[key]
      return next
    })
  }
  async function saveSchedule(c: Connection) {
    setBusy(true)
    try {
      await post("/" + c.id + "/automatic", { automatic })
      const next = await refresh()
      if (!next.some((x) => x.id === c.id && x.active && x.automatic === automatic)) {
        message.warning("Lịch đã thay đổi. Kiểm tra lại kết nối.")
        return
      }
      clearPending(c.id)
      message.success(automatic ? "Đã bật đồng bộ mỗi 15 phút" : "Đã tắt lịch tự động")
    } catch (e) {
      message.error(error(e))
    } finally {
      setBusy(false)
    }
  }
  async function activate(c: Connection) {
    setBusy(true)
    try {
      await post("/" + c.id + "/activate", { environment: tab, automatic })
      const next = await refresh()
      if (!next.some((x) => x.id === c.id && x.active && x.automatic === automatic)) {
        message.warning("Chưa xác nhận được môi trường đang dùng. Vui lòng tải lại.")
        return
      }
      clearPending(c.id)
      pick(c.id)
      onActivated(c.id)
      message.success(automatic ? "Đã kích hoạt và bật lịch mỗi 15 phút" : "Đã kích hoạt. Lịch tự động đang tắt.")
    } catch (e) {
      message.error(error(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title={
        <div className="mi-env-title">
          MISA đầu vào
          <Tag role="status" color={running === "PRODUCTION" ? "red" : running ? "blue" : "default"}>
            {running ? "Đang dùng " + envName[running] : "Chưa kích hoạt"}
          </Tag>
        </div>
      }
      centered
      width={540}
      className="mi-setup"
      open
      footer={null}
      onCancel={onCancel}
      maskClosable={false}
      keyboard={!busy}
      closable={!busy}
    >
      {entities.length > 1 && (
        <Select
          aria-label="Pháp nhân TPOIL"
          className="mi-entity"
          value={entityId}
          disabled={busy}
          onChange={(id) => {
            setEntityId(id)
            pick("")
            setAdding(false)
            stage({})
            change(connections.find((x) => x.legalEntityId === id && x.active)?.environment ?? "TEST")
          }}
          options={entities.map((e) => ({
            value: e.id,
            label: e.party.name + " · " + (e.party.taxCode || "Thiếu MST"),
          }))}
        />
      )}
      <div className="mi-env-switch">
        <Segmented
          block
          disabled={busy}
          value={tab}
          options={Object.entries(envName).map(([value, label]) => ({
            value,
            label: (
              <Space>
                {label}
                {running === value ? (
                  <CheckCircleFilled aria-label="Đang dùng" style={{ color: "#16834c" }} />
                ) : !scoped.some((x) => x.environment === value) ? (
                  <small>chưa có</small>
                ) : null}
              </Space>
            ),
          }))}
          onChange={(v) => {
            clearPending("new")
            change(v as Env)
            setAdding(false)
            pick("")
          }}
        />
        {running === tab ? (
          <Tag color="green" icon={<CheckCircleFilled />}>
            Đang dùng môi trường này
          </Tag>
        ) : (
          <Popconfirm
            disabled={!profile || busy}
            title={"Chuyển sang dùng " + envName[tab] + "?"}
            description={
              <div style={{ maxWidth: 240 }}>
                {entity?.party.name} sẽ dùng tất cả kết nối {envName[tab]}. Lịch cũ sẽ tắt.
                {automatic ? " Đồng bộ " + profile?.name + " mỗi 15 phút." : ""}
              </div>
            }
            okText={test ? "Dùng thử nghiệm" : "Xác nhận dùng thật"}
            cancelText="Để sau"
            okButtonProps={{ danger: !test }}
            onConfirm={() => profile && activate(profile)}
          >
            <Button
              icon={<SwapOutlined />}
              disabled={!profile || busy}
              type={test ? "default" : "primary"}
              danger={!test}
              title={!profile ? "Lưu kết nối trước khi chuyển" : undefined}
            >
              Chuyển sang dùng {envName[tab]}
            </Button>
          </Popconfirm>
        )}
      </div>
      <div
        className="mi-setup-hint"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          background: test ? "#f0f7ff" : "#fff8e6",
          borderRadius: 6,
        }}
      >
        <div>
          <strong>Lịch tự động · 15 phút</strong>
          <div>
            {test
              ? "Thử nghiệm chỉ đồng bộ thủ công."
              : profile?.active
                ? dirty
                  ? "Chưa lưu thay đổi"
                  : automatic
                    ? "Đang bật · Hóa đơn thật"
                    : "Đang tắt · Hóa đơn thật"
                : automatic
                  ? "Bật khi xác nhận dùng thật."
                  : "Hóa đơn thật · Mặc định tắt."}
          </div>
        </div>
        <Space>
          {dirty && (
            <Button type="primary" loading={busy} onClick={() => saveSchedule(profile!)}>
              Lưu lịch
            </Button>
          )}
          <Switch
            aria-label="Lịch tự động mỗi 15 phút"
            checked={automatic}
            disabled={test || busy}
            onChange={(value) => stage((old) => ({ ...old, [slot]: value }))}
          />
        </Space>
      </div>
      {entities.length === 1 && (
        <div className="mi-entity-name" title={entity?.party.name}>
          {entity?.party.name} · {entity?.party.taxCode || "Thiếu MST"}
        </div>
      )}
      {!entity ? (
        <Alert type="warning" message="Chưa có pháp nhân để kết nối." />
      ) : current && !adding ? (
        <div className="mi-saved">
          <Select
            aria-label="Kết nối đã lưu"
            disabled={busy}
            style={{ width: "100%" }}
            value={current.id}
            onChange={pick}
            options={rows.map((x) => ({ value: x.id, label: x.name + " · " + x.taxCode }))}
          />

          <div className="mi-setup-actions">
            <Button
              disabled={busy}
              onClick={() => {
                clearPending("new")
                setAdding(true)
              }}
            >
              Thêm / kết nối lại
            </Button>
            {current.active && (
              <Button disabled={busy || dirty} onClick={() => onDone(current.id)}>
                Mở kho
              </Button>
            )}
          </div>
        </div>
      ) : (
        <SetupForm
          onBack={current ? () => setAdding(false) : undefined}
          key={tab + entityId}
          environment={tab}
          entity={entity}
          busy={busy}
          setBusy={setBusy}
          onDone={async (id) => {
            await refresh()
            stage((old) => {
              const next = { ...old }
              if (automatic) next[id] = true
              else delete next[id]
              delete next.new
              return next
            })
            pick(id)
            setAdding(false)
            message.success(
              automatic
                ? "Đã lưu kết nối. Xác nhận lịch tự động trước khi sử dụng."
                : "Đã lưu cấu hình " + envName[tab] + ".",
            )
          }}
        />
      )}
    </Modal>
  )
}
function SetupForm({
  onBack,
  environment,
  busy,
  setBusy,
  entity,
  onDone,
}: {
  onBack?: () => void
  environment: Env
  busy: boolean
  setBusy: (v: boolean) => void
  entity?: Entity
  onDone: (id: string) => Promise<void>
}) {
  const [info, setInfo] = useState<Discovery>()

  const [failure, setFailure] = useState("")
  const [form] = Form.useForm()
  const needTax = environment === "TEST" || !entity?.party.taxCode
  async function submit(values: any) {
    setBusy(true)
    setFailure("")
    try {
      if (!info) {
        const data = await post<Discovery>("/discover", { ...values, environment, entityId: entity?.id })
        form.resetFields()
        setInfo(data)
      } else {
        const data = await post<{ id: string }>("/connect", {
          ticket: info.ticket,
          org: values.org,
          from: iso(values.from),
        })
        setInfo(undefined)
        form.resetFields()
        await onDone(data.id)
      }
    } catch (e) {
      setFailure(error(e))
      form.resetFields(["password"])
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      {failure && <Alert type="error" showIcon message={failure} />}
      <Form
        size="small"
        validateMessages={{ required: "Bắt buộc" }}
        form={form}
        layout="vertical"
        onFinish={submit}
        preserve={false}
        disabled={busy}
        autoComplete="off"
      >
        {!info ? (
          <>
            <div className="mi-setup-grid">
              {needTax && (
                <Form.Item
                  name="taxCode"
                  label="MST đăng ký MISA"
                  rules={[
                    { required: true, pattern: /^\d{10}(-?\d{3})?$/, message: "Nhập MST 10 hoặc 13 chữ số" },
                  ]}
                >
                  <Input placeholder={environment === "TEST" ? "MST thử nghiệm" : "MST doanh nghiệp"} />
                </Form.Item>
              )}
              <Form.Item
                className={needTax ? undefined : "mi-wide"}
                name="clientId"
                label="ClientID MISA"
                rules={[{ required: true }]}
              >
                <Input />
              </Form.Item>
              <Form.Item name="username" label="Email hoặc số điện thoại" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item
                name="password"
                label="Mật khẩu MISA"
                tooltip="Chỉ dùng để xác thực lần này."
                rules={[{ required: true }]}
              >
                <Input.Password autoComplete="new-password" />
              </Form.Item>
            </div>
          </>
        ) : (
          <>
            <p>Kết nối lại sẽ tắt lịch cũ. Kiểm tra lịch sau khi lưu.</p>
            <div className="mi-setup-grid">
              <Form.Item name="org" label="Tổ chức" rules={[{ required: true }]}>
                <Select options={info.orgs.map((o) => ({ value: o.id, label: o.name }))} />
              </Form.Item>
              <Form.Item
                name="from"
                label="Lấy hóa đơn từ ngày"
                initialValue={dayjs().startOf("month")}
                rules={[{ required: true }]}
              >
                <DatePicker
                  format="DD/MM/YYYY"
                  disabledDate={(d) =>
                    d.isAfter(dayjs(), "day") || d.isBefore(dayjs().subtract(365, "day"), "day")
                  }
                />
              </Form.Item>
            </div>
          </>
        )}
        <div className="mi-setup-actions">
          {!info && onBack && <Button onClick={onBack}>Quay lại</Button>}
          {info && (
            <Button
              onClick={() => {
                setInfo(undefined)
                setFailure("")
                form.resetFields()
              }}
            >
              Quay lại
            </Button>
          )}
          <Button type="primary" loading={busy} htmlType="submit">
            {info ? "Lưu kết nối" : "Xác thực với MISA"}
          </Button>
        </div>
      </Form>
    </div>
  )
}
type Candidate = {
  canDraft?: boolean
  id: string
  orderNo: string
  kind: "TERM" | "LOT" | "SINGLE"
  date: string
  exact: boolean
  notes: string[]
  lines: {
    name: string
    location?: string
    qty: string
    unit: string
    remaining: string | null
    received: string
    unitPrice?: string
    invoicePrice?: string
  }[]
}
function OrderSuggestions({ source }: { source: RecordRow }) {
  const id = source.id
  const query = useQuery({
    queryKey: ["invoice-orders", id],
    queryFn: () => get<{ message: string; candidates: Candidate[] }>("/" + id + "/suggestions"),
    retry: false,
  })
  if (query.isLoading) return <Spin size="small" />
  if (query.isError)
    return (
      <Alert
        type="warning"
        message="Không tải được gợi ý đơn mua"
        action={<Button onClick={() => query.refetch()}>Thử lại</Button>}
      />
    )
  const paths = { TERM: "/purchase-terms/", LOT: "/commercial-purchases/lots/", SINGLE: "/purchase-orders/" }
  return (
    <section className="mi-matches">
      <strong>Đối chiếu đơn mua</strong>
      <div>{query.data?.message}</div>
      {query.data?.candidates.map((o) => (
        <div className="mi-candidate" key={o.id}>
          <Space wrap>
            <a href={paths[o.kind] + o.id} target="_blank" rel="noopener noreferrer">
              {o.orderNo} ↗
            </a>
            <span>
              {{ TERM: "Mua kỳ hạn", LOT: "Mua lô", SINGLE: "Mua lẻ" }[o.kind]} · {date(o.date)}
            </span>
            {o.canDraft && !source.draft && source.currency === "VND" && (
              <DraftAction source={source} orderId={o.id} orderNo={o.orderNo} term={o.kind === "TERM"} />
            )}
            {o.exact && <Tag color="green">Khớp số liệu</Tag>}
          </Space>
          {o.lines.map((l, i) => (
            <div key={i} className="mi-compare">
              <b>
                {l.name}
                {l.location ? " · " + l.location : ""}
              </b>
              <span>
                Hóa đơn {fmt(l.qty)} {l.unit} · Còn lại trên đơn {fmt(l.remaining)} · Đã nhận {fmt(l.received)}{" "}
                {l.unit}
              </span>
              {l.unitPrice != null && (
                <span>
                  Đơn giá HĐ {fmt(l.invoicePrice)} · Đơn mua {fmt(l.unitPrice)}
                </span>
              )}
            </div>
          ))}
          {o.notes.length > 0 && <div className="mi-notes">{o.notes.join(" ")}</div>}
        </div>
      ))}
      <small>Tối đa 5 đơn. Tạo nháp không ghi sổ hoặc cập nhật công nợ.</small>
    </section>
  )
}
function InvoiceDetail({
  id,
  close,
  onOpen,
  test,
}: {
  test: boolean
  onOpen: (id: string) => void
  id: string
  close: () => void
}) {
  const mobile = useIsMobile()
  const { can } = useCan()
  const {
    data: d,
    isLoading,
    isError,
  } = useQuery({ queryKey: ["input-detail", id], queryFn: () => get<Detail>("/" + id) })
  return (
    <Drawer
      title={d ? "Hóa đơn " + d.series + " · " + d.invoiceNo : "Chi tiết hóa đơn"}
      open
      width={mobile ? "100%" : 800}
      onClose={close}
    >
      {isLoading ? (
        <Spin />
      ) : isError ? (
        <Alert type="error" message="Không tải được chi tiết." />
      ) : (
        d && (
          <>
            <Space wrap>
              {badge(d)}
              <Tag>{date(d.issued)}</Tag>
              {d.hasXml && <Tag color="green">Có XML</Tag>}
              {d.hasPdf && <Tag>Có PDF</Tag>}
            </Space>
            <Typography.Title level={5}>{d.seller}</Typography.Title>
            <p>
              MST bán {d.sellerTax || "—"} · MST mua {d.buyerTax || "—"} · Mẫu {d.template || "—"}
            </p>
            {test && <Tag color="blue">Hóa đơn thử nghiệm</Tag>}
            {!test && can(PERMS.PURCHASES_VIEW) && (
              <InvoiceReview id={id} version={d.updatedAt} attention={d.status !== "OTHER"} onOpen={onOpen} />
            )}
            {!test && can(PERMS.PURCHASES_VIEW) && <OrderSuggestions source={d} />}
            {d.reason && <Alert message={String(d.reason)} type="warning" />}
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
            {mobile ? (
              <MobileList>
                {d.items.map((x, i) => (
                  <MobileListItem
                    key={i}
                    title={x.ItemName}
                    description={fmt(x.Quantity) + " " + (x.UnitName || "") + " × " + fmt(x.UnitPrice)}
                  >
                    <MobileListValues
                      items={[
                        { label: "Chiết khấu", value: fmt(x.DiscountAmount) },
                        { label: "VAT", value: fmt(x.VatAmount) },
                        { label: "Thành tiền", value: fmt(x.Amount) },
                      ]}
                    />
                  </MobileListItem>
                ))}
              </MobileList>
            ) : (
              <CommonTable
                tableKey="input-items-v1"
                size="small"
                dataSource={d.items.map((x, i) => ({ ...x, key: i }))}
                pagination={false}
                scroll={{ x: 860 }}
                columns={[
                  { key: "name", dataIndex: "ItemName", title: "Mặt hàng", width: 200 },
                  { key: "unit", title: "ĐVT", dataIndex: "UnitName", width: 65 },
                  ...["Quantity", "UnitPrice", "DiscountAmount", "VatAmount", "Amount"].map((k, i) => ({
                    key: k,
                    dataIndex: k,
                    title: ["Số lượng", "Đơn giá", "Chiết khấu", "VAT", "Thành tiền"][i],
                    width: 120,
                    align: "right" as const,
                    render: fmt,
                  })),
                ]}
              />
            )}
            {!d.items.length && <p>MISA chưa trả dòng hàng trong dữ liệu đồng bộ.</p>}
            {d.vatRates.map((r, i) => (
              <p key={i}>
                Thuế suất{" "}
                {({ "-1": "Không chịu thuế", "-2": "Không kê khai", "-3": "Khác" } as Record<string, string>)[
                  r.VatRate
                ] ?? r.VatRate + "%"}{" "}
                · Trước thuế {fmt(r.TotalAmountWithoutVat)} · VAT {fmt(r.TotalVATAmount)}
              </p>
            ))}
            {!!d.related.length && <h4>Hóa đơn liên quan</h4>}
            {d.related.map((r, i) => (
              <p key={i}>
                {r.Series} · {r.InvoiceNo} · {date(r.InvoiceDate)}
              </p>
            ))}
            <p>Ngày hạch toán trên MISA · {date(d.accountingDate)}</p>
            <Typography.Text type="secondary">
              Mã trạng thái MISA {d.sourceStatus ?? "—"} · Chữ ký {d.signature ?? "—"} · Rủi ro NCC {d.risk ?? "—"}
            </Typography.Text>
          </>
        )
      )}
    </Drawer>
  )
}
type LocalPlan = { count: number; protected: number; notes: number; digest: string }
type Mode = "selected" | "period" | "all"
function LocalRemoval({
  connection,
  items,
  close,
  done,
}: {
  connection: Connection
  items: RecordRow[]
  close: () => void
  done: () => void
}) {
  const [mode, change] = useState<Mode>(items.length ? "selected" : "period")
  const [range, dates] = useState<[dayjs.Dayjs, dayjs.Dayjs]>()
  const [preview, setPreview] = useState<LocalPlan>()
  const [working, wait] = useState(false)
  const [failure, fail] = useState("")
  const [confirmation, type] = useState("")
  const body = {
    environment: connection.environment,
    mode,
    ...(mode === "selected"
      ? { ids: items.map((x) => x.id) }
      : mode === "period" && range
        ? { from: iso(range[0]), to: iso(range[1]) }
        : {}),
  }
  const required = mode === "all" ? "XÓA " + connection.taxCode : ""
  const route = "/" + connection.id + "/removal/"
  function reset() {
    setPreview(undefined)
    type("")
    fail("")
  }
  async function submit() {
    if (working) return
    wait(true)
    fail("")
    try {
      if (!preview) {
        setPreview(await post<LocalPlan>(route + "preview", body))
        return
      }
      const result = await post<{ deleted: number }>(route + "confirm", { ...body, digest: preview.digest })
      message.success("Đã xóa " + result.deleted + " hóa đơn khỏi TPOIL.")
      done()
    } catch (e) {
      reset()
      fail(error(e))
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      title="Xóa bản lưu trên TPOIL"
      centered
      open
      width={470}
      maskClosable={false}
      closable={!working}
      keyboard={!working}
      onCancel={close}
      footer={
        <Space wrap>
          <Button disabled={working} onClick={close}>
            Hủy
          </Button>
          {preview && (
            <Button disabled={working} onClick={reset}>
              Chọn lại
            </Button>
          )}
          <Button
            type="primary"
            danger={!!preview}
            disabled={
              active(connection) ||
              (preview ? !preview.count || confirmation.trim() !== required : mode === "period" && !range)
            }
            loading={working}
            onClick={submit}
          >
            {preview ? "Xóa " + preview.count + " hóa đơn" : "Xem trước"}
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" style={{ width: "100%" }} size={10}>
        <div>
          <Tag color={connection.environment === "TEST" ? "blue" : "red"}>{envName[connection.environment]}</Tag>
          <strong>{connection.name}</strong> · {connection.taxCode}
        </div>
        <Select
          aria-label="Phạm vi xóa"
          style={{ width: "100%" }}
          value={mode}
          disabled={working || !!preview}
          onChange={(v) => {
            change(v)
            reset()
          }}
          options={[
            { value: "selected", label: "Đã chọn trên trang này (" + items.length + ")", disabled: !items.length },
            { value: "period", label: "Theo ngày hóa đơn" },
            { value: "all", label: "Toàn bộ hóa đơn của kết nối này" },
          ]}
        />
        {mode === "period" && (
          <DatePicker.RangePicker
            style={{ width: "100%" }}
            format="DD/MM/YYYY"
            disabled={working || !!preview}
            value={range ?? null}
            disabledDate={(d) => d.isAfter(dayjs(), "day")}
            onChange={(v) => {
              dates(v?.[0] && v[1] ? [v[0], v[1]] : undefined)
              reset()
            }}
          />
        )}
        {mode === "selected" ? (
          <div>
            {items
              .slice(0, 3)
              .map((x) => x.series + " / " + x.invoiceNo)
              .join(", ")}
            {items.length > 3 ? " và " + (items.length - 3) + " hóa đơn khác" : ""}
          </div>
        ) : (
          <Typography.Text type="secondary">Áp dụng trên mọi trang, bỏ qua bộ lọc danh sách.</Typography.Text>
        )}
        {preview && (
          <Alert
            type={preview.count ? "warning" : "info"}
            showIcon
            message={"Sẽ xóa " + preview.count + " hóa đơn và " + preview.notes + " ghi chú rà soát."}
            description={"Giữ lại " + preview.protected + " hóa đơn có liên kết hoặc trùng chứng từ mua."}
          />
        )}
        <div>
          Chỉ xóa dữ liệu tại TPOIL. Hóa đơn gốc trên MISA và cấu hình kết nối được giữ nguyên. Đồng bộ lại có thể
          tải lại hóa đơn đã xóa.
        </div>
        {preview && !!preview.count && mode === "all" && (
          <label>
            Nhập <strong>{required}</strong> để xác nhận
            <Input disabled={working} value={confirmation} onChange={(e) => type(e.target.value)} />
          </label>
        )}
        {active(connection) && <Alert type="warning" message="Đợi đồng bộ hoàn tất trước khi xóa." />}
        {failure && <Alert type="error" message={failure} />}
      </Space>
    </Modal>
  )
}

export default function InputInvoicesPage() {
  const mobile = useIsMobile(),
    qc = useQueryClient(),
    { can } = useCan()
  const admin = can(PERMS.SYSTEM_RBAC_ADMIN),
    sync = can(PERMS.INPUT_SYNC)
  const [selected, select] = useState(""),
    [opened, setOpened] = useState({ id: "", connection: "" }),
    [panel, show] = useState(""),
    [tool, open] = useState<string | null>(null)
  const [filters, set] = useState<Record<string, string>>({}),
    [page, go] = useState(1),
    [size, resize] = useState(25),
    [busy, wait] = useState(false)
  const [period, setPeriod] = useState<[dayjs.Dayjs, dayjs.Dayjs]>([dayjs().startOf("month"), dayjs()])
  const connections = useQuery({
    queryKey: ["input-connections"],
    queryFn: () => get<{ connections: Connection[]; entities: Entity[] }>("/connections"),
    refetchInterval: (q) => (q.state.data?.connections.some(active) ? 3000 : 60000),
  })
  const options = (connections.data?.connections ?? []).filter((x) => x.active)
  const c = options.find((x) => x.id === selected) ?? options[0],
    last = c?.runs[0]
  const id = opened.connection === c?.id ? opened.id : ""
  const detail = (id: string) => setOpened({ id, connection: c?.id ?? "" })
  const query = { connectionId: c?.id, page, size, ...filters }
  const list = useQuery({
    queryKey: ["input-list", query, last?.id, last?.state, last?.count],
    queryFn: () => get<Result>("", query),
    enabled: !!c,
  })
  const result = list.data
  const [marks, mark] = useState<string[]>([])
  const marked = result?.items.filter((x) => marks.includes(x.id) && !x.draft) ?? []
  const [removing, remove] = useState<{ connection: string; items: RecordRow[] }>()
  function finishRemoval() {
    remove(undefined)
    mark([])
    go(1)
    detail("")
    for (const k of [
      "input-list",
      "input-detail",
      "input-review",
      "input-month",
      "input-options",
      "invoice-orders",
      "input-connections",
    ])
      void qc.invalidateQueries({ queryKey: [k] })
  }
  function apply(changes: Record<string, string | undefined>) {
    mark([])
    const next = { ...filters }
    for (const [k, v] of Object.entries(changes))
      if (v) next[k] = v
      else delete next[k]
    set(next)
    go(1)
  }
  function choose(key: string) {
    mark([])
    select(key)
    set({})
    go(1)
    show("")
    detail("")
  }
  async function action(route: string, data: object) {
    if (!c || busy) return
    wait(true)
    try {
      await post("/" + c.id + "/" + route, data)
      show("")
      await qc.invalidateQueries({ queryKey: ["input-connections"] })
      message.success(route === "sync" ? "Đã xếp lịch đồng bộ" : "Đã cập nhật lịch")
    } catch (e) {
      message.error(error(e))
    } finally {
      wait(false)
    }
  }
  const actions = (
    <Space wrap>
      {c && (
        <Button icon={<HistoryOutlined />} aria-label="Lịch sử đồng bộ" onClick={() => show("history")}>
          {!mobile && "Lịch sử"}
        </Button>
      )}
      {c && sync && (
        <>
          <Button
            disabled={busy || active(c)}
            icon={<CalendarOutlined />}
            aria-label="Lấy lại theo ngày"
            onClick={() => show("period")}
          >
            {!mobile && "Lấy theo ngày"}
          </Button>
          <Button
            className="mi-sync"
            type="primary"
            loading={busy || active(c)}
            icon={<CloudSyncOutlined />}
            onClick={() => action("sync", {})}
          >
            Đồng bộ
          </Button>
        </>
      )}
      {admin && (
        <Button icon={<SettingOutlined />} aria-label="Cấu hình MISA" onClick={() => show("setup")}>
          {(!mobile || !c) && (connections.data?.connections.length ? "Cấu hình MISA" : "Kết nối MISA")}
        </Button>
      )}
    </Space>
  )
  const search = (
    <Input.Search
      key={filters.q}
      defaultValue={filters.q}
      allowClear
      placeholder="Số HĐ, MST, tên hàng, biển số…"
      style={{ width: mobile ? 230 : 285 }}
      onSearch={(q) => apply({ q: q.trim() })}
    />
  )
  const status = (
    <Select
      allowClear
      placeholder="Trạng thái"
      style={{ width: 185 }}
      value={filters.status}
      options={Object.entries(labels).map(([value, label]) => ({ value, label }))}
      onChange={(value) => apply({ status: value })}
    />
  )
  const dates = (
    <DatePicker.RangePicker
      format="DD/MM/YYYY"
      value={filters.from ? [dayjs(filters.from), dayjs(filters.to)] : null}
      onChange={(d) => apply({ from: d?.[0] ? iso(d[0]) : "", to: d?.[1] ? iso(d[1]) : "" })}
    />
  )
  const tags = Object.entries(filters).map(([key, v]) => ({
    key,
    label: key === "status" ? labels[v] : key === "from" ? "Từ " + date(v) : key === "to" ? "Đến " + date(v) : v,
    onClear: () => apply(["from", "to"].includes(key) ? { from: "", to: "" } : { [key]: "" }),
  }))
  const pagination = (
    <Pagination
      size="small"
      simple={mobile}
      current={page}
      pageSize={size}
      total={result?.total || 0}
      showSizeChanger={!mobile}
      pageSizeOptions={[10, 25, 50, 100]}
      onChange={(p, n) => {
        mark([])
        go(n !== size ? 1 : p)
        resize(n)
      }}
    />
  )
  const link = (x: RecordRow) => (
    <Button type="link" className="page-cell-link" onClick={() => detail(x.id)}>
      {x.series} · {x.invoiceNo || "Xem"}
    </Button>
  )
  return (
    <ConfigProvider locale={viVN} componentSize="small">
      <div className="mi-page">
        {connections.isLoading ? (
          <Spin />
        ) : connections.isError ? (
          <Alert
            type="error"
            message="Không tải được kết nối"
            action={<Button onClick={() => connections.refetch()}>Thử lại</Button>}
          />
        ) : !c ? (
          <div className="mi-start">
            <FileSearchOutlined style={{ fontSize: 38, color: "#087d76" }} />
            <h2>Kho hóa đơn đầu vào</h2>
            <p>
              {admin
                ? connections.data?.connections.length
                  ? "Đã lưu cấu hình. Mở Cấu hình MISA để chọn môi trường sử dụng."
                  : "Kết nối tổ chức MISA để xem hóa đơn và theo dõi thay đổi. Dữ liệu đồng bộ chưa ghi sổ."
                : "Quản trị viên chưa kết nối MISA cho hệ thống."}
            </p>
            {actions}
          </div>
        ) : (
          <>
            <div className="mi-head">
              <Space wrap>
                <Select
                  style={{ width: mobile ? 235 : 270 }}
                  value={c.id}
                  onChange={choose}
                  options={options.map((x) => ({
                    value: x.id,
                    label: envName[x.environment] + " · " + x.name + " · " + x.taxCode,
                  }))}
                />
                <Typography.Text type="secondary">
                  {active(c)
                    ? runs[last.state] + " · " + last.count + " HĐ"
                    : c.lastSync
                      ? "Đã đồng bộ " + dayjs(c.lastSync).format("HH:mm DD/MM/YYYY")
                      : "Chưa đồng bộ từ " + date(c.fromDate)}
                </Typography.Text>
                {admin && (
                  <Button
                    danger
                    icon={<DeleteOutlined />}
                    disabled={busy || active(c)}
                    onClick={() => remove({ connection: c.id, items: marked })}
                  >
                    {marked.length ? "Xóa đã chọn (" + marked.length + ")" : "Xóa bản lưu"}
                  </Button>
                )}
                {c.environment === "TEST" && <Tag color="blue">Thử nghiệm · Thủ công</Tag>}
                {c.environment === "PRODUCTION" && can(PERMS.PURCHASES_VIEW) && (
                  <MonthReview key={c.id} connection={c.id} onOpen={detail} />
                )}
                {admin && c.environment === "PRODUCTION" ? (
                  <Space>
                    <Switch
                      disabled={busy}
                      checked={c.automatic}
                      onChange={(automatic) => action("automatic", { automatic })}
                    />
                    Lịch tự động · 15 phút
                  </Space>
                ) : (
                  c.automatic && <Tag color="cyan">Tự động 15 phút</Tag>
                )}
              </Space>
              {!mobile && actions}
            </div>
            {last?.error && (
              <Alert
                type="error"
                showIcon
                message={last.error}
                description="Kiểm tra lịch sử trước khi chạy lại. Tác vụ lỗi có thể đã lưu một phần dữ liệu."
              />
            )}
            <div className="mi-counts">
              {[
                ["", "Tất cả", result?.all],
                ["ATTENTION", "Cần xem", result?.attention],
                ["NO_XML", "Thiếu XML", result?.missing],
              ].map(([key, name, n]) => (
                <button
                  key={key}
                  aria-pressed={(filters.status || "") === key}
                  onClick={() => apply({ status: String(key) })}
                >
                  {name}
                  <b>{n ?? "—"}</b>
                </button>
              ))}
            </div>
            {!mobile && (
              <Space wrap>
                {search}
                {dates}
                {status}
                {!!tags.length && (
                  <Button
                    type="link"
                    onClick={() => {
                      set({})
                      go(1)
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                )}
              </Space>
            )}
            <MobileActiveFilters items={tags} />
            {list.isError ? (
              <Alert
                type="error"
                message={error(list.error)}
                action={<Button onClick={() => list.refetch()}>Thử lại</Button>}
              />
            ) : mobile ? (
              <Spin spinning={list.isFetching}>
                <MobileList>
                  {result?.items.map((r) => (
                    <MobileListItem
                      key={r.id}
                      title={
                        admin ? (
                          <Space>
                            <Checkbox
                              aria-label={"Chọn " + r.invoiceNo}
                              disabled={!!r.draft}
                              checked={marks.includes(r.id)}
                              onChange={(e) =>
                                mark(e.target.checked ? [...marks, r.id] : marks.filter((k) => k !== r.id))
                              }
                            />
                            {link(r)}
                          </Space>
                        ) : (
                          link(r)
                        )
                      }
                      status={badge(r)}
                      description={r.seller}
                      details={
                        <>
                          <p>{r.sellerTax}</p>
                          <Button onClick={() => detail(r.id)}>Xem chi tiết</Button>
                        </>
                      }
                    >
                      <MobileListValues
                        items={[
                          { label: "Ngày", value: date(r.issued) },
                          { label: r.currency, value: fmt(r.total) },
                        ]}
                      />
                    </MobileListItem>
                  ))}
                </MobileList>
                {!result?.items.length && <Empty description="Chưa có hóa đơn phù hợp" />}
              </Spin>
            ) : (
              <CommonTable<RecordRow>
                size="small"
                tableKey="purchase-input-v1"
                rowKey="id"
                rowSelection={
                  admin
                    ? {
                        selectedRowKeys: marked.map((x) => x.id),
                        onChange: (keys) => mark(keys.map(String)),
                        getCheckboxProps: (r) => ({ disabled: !!r.draft }),
                      }
                    : undefined
                }
                loading={list.isFetching}
                dataSource={result?.items || []}
                pagination={false}
                scroll={{ x: 1180 }}
                onRow={(r) => ({
                  onClick: (event) => {
                    if (!(event.target as HTMLElement).closest(".ant-table-selection-column")) detail(r.id)
                  },
                  style: { cursor: "pointer" },
                })}
                locale={{
                  emptyText: (
                    <Empty description={last ? "Chưa có hóa đơn phù hợp" : "Bấm Đồng bộ để lấy hóa đơn từ MISA"} />
                  ),
                }}
                columnTools={{
                  seller: {
                    label: "Nhà cung cấp",
                    active: !!filters.seller,
                    render: (close) => (
                      <TextColumnFilter
                        label="Nhà cung cấp"
                        value={filters.seller}
                        close={close}
                        onApply={(seller) => apply({ seller })}
                      />
                    ),
                  },
                  issued: {
                    label: "Ngày hóa đơn",
                    active: !!filters.from,
                    render: (close) => (
                      <DateColumnFilter
                        from={filters.from}
                        to={filters.to}
                        close={close}
                        onApply={(from, to) => apply({ from, to })}
                      />
                    ),
                  },
                }}
                columns={[
                  {
                    key: "number",
                    title: "Ký hiệu · Số HĐ",
                    fixed: "left",
                    width: 185,
                    render: (_, r) => link(r),
                  },
                  { key: "issued", title: "Ngày HĐ", width: 115, dataIndex: "issued", render: date },
                  {
                    key: "seller",
                    title: "Nhà cung cấp",
                    width: 260,
                    render: (_, r) => (
                      <>
                        <strong>{r.seller}</strong>
                        <div className="data-grid-sub">{r.sellerTax}</div>
                      </>
                    ),
                  },
                  ...["net", "vat", "total"].map((key, i) => ({
                    key,
                    dataIndex: key,
                    title: ["Trước thuế", "VAT", "Tổng tiền"][i],
                    width: 145,
                    align: "right" as const,
                    render: (v: string, r: RecordRow) =>
                      i === 2 ? (
                        <b>
                          {fmt(v)} {r.currency}
                        </b>
                      ) : (
                        fmt(v)
                      ),
                  })),
                  {
                    key: "docs",
                    title: "Tệp trên MISA",
                    width: 130,
                    render: (_, r) => [r.hasXml && "XML", r.hasPdf && "PDF"].filter(Boolean).join(" · ") || "—",
                  },
                  { key: "state", title: "Phân loại", width: 168, render: (_, r) => badge(r) },
                ]}
              />
            )}
            {mobile ? (
              <MobileListToolbar
                tools={[
                  { key: "q", label: "Tìm", icon: <SearchOutlined />, active: !!filters.q, content: search },
                  {
                    key: "filter",
                    label: "Lọc",
                    icon: <FilterOutlined />,
                    active: tags.length > 0,
                    content: (
                      <Space direction="vertical">
                        {dates}
                        {status}
                      </Space>
                    ),
                  },
                ]}
                openTool={tool}
                onToolChange={open}
                actions={actions}
                summary={(result?.total ?? 0) + " HĐ"}
                pagination={pagination}
              />
            ) : (
              <div className="mi-head">
                <span>{result?.total ?? 0} hóa đơn</span>
                {pagination}
              </div>
            )}
          </>
        )}
        {admin && c && removing?.connection === c.id && (
          <LocalRemoval
            key={c.id}
            connection={c}
            items={removing.items}
            close={() => remove(undefined)}
            done={finishRemoval}
          />
        )}
        {panel === "setup" && (
          <Setup
            initial={c}
            onActivated={(key) => {
              select(key)
              set({})
              go(1)
              detail("")
              void qc.invalidateQueries({ queryKey: ["invoice-orders"] })
              void qc.invalidateQueries({ queryKey: ["input-options"] })
            }}
            connections={connections.data?.connections ?? []}
            refresh={async () => (await connections.refetch({ throwOnError: true })).data?.connections ?? []}
            entities={connections.data?.entities || []}
            onCancel={() => show("")}
            onDone={(key) => {
              choose(key)
              void qc.invalidateQueries({ queryKey: ["invoice-orders"] })
              void qc.invalidateQueries({ queryKey: ["input-options"] })
            }}
          />
        )}
        {panel === "history" && (
          <Drawer title="6 lượt đồng bộ gần nhất" open onClose={() => show("")}>
            {!c?.runs.length && <Empty description="Chưa đồng bộ" />}
            {c?.runs.map((r) => (
              <div key={r.id} className="mi-run">
                <Tag>{runs[r.state]}</Tag>
                {dayjs(r.createdAt).format("HH:mm DD/MM/YYYY")} · {r.count} HĐ
                <p>
                  {r.byDate ? "Ngày hóa đơn" : "Ngày thay đổi"} · {date(r.fromDate)} – {date(r.toDate)}
                </p>
                {r.error && <Typography.Text type="danger">{r.error}</Typography.Text>}
              </div>
            ))}
          </Drawer>
        )}
        {panel === "period" && (
          <Modal
            open
            title="Lấy lại theo ngày hóa đơn"
            okText="Đồng bộ"
            confirmLoading={busy}
            onCancel={() => show("")}
            onOk={() => action("sync", { from: iso(period[0]), to: iso(period[1]) })}
          >
            <p>
              Hóa đơn đã có sẽ được cập nhật theo mã MISA. Với hóa đơn không mã gửi theo bảng tổng hợp, hãy lấy dữ
              liệu từ cơ quan thuế trên MISA trước khi chọn cả tháng trước.
            </p>
            <DatePicker.RangePicker
              format="DD/MM/YYYY"
              allowClear={false}
              value={period}
              onChange={(p) => {
                if (p?.[0] && p[1]) setPeriod([p[0], p[1]])
              }}
              disabledDate={(d) => d.isAfter(dayjs(), "day")}
            />
          </Modal>
        )}
        {id && c && (
          <InvoiceDetail
            test={c?.environment === "TEST"}
            key={id}
            onOpen={detail}
            id={id}
            close={() => detail("")}
          />
        )}
      </div>
    </ConfigProvider>
  )
}
