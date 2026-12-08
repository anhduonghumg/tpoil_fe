import React, { useState } from "react"
import { Button, DatePicker, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Switch, Tabs, Tag, Tooltip, Typography, message } from "antd"
import type { ColumnsType } from "antd/es/table"
import dayjs, { type Dayjs } from "dayjs"
import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons"
import { CommonTable } from "../../../shared/ui/CommonTable"
import { notifyApiError } from "../../../shared/lib/notification"
import {
  useCreateVatRate,
  useDeleteVatRate,
  useDeleteVatRatePeriod,
  useSaveVatRatePeriod,
  useUpdateVatRate,
  useVatRatePeriods,
  useVatRates,
} from "../hooks"
import { VAT_KIND_OPTIONS, vatInvoiceLabel } from "../types"
import type { UpsertVatRatePayload, VatRate, VatRatePeriod } from "../types"

type PeriodFormValues = { vatRateId: string; effectiveFrom: Dayjs; effectiveTo?: Dayjs | null; note?: string }

const kindLabel = (rate: Pick<VatRate, "kind" | "isExempt">) =>
  VAT_KIND_OPTIONS.find((option) => option.value === (rate.kind ?? (rate.isExempt ? "KCT" : "RATE")))?.label ?? ""
const rateLabel = (rate: Pick<VatRate, "rate" | "isExempt" | "name" | "kind">) =>
  rate.isExempt ? `${rate.name} — ${kindLabel(rate)}` : `${Number(rate.rate)}%`
const dateLabel = (value?: string | null) => (value ? dayjs(value).format("DD/MM/YYYY") : "")

/** Trạng thái của một mốc so với hôm nay. */
function periodState(period: VatRatePeriod) {
  const today = dayjs().format("YYYY-MM-DD")
  const from = period.effectiveFrom.slice(0, 10)
  const to = period.effectiveTo?.slice(0, 10)
  if (from > today) return { color: "blue", text: "Sắp áp dụng" }
  if (to && to < today) return { color: "default", text: "Đã hết hiệu lực" }
  return { color: "green", text: "Đang áp dụng" }
}

export default function TaxRatesPage() {
  const [tab, setTab] = useState("rates")
  const [form] = Form.useForm<UpsertVatRatePayload>()
  const [periodForm] = Form.useForm<PeriodFormValues>()
  const [editing, setEditing] = useState<VatRate | null>(null)
  const [open, setOpen] = useState(false)
  const [editingPeriod, setEditingPeriod] = useState<VatRatePeriod | null>(null)
  const [periodOpen, setPeriodOpen] = useState(false)
  const ratesQuery = useVatRates()
  const periodsQuery = useVatRatePeriods()
  const create = useCreateVatRate()
  const update = useUpdateVatRate()
  const remove = useDeleteVatRate()
  const savePeriod = useSaveVatRatePeriod()
  const removePeriod = useDeleteVatRatePeriod()
  const rates = ratesQuery.data ?? []
  const periods = periodsQuery.data ?? []

  const close = () => {
    setOpen(false)
    setEditing(null)
    form.resetFields()
  }

  const openCreate = () => {
    setEditing(null)
    form.setFieldsValue({ kind: "RATE", rate: 10, isActive: true, sortOrder: 0 })
    setOpen(true)
  }

  const openEdit = (row: VatRate) => {
    setEditing(row)
    form.setFieldsValue({
      name: row.name,
      rate: Number(row.rate),
      kind: row.kind ?? (row.isExempt ? "KCT" : "RATE"),
      isActive: row.isActive,
      sortOrder: row.sortOrder,
    })
    setOpen(true)
  }

  const save = async () => {
    const values = await form.validateFields()
    const payload = { ...values, rate: values.kind === "RATE" ? Number(values.rate) : 0 }
    try {
      if (editing) await update.mutateAsync({ id: editing.id, data: payload })
      else await create.mutateAsync(payload)
      message.success("Đã lưu mức thuế")
      close()
    } catch (error) {
      notifyApiError(error, "Lưu mức thuế thất bại")
    }
  }

  const openPeriod = (row?: VatRatePeriod) => {
    setEditingPeriod(row ?? null)
    periodForm.resetFields()
    periodForm.setFieldsValue(
      row
        ? {
            vatRateId: row.vatRateId,
            effectiveFrom: dayjs(row.effectiveFrom),
            effectiveTo: row.effectiveTo ? dayjs(row.effectiveTo) : null,
            note: row.note ?? undefined,
          }
        : { effectiveFrom: dayjs() },
    )
    setPeriodOpen(true)
  }

  const closePeriod = () => {
    setPeriodOpen(false)
    setEditingPeriod(null)
  }

  const submitPeriod = async () => {
    const values = await periodForm.validateFields()
    try {
      await savePeriod.mutateAsync({
        id: editingPeriod?.id,
        data: {
          vatRateId: values.vatRateId,
          effectiveFrom: values.effectiveFrom.format("YYYY-MM-DD"),
          effectiveTo: values.effectiveTo ? values.effectiveTo.format("YYYY-MM-DD") : null,
          note: values.note?.trim() || null,
        },
      })
      message.success("Đã lưu mốc áp dụng")
      closePeriod()
    } catch (error) {
      notifyApiError(error, "Lưu mốc áp dụng thất bại")
    }
  }

  const columns: ColumnsType<VatRate> = [
    { title: "Tên mức thuế", dataIndex: "name", width: 200, render: (value) => <span className="data-grid-strong">{value}</span> },
    { title: "Thuế suất", dataIndex: "rate", width: 300, render: (value, row) => (row.isExempt ? kindLabel(row) : `${Number(value)}%`) },
    {
      title: "Ghi trên hóa đơn",
      key: "invoiceLabel",
      width: 140,
      render: (_, row) => (
        <Tooltip title="Nhãn thuế suất gửi lên hóa đơn điện tử MISA">
          <span className="data-grid-num">{vatInvoiceLabel(row)}</span>
        </Tooltip>
      ),
    },
    { title: "Thứ tự", dataIndex: "sortOrder", width: 90, align: "right" },
    { title: "Trạng thái", dataIndex: "isActive", width: 130, render: (value) => (value ? <Tag color="green">Đang dùng</Tag> : <Tag>Ngừng dùng</Tag>) },
    {
      title: "VAT hiện tại",
      dataIndex: "isDefault",
      width: 140,
      render: (value) => (value ? <Tag color="blue">Đang áp dụng</Tag> : <span className="data-grid-empty">—</span>),
    },
    {
      title: "",
      key: "actions",
      width: 80,
      align: "center",
      render: (_, row) => (
        <Space size={0}>
          <Tooltip title="Sửa">
            <Button size="small" type="text" aria-label="Sửa mức thuế" icon={<EditOutlined />} onClick={() => openEdit(row)} />
          </Tooltip>
          <Popconfirm
            title="Xóa mức thuế này?"
            okText="Xóa"
            cancelText="Hủy"
            onConfirm={async () => {
              try {
                await remove.mutateAsync(row.id)
                message.success("Đã xóa mức thuế")
              } catch (error) {
                notifyApiError(error, "Xóa mức thuế thất bại")
              }
            }}
          >
            <Button size="small" type="text" danger aria-label="Xóa mức thuế" icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const periodColumns: ColumnsType<VatRatePeriod> = [
    { title: "Mức thuế", key: "rate", width: 200, render: (_, row) => <span className="data-grid-strong">{rateLabel(row.vatRate)}</span> },
    { title: "Từ ngày", dataIndex: "effectiveFrom", width: 120, render: (value) => <span className="data-grid-num">{dateLabel(value)}</span> },
    {
      title: "Đến ngày",
      dataIndex: "effectiveTo",
      width: 120,
      render: (value) => (value ? <span className="data-grid-num">{dateLabel(value)}</span> : <span className="data-grid-sub-inline">Đến nay</span>),
    },
    {
      title: "Trạng thái",
      key: "state",
      width: 140,
      render: (_, row) => {
        const state = periodState(row)
        return <Tag color={state.color}>{state.text}</Tag>
      },
    },
    {
      title: "Ghi chú",
      dataIndex: "note",
      width: 320,
      render: (value) => (value ? <Tooltip title={value}><span className="data-grid-clip">{value}</span></Tooltip> : <span className="data-grid-empty">—</span>),
    },
    {
      title: "",
      key: "actions",
      width: 80,
      align: "center",
      render: (_, row) => (
        <Space size={0}>
          <Tooltip title="Sửa">
            <Button size="small" type="text" aria-label="Sửa mốc áp dụng" icon={<EditOutlined />} onClick={() => openPeriod(row)} />
          </Tooltip>
          <Popconfirm
            title="Xóa mốc áp dụng này?"
            okText="Xóa"
            cancelText="Hủy"
            onConfirm={async () => {
              try {
                await removePeriod.mutateAsync(row.id)
                message.success("Đã xóa mốc áp dụng")
              } catch (error) {
                notifyApiError(error, "Xóa mốc áp dụng thất bại")
              }
            }}
          >
            <Button size="small" type="text" danger aria-label="Xóa mốc áp dụng" icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <main className="commercial-lot-page">
      <div className="commercial-lot-header">
        <div>
          <Typography.Title level={3} className="commercial-lot-title">Danh mục thuế GTGT</Typography.Title>
          <Typography.Text type="secondary">Dùng chung cho đơn mua, đơn bán và hóa đơn điện tử. VAT hiện tại lấy theo mốc áp dụng có hiệu lực hôm nay.</Typography.Text>
        </div>
      </div>
      <Tabs
        size="small"
        activeKey={tab}
        onChange={setTab}
        tabBarExtraContent={
          tab === "rates" ? (
            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={openCreate}>
              Thêm mức thuế
            </Button>
          ) : (
            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => openPeriod()}>
              Thêm mốc áp dụng
            </Button>
          )
        }
        items={[
          {
            key: "rates",
            label: `Mức thuế (${rates.length})`,
            children: (
              <CommonTable<VatRate> tableKey="tax-rates" rowKey="id" loading={ratesQuery.isLoading} columns={columns} dataSource={rates} pagination={false} />
            ),
          },
          {
            key: "periods",
            label: `Lịch sử áp dụng (${periods.length})`,
            children: (
              <CommonTable<VatRatePeriod>
                tableKey="tax-rate-periods"
                rowKey="id"
                loading={periodsQuery.isLoading}
                columns={periodColumns}
                dataSource={periods}
                pagination={false}
                locale={{ emptyText: "Chưa có mốc áp dụng" }}
              />
            ),
          },
        ]}
      />

      <Modal open={open} title={editing ? "Cập nhật mức thuế" : "Thêm mức thuế"} onCancel={close} onOk={save} confirmLoading={create.isPending || update.isPending} okButtonProps={{ size: "small" }} cancelButtonProps={{ size: "small" }} destroyOnHidden>
        <Form form={form} layout="vertical" size="small">
          <Form.Item name="name" label="Tên mức thuế" rules={[{ required: true, message: "Nhập tên mức thuế" }]}><Input placeholder="Ví dụ: 10% hoặc KCT" /></Form.Item>
          <Form.Item name="kind" label="Loại thuế" rules={[{ required: true, message: "Chọn loại thuế" }]}>
            <Select
              options={VAT_KIND_OPTIONS.map((option) => ({
                value: option.value,
                label: <Tooltip title={option.hint} placement="right">{option.label}</Tooltip>,
              }))}
            />
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(previous, current) => previous.kind !== current.kind || previous.rate !== current.rate}>
            {({ getFieldValue }) =>
              getFieldValue("kind") === "RATE" ? (
                <Form.Item
                  name="rate"
                  label="Thuế suất (%)"
                  extra={`Ghi trên hóa đơn: ${vatInvoiceLabel({ kind: "RATE", rate: getFieldValue("rate") ?? 0, isExempt: false })}`}
                  rules={[{ required: true, message: "Nhập thuế suất" }]}
                >
                  <InputNumber min={0} max={100} style={{ width: "100%" }} />
                </Form.Item>
              ) : (
                <Typography.Text type="secondary" style={{ display: "block", fontSize: 12, marginBottom: 12 }}>
                  Tiền thuế bằng 0. Ghi trên hóa đơn: {getFieldValue("kind")}
                </Typography.Text>
              )
            }
          </Form.Item>
          <Form.Item name="sortOrder" label="Thứ tự hiển thị"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="isActive" label="Đang dùng" valuePropName="checked"><Switch size="small" /></Form.Item>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>VAT hiện tại được xác định ở tab Lịch sử áp dụng.</Typography.Text>
        </Form>
      </Modal>

      <Modal
        open={periodOpen}
        title={editingPeriod ? "Cập nhật mốc áp dụng" : "Thêm mốc áp dụng"}
        onCancel={closePeriod}
        onOk={submitPeriod}
        confirmLoading={savePeriod.isPending}
        okButtonProps={{ size: "small" }}
        cancelButtonProps={{ size: "small" }}
        destroyOnHidden
      >
        <Form form={periodForm} layout="vertical" size="small">
          <Form.Item name="vatRateId" label="Mức thuế" rules={[{ required: true, message: "Chọn mức thuế" }]}>
            <Select
              options={rates
                .filter((rate) => rate.isActive || rate.id === editingPeriod?.vatRateId)
                .map((rate) => ({ value: rate.id, label: rateLabel(rate) }))}
            />
          </Form.Item>
          <Space size={8} style={{ display: "flex" }}>
            <Form.Item name="effectiveFrom" label="Từ ngày" rules={[{ required: true, message: "Chọn ngày bắt đầu" }]} style={{ flex: 1 }}>
              <DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item
              name="effectiveTo"
              label="Đến ngày"
              style={{ flex: 1 }}
              dependencies={["effectiveFrom"]}
              rules={[
                ({ getFieldValue }) => ({
                  validator: (_, value?: Dayjs | null) =>
                    !value || !getFieldValue("effectiveFrom") || !value.isBefore(getFieldValue("effectiveFrom"), "day")
                      ? Promise.resolve()
                      : Promise.reject(new Error("Đến ngày phải sau Từ ngày")),
                }),
              ]}
            >
              <DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} placeholder="Để trống = đến nay" />
            </Form.Item>
          </Space>
          <Form.Item name="note" label="Ghi chú (căn cứ áp dụng)">
            <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} placeholder="Ví dụ: Nghị quyết giảm thuế GTGT…" />
          </Form.Item>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Mốc đang áp dụng (chưa có ngày kết thúc) sẽ tự đóng vào ngày trước Từ ngày của mốc mới.
          </Typography.Text>
        </Form>
      </Modal>
    </main>
  )
}
