import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Alert, Button, Empty, Input, Modal, Popconfirm, Space, Spin, Tag, message } from "antd"
import { FileSearchOutlined } from "@ant-design/icons"
import dayjs from "dayjs"
import { useCan } from "../../shared/authz/useCan"
import { PERMS } from "../../shared/authz/perms"
import { http } from "../../shared/lib/http"
import { extractApiError } from "../../shared/lib/httpError"
import { useInvalidateSupplierInvoice } from "../purchases/hooks"
import { MobileList, MobileListItem, MobileListValues } from "../../shared/ui/MobileList"
type Line = { name: string; qty: string; unit: string; location?: string; remaining?: string; received: string }
type Source = {
  id: string
  invoiceNo: string
  series: string
  issued: string
  updatedAt: string
  total: string
  match?: { canDraft: boolean; notes: string[]; lines: Line[] }
}
type Pending = {
  id: string
  changed: boolean
  snapshot: {
    invoiceNo: string
    series: string
    issued: string
    net: string
    vat: string
    total: string
    lines: Line[]
  }
}
const money = (v: string) => Number(v).toLocaleString("vi-VN", { maximumFractionDigits: 6 })
const summary = (x: Pick<Source, "invoiceNo" | "series" | "issued" | "total">) =>
  x.series + " · " + x.invoiceNo + " · " + dayjs(x.issued).format("DD/MM/YYYY") + " · " + money(x.total) + " đ"
function useInvoiceRights() {
  const { can } = useCan()
  const read = can(PERMS.PURCHASES_VIEW) && (can(PERMS.INPUT_VIEW) || can(PERMS.INPUT_SYNC))
  return { read, write: read && can(PERMS.PURCHASES_UPDATE) }
}
function useReload() {
  const qc = useQueryClient()
  const refresh = useInvalidateSupplierInvoice()
  return async () => {
    await Promise.all([
      refresh(),
      ...["input-list", "input-detail", "invoice-orders", "input-options", "term-pending"].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    ])
  }
}
export function DraftAction({
  source,
  orderId,
  orderNo,
  term,
  onDone,
}: {
  source: Pick<Source, "id" | "updatedAt" | "invoiceNo" | "series" | "issued" | "total">
  orderId: string
  orderNo: string
  term: boolean
  onDone?: () => void
}) {
  const { write } = useInvoiceRights()
  const refresh = useReload()
  const [busy, setBusy] = useState(false)
  if (!write) return null
  async function save() {
    if (busy) return
    setBusy(true)
    try {
      await http.post("/input-invoices/" + source.id + "/draft", { orderId, version: source.updatedAt })
      await refresh()
      message.success(term ? "Đã lưu vào mục chờ kiểm tra TERM." : "Đã tạo hóa đơn nháp trong hồ sơ " + orderNo)
      onDone?.()
    } catch (e) {
      message.error(extractApiError(e).message || "Không thể lưu nháp")
      await refresh()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Popconfirm
      title={(term ? "Lưu bản chờ cho " : "Tạo nháp cho ") + orderNo + "?"}
      description={
        <div style={{ maxWidth: 300 }}>
          {summary(source)}
          <br />
          {term
            ? "Chưa cập nhật phiếu nhận, lít 15 hoặc bảng giá."
            : "Chưa ghi sổ, chưa cập nhật tồn kho và công nợ."}
        </div>
      }
      onConfirm={save}
      okText="Xác nhận"
      cancelText="Hủy"
      okButtonProps={{ loading: busy }}
    >
      <Button type="primary" size="small" loading={busy}>
        {term ? "Lưu chờ TERM" : "Tạo nháp"}
      </Button>
    </Popconfirm>
  )
}
function Lines({ lines }: { lines: Line[] }) {
  return (
    <>
      {lines.map((l, i) => (
        <div key={i}>
          {l.name} {l.location ? " · " + l.location : ""} · {money(l.qty)} {l.unit}
          {l.remaining != null ? " / còn " + money(l.remaining) + " " + l.unit : ""} · Đã nhận {money(l.received)}{" "}
          {l.unit}
        </div>
      ))}
    </>
  )
}
export function InputDraftPicker({
  orderId,
  term = false,
  onSaved,
}: {
  orderId: string
  term?: boolean
  onSaved?: () => void
}) {
  const { write } = useInvoiceRights()
  const [open, setOpen] = useState(false)
  const [q, search] = useState("")
  const query = useQuery({
    queryKey: ["input-options", orderId, q],
    queryFn: async () =>
      (
        await http.get<{ data: { orderNo: string; options: Source[] } }>(
          "/input-invoices/orders/" + orderId + "/options",
          { params: { q } },
        )
      ).data.data,
    enabled: open && write,
    retry: false,
  })
  if (!write) return null
  const close = () => {
    setOpen(false)
    search("")
  }
  return (
    <>
      <Button size="small" icon={<FileSearchOutlined />} onClick={() => setOpen(true)}>
        Chọn từ MISA
      </Button>
      <Modal
        open={open}
        title={"Hóa đơn MISA · " + (query.data?.orderNo || "Đơn mua")}
        width={690}
        onCancel={close}
        footer={null}
        destroyOnHidden
      >
        <p>Hiển thị tối đa 50 hóa đơn mới nhất cùng MST và pháp nhân. Tìm theo số để xem hóa đơn cũ hơn.</p>
        <Input.Search
          size="small"
          allowClear
          placeholder="Số hóa đơn, ký hiệu, mặt hàng…"
          onSearch={(v) => search(v.trim())}
        />
        {query.isFetching ? (
          <Spin />
        ) : query.isError ? (
          <Alert type="warning" message={extractApiError(query.error).message} />
        ) : !query.data?.options.length ? (
          <Empty description="Chưa có hóa đơn phù hợp. Kiểm tra kỳ đồng bộ hoặc MST." />
        ) : (
          <div style={{ maxHeight: "55vh", overflowY: "auto", marginTop: 12 }}>
            <MobileList>
              {query.data.options.map((x) => (
                <MobileListItem
                  key={x.id}
                  title={summary(x)}
                  status={
                    x.match?.canDraft ? (
                      <DraftAction
                        source={x}
                        orderId={orderId}
                        orderNo={query.data.orderNo}
                        term={term}
                        onDone={() => {
                          close()
                          onSaved?.()
                        }}
                      />
                    ) : (
                      <Tag color="orange">Cần kiểm tra</Tag>
                    )
                  }
                >
                  {x.match ? (
                    <>
                      <Lines lines={x.match.lines} />
                      <div style={{ color: "#975200" }}>{x.match.notes.join(" ")}</div>
                    </>
                  ) : (
                    "Không xác định được dòng hàng khớp với đơn."
                  )}
                </MobileListItem>
              ))}
            </MobileList>
          </div>
        )}
      </Modal>
    </>
  )
}
export function TermInputDrafts({ orderId }: { orderId: string }) {
  const { read, write } = useInvoiceRights()
  const refresh = useReload()
  const query = useQuery({
    queryKey: ["term-pending", orderId],
    queryFn: async () =>
      (await http.get<{ data: Pending[] }>("/input-invoices/orders/" + orderId + "/pending")).data.data,
    enabled: read && !!orderId,
  })
  if (!read) return null
  return (
    <section style={{ padding: 12, marginBottom: 10, background: "white" }}>
      <Space wrap>
        <strong>Hóa đơn MISA chờ kiểm tra</strong>
        <InputDraftPicker orderId={orderId} term />
      </Space>
      {query.isError ? (
        <Alert type="error" message="Không tải được bản chờ TERM" />
      ) : query.isLoading ? (
        <Spin />
      ) : (
        <MobileList>
          {query.data?.map(({ id, snapshot: x, changed }) => (
            <MobileListItem
              key={id}
              title={summary(x)}
              description={<Lines lines={x.lines} />}
              status={changed ? <Tag color="red">Nguồn đã đổi</Tag> : null}
            >
              <MobileListValues
                items={[
                  { label: "Trước thuế", value: money(x.net) + " đ" },
                  { label: "VAT", value: money(x.vat) + " đ" },
                ]}
              />
              {write && (
                <Popconfirm
                  title="Gỡ bản chờ khỏi đơn? Hóa đơn MISA vẫn được giữ."
                  onConfirm={async () => {
                    try {
                      await http.delete("/input-invoices/orders/" + orderId + "/pending/" + id)
                      await refresh()
                    } catch (e) {
                      message.error(extractApiError(e).message)
                    }
                  }}
                  okText="Gỡ"
                  cancelText="Hủy"
                >
                  <Button type="link" size="small">
                    Gỡ bản chờ
                  </Button>
                </Popconfirm>
              )}
            </MobileListItem>
          ))}
        </MobileList>
      )}
    </section>
  )
}
