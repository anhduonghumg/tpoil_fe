import { useState } from "react"
import {
  Alert,
  Button,
  Collapse,
  DatePicker,
  Drawer,
  Empty,
  Input,
  Pagination,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
  message,
} from "antd"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import dayjs from "dayjs"
import { http } from "../../shared/lib/http"
import { useCan } from "../../shared/authz/useCan"
import { PERMS } from "../../shared/authz/perms"
import { CommonTable } from "../../shared/ui/CommonTable"
import { MobileList, MobileListItem } from "../../shared/ui/MobileList"
import { useIsMobile } from "../../shared/ui/mobile"

const base = "/input-invoices/review/"
const get = async <T,>(path: string, params?: object) =>
  (await http.get<{ data: T }>(base + path, { params })).data.data
type Review = {
  version: string
  lines: { line: number; name: string; unit: string; productId?: string }[]
  products: { id: string; name: string; code: string; uom: string }[]
  related: { id?: string; label: string }[]
  history: { id: string; current: boolean; reviewed: boolean; note: string; createdAt: string }[]
}
type Open = { onOpen: (id: string) => void }
export function InvoiceReview({
  id,
  version,
  onOpen,
  attention,
}: Open & { id: string; version: string; attention: boolean }) {
  const { can } = useCan()
  const write = can(PERMS.PURCHASES_UPDATE) || can(PERMS.SYSTEM_RBAC_ADMIN)
  const qc = useQueryClient()
  const [note, setNote] = useState("")
  const [selected, select] = useState<Record<number, string>>({})
  const q = useQuery({ queryKey: ["input-review", id, version], queryFn: () => get<Review>(id) })
  const d = q.data
  const mutation = useMutation({
    mutationFn: ({ path, body }: { path: string; body: object }) =>
      http.post(base + id + "/" + path, { ...body, version }),
    onSuccess: (_, v) => {
      if (v.path === "note") setNote("")
      else select({})
      message.success(v.path === "note" ? "Đã lưu rà soát" : "Đã cập nhật quy tắc khớp hàng")
    },
    onError: () => message.error("Không lưu được. Kiểm tra lại hóa đơn và quy tắc hiện tại."),
    onSettled: () =>
      Promise.all(
        ["input-review", "input-detail", "input-month", "invoice-orders", "input-options"].map((k) =>
          qc.invalidateQueries({ queryKey: [k] }),
        ),
      ),
  })
  if (q.isError)
    return (
      <Alert
        type="warning"
        message="Không tải được lịch sử rà soát"
        action={<Button onClick={() => q.refetch()}>Thử lại</Button>}
      />
    )
  if (!d) return <Spin />
  if (d.version !== version)
    return (
      <Alert
        type="warning"
        message="Hóa đơn vừa thay đổi"
        action={<Button onClick={() => qc.invalidateQueries({ queryKey: ["input-detail", id] })}>Tải lại</Button>}
      />
    )
  const last = d.history[0]
  const reviewed = last?.current && last.reviewed
  const save = (reviewed: boolean) => mutation.mutate({ path: "note", body: { note, reviewed, last: last?.id } })
  return (
    <div style={{ marginBlock: 12 }}>
      {d.related.map((r, i) =>
        r.id ? (
          <Button type="link" key={i} onClick={() => onOpen(r.id!)}>
            Mở {r.label}
          </Button>
        ) : null,
      )}
      <Collapse
        size="small"
        defaultActiveKey={attention ? ["notes"] : []}
        items={[
          {
            key: "notes",
            label: (
              <Space>
                Rà soát hóa đơn
                <Tag color={reviewed ? "green" : "orange"}>
                  {reviewed ? "Đã xem" : last && !last.current ? "Nguồn đã đổi" : "Chưa hoàn tất"}
                </Tag>
              </Space>
            ),
            children: (
              <>
                {write && (
                  <Space direction="vertical" style={{ width: "100%" }}>
                    <Input.TextArea
                      rows={2}
                      maxLength={500}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Ghi lý do, số hóa đơn thay thế hoặc việc cần xử lý"
                    />
                    <Space wrap>
                      <Button disabled={!note.trim() || mutation.isPending} onClick={() => save(false)}>
                        {reviewed ? "Mở lại" : "Lưu ghi chú"}
                      </Button>
                      <Button
                        type="primary"
                        disabled={!note.trim() || mutation.isPending}
                        onClick={() => save(true)}
                      >
                        Xác nhận đã xem
                      </Button>
                    </Space>
                    <Typography.Text type="secondary">
                      Chỉ lưu nội bộ. Các chênh lệch với chứng từ mua vẫn cần xử lý.
                    </Typography.Text>
                  </Space>
                )}
                {d.history.length > 0 && <h4>Nhật ký · 20 mục gần nhất</h4>}
                {d.history.map((h) => (
                  <p key={h.id} style={{ overflowWrap: "anywhere" }}>
                    <Tag>{h.current ? (h.reviewed ? "Đã xem" : "Đang xử lý") : "Phiên bản cũ"}</Tag>
                    {dayjs(h.createdAt).format("DD/MM/YYYY HH:mm")} · {h.note}
                  </p>
                ))}
              </>
            ),
          },
          ...(d.lines.length
            ? [
                {
                  key: "mapping",
                  label: "Ghi nhớ mặt hàng theo nhà cung cấp",
                  children: (
                    <>
                      <Typography.Text type="secondary">
                        Áp dụng cho cùng pháp nhân, MST bên bán, tên hàng và đơn vị. Không sửa bản nháp đã tạo.
                      </Typography.Text>
                      {d.lines.map((l) => {
                        const value = selected[l.line] ?? l.productId
                        return (
                          <div key={l.line} style={{ marginTop: 10 }}>
                            <strong>
                              {l.name} · {l.unit}
                            </strong>
                            <Select
                              disabled={!write || mutation.isPending}
                              allowClear
                              showSearch
                              optionFilterProp="label"
                              style={{ width: "100%", marginBlock: 6 }}
                              placeholder="Tìm mã hoặc tên hàng"
                              options={d.products
                                .filter((p) => p.uom === l.unit)
                                .map((p) => ({ value: p.id, label: p.code + " · " + p.name }))}
                              value={value || undefined}
                              onChange={(v) => select({ ...selected, [l.line]: v ?? "" })}
                            />
                            {write && (value || undefined) !== l.productId && (
                              <Popconfirm
                                title={value ? "Áp dụng cho các hóa đơn cùng quy tắc?" : "Bỏ quy tắc này?"}
                                onConfirm={() =>
                                  mutation.mutateAsync({
                                    path: "alias",
                                    body: { line: l.line, productId: value || undefined, previous: l.productId },
                                  })
                                }
                              >
                                <Button disabled={mutation.isPending}>{value ? "Ghi nhớ" : "Bỏ ghi nhớ"}</Button>
                              </Popconfirm>
                            )}
                          </div>
                        )
                      })}
                    </>
                  ),
                },
              ]
            : []),
        ]}
      />
    </div>
  )
}
const labels = {
  open: "Chưa ghép",
  missing: "Thiếu hóa đơn theo phiếu nhận",
  check: "Cần kiểm tra",
  local: "Chỉ có ở nội bộ hoặc trùng",
  draft: "Nháp",
  posted: "Đã ghi sổ",
  term: "TERM",
  done: "Đã rà soát",
}
type Entry = {
  title: string
  supplier: string
  detail: string
  inputId?: string
  orderId?: string
  kind?: "TERM" | "LOT" | "SINGLE"
}
type Report = {
  count: number
  total: string
  vat: string
  excluded: number
  lastSync?: string
  fromDate: string
  counts: Record<string, number>
  rows: Entry[]
}
const fmt = (x: string) => Number(x).toLocaleString("vi-VN", { maximumFractionDigits: 2 })
export function MonthReview({ connection, onOpen }: Open & { connection: string }) {
  const mobile = useIsMobile()
  const [open, toggle] = useState(false)
  const [month, setMonth] = useState(dayjs().format("YYYY-MM"))
  const [group, setGroup] = useState("open")
  const [page, setPage] = useState(1)
  const params = { month, group, page }
  const q = useQuery({
    queryKey: ["input-month", connection, params],
    enabled: open,
    queryFn: () => get<Report>("month/" + connection, params),
  })
  const d = q.data
  const title = (x: Entry) =>
    x.inputId ? (
      <Button
        type="link"
        className="page-cell-link"
        onClick={() => {
          toggle(false)
          onOpen(x.inputId!)
        }}
      >
        {x.title}
      </Button>
    ) : x.orderId && x.kind ? (
      <a
        href={
          { TERM: "/purchase-terms/", LOT: "/commercial-purchases/lots/", SINGLE: "/purchase-orders/" }[x.kind] +
          x.orderId
        }
      >
        {x.title}
      </a>
    ) : (
      x.title
    )
  return (
    <>
      <Button onClick={() => toggle(true)}>Đối soát tháng</Button>
      <Drawer
        title="Đối soát tháng"
        open={open}
        width={mobile ? "100%" : 850}
        onClose={() => toggle(false)}
        footer={
          <Pagination
            size="small"
            simple
            current={page}
            pageSize={20}
            total={d?.counts[group] ?? 0}
            onChange={setPage}
            showSizeChanger={false}
          />
        }
      >
        <Space direction="vertical" style={{ width: "100%" }} size="middle">
          <DatePicker
            picker="month"
            allowClear={false}
            value={dayjs(month + "-01")}
            format="MM/YYYY"
            onChange={(v) => {
              setMonth(v.format("YYYY-MM"))
              setPage(1)
            }}
          />
          {q.isError ? (
            <Alert
              type="error"
              message="Không tải được báo cáo"
              action={<Button onClick={() => q.refetch()}>Thử lại</Button>}
            />
          ) : !d ? (
            <Spin />
          ) : (
            <>
              <div>
                <strong>
                  {d.count} hóa đơn MISA · {fmt(d.total)} ₫
                </strong>
                <br />
                VAT {fmt(d.vat)} ₫
                <br />
                <Typography.Text type="secondary">
                  Tổng chỉ gồm hóa đơn VND trạng thái thông thường. Loại khỏi tổng {d.excluded} hóa đơn.
                </Typography.Text>
              </div>
              <Alert
                type={!d.lastSync || d.fromDate > month + "-01" ? "warning" : "info"}
                message={
                  d.lastSync
                    ? "Đồng bộ gần nhất " +
                      dayjs(d.lastSync).format("HH:mm DD/MM/YYYY") +
                      " · Lấy từ " +
                      dayjs(d.fromDate).format("DD/MM/YYYY")
                    : "Chưa đồng bộ MISA"
                }
                description="Đối chiếu cùng tháng theo MST, ký hiệu và số hóa đơn. TERM chỉ đối chiếu định danh. Số liệu phản ánh dữ liệu hiện có."
              />
              <Select
                style={{ width: "100%" }}
                value={group}
                onChange={(v) => {
                  setGroup(v)
                  setPage(1)
                }}
                options={Object.entries(labels).map(([value, label]) => ({
                  value,
                  label: label + " (" + d.counts[value] + ")",
                }))}
              />
              {group === "missing" && (
                <Alert
                  type="warning"
                  message="Số lượng ước tính trên phiếu đã xác nhận"
                  description="Tính cả hóa đơn nháp. Ưu tiên liên kết trực tiếp, sau đó phân bổ theo dòng đơn mua từ phiếu cũ nhất. TERM tính theo lít thực tế trên phiếu."
                />
              )}
              {!d.rows.length ? (
                <Empty description="Không có dòng nào trong nhóm này" />
              ) : mobile ? (
                <MobileList>
                  {d.rows.map((x, i) => (
                    <MobileListItem key={i} title={title(x)} description={x.supplier}>
                      <div>{x.detail}</div>
                    </MobileListItem>
                  ))}
                </MobileList>
              ) : (
                <CommonTable
                  size="small"
                  tableKey="input-month-v1"
                  pagination={false}
                  dataSource={d.rows.map((x, key) => ({ ...x, key }))}
                  columns={[
                    { key: "title", title: "Chứng từ", render: (_, x) => title(x) },
                    { key: "supplier", title: "Nhà cung cấp", dataIndex: "supplier" },
                    { key: "detail", title: "Đối chiếu", dataIndex: "detail" },
                  ]}
                />
              )}
            </>
          )}
        </Space>
      </Drawer>
    </>
  )
}
