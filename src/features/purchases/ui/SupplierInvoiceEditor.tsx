import { InputDraftPicker } from "../../input-invoices/InputDraftPicker";
import { ConfigProvider, Popconfirm, Alert } from "antd";
import { useEffect, useMemo, useState } from "react";
import { Button, DatePicker, Form, Input, InputNumber, Modal, Select, Space, Spin, Tooltip, Upload } from "antd";
import type { ColumnsType } from "antd/es/table";
import { PaperClipOutlined, UploadOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useQueryClient } from "@tanstack/react-query";
import { CommonTable } from "../../../shared/ui/CommonTable";
import { notify } from "../../../shared/lib/notification";
import { extractApiError } from "../../../shared/lib/httpError";
import { PurchasesApi } from "../api";
import {
  useCreateSupplierInvoice,
  useInvalidateSupplierInvoice,
  usePostSupplierInvoice,
  usePurchaseOrderDetail,
  useSupplierInvoiceDetail,
  useUpdateSupplierInvoice,
} from "../hooks";
import type { SupplierInvoiceDetail } from "../types";
import { CommercialLotsApi } from "../../commercial-lots/api";
import { formatMoney, formatQty } from "../../commercial-lots/ui/labels";
import "../../commercial-lots/commercial-lots.css";
import "./supplier-invoice.css";

/** File hóa đơn: file trong mục 3 hồ sơ đơn, hoặc file tải lên ở đây (cũng lưu vào mục 3). */
export type InvoiceFile = { fileUrl: string; fileName: string; fileChecksum?: string | null; fileId?: string | null };

type LineDraft = {
  key: string;
  purchaseOrderLineId: string;
  productId: string;
  productCode: string;
  productName: string;
  placeCode: string;
  placeName: string;
  supplierLocationId?: string;
  orderedQty: number;
  /** Đã có ở hóa đơn khác của đơn (không tính hóa đơn đang sửa). */
  otherInvoicedQty: number;
  qty: number;
  unitPrice: number;
  discount: number;
  taxRate: number;
  /** Giá trên đơn, để so khi sửa hóa đơn cũ. */
  order: { unitPrice: number; discount: number; taxRate: number };
};

const n = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const remainingOf = (line: LineDraft) => Math.max(line.orderedQty - line.otherInvoicedQty, 0);

/** Số kiểu Việt Nam trong ô nhập: 39.708 / 24.230,5 */
const viNumber = {
  formatter: (value?: string | number) => {
    if (value == null || value === "") return "";
    const [int, dec] = String(value).split(".");
    return int.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (dec != null ? `,${dec}` : "");
  },
  parser: (value?: string) => (value ? value.replace(/\./g, "").replace(",", ".") : "") as unknown as number,
  controls: false,
  size: "small" as const,
  style: { width: "100%" },
};

export function lineAmounts(line: { qty: number; unitPrice: number; discount: number; taxRate: number }) {
  const gross = line.qty * line.unitPrice;
  const discount = line.qty * line.discount;
  const net = Math.max(gross - discount, 0);
  const tax = net * (line.taxRate / 100);
  return { gross, discount, net, tax, total: net + tax };
}

/**
 * Nhập / sửa hóa đơn NCC của một đơn mua (dùng ở đơn lô, đơn lẻ, mục 3 hồ sơ và màn chi tiết hóa đơn).
 * Đơn giá, chiết khấu / đv, thuế lấy sẵn từ đơn; file hóa đơn lưu vào mục 3 hồ sơ đơn nên hồ sơ và
 * hóa đơn luôn cùng một file.
 */
export default function SupplierInvoiceEditor({
  open,
  poId,
  invoiceId,
  presetFile,
  onClose,
  onSaved,
}: {
  open: boolean;
  poId?: string | null;
  /** Có thì sửa hóa đơn nháp này. */
  invoiceId?: string | null;
  /** Mở từ một file trong hồ sơ: dùng luôn file đó. */
  presetFile?: InvoiceFile | null;
  onClose: () => void;
  onSaved?: (invoice: SupplierInvoiceDetail) => void;
}) {
  const [form] = Form.useForm();
  const qc = useQueryClient();
  const poQ = usePurchaseOrderDetail(open ? poId ?? undefined : undefined);
  const invoiceQ = useSupplierInvoiceDetail(open && invoiceId ? invoiceId : undefined);
  const createMut = useCreateSupplierInvoice();
  const updateMut = useUpdateSupplierInvoice();
  const postMut = usePostSupplierInvoice();
  const refresh = useInvalidateSupplierInvoice();
  const po: any = poQ.data;
  const invoice = invoiceId ? invoiceQ.data : undefined;
  const [lines, setLines] = useState<LineDraft[]>([]);
  const [file, setFile] = useState<InvoiceFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState<"draft" | "post" | null>(null);

  const dossierKind: "lot" | "retail" | null =
    po?.bizType === "COMMERCIAL" ? (po.orderType === "LOT" ? "lot" : po.orderType === "SINGLE" ? "retail" : null) : null;
  const ready = !!po && (!invoiceId || !!invoice);

  // Nạp dữ liệu một lần mỗi lần mở.
  useEffect(() => {
    if (!open || !ready) return;
    const otherByLine = new Map<string, number>();
    (po.supplierInvoices ?? [])
      .filter((x: any) => x.id !== invoiceId)
      .forEach((x: any) =>
        (x.lines ?? []).forEach((line: any) => {
          if (line.purchaseOrderLineId) otherByLine.set(line.purchaseOrderLineId, (otherByLine.get(line.purchaseOrderLineId) ?? 0) + n(line.actualQty));
        }),
      );
    setLines(
      (po.lines ?? []).map((line: any) => {
        const own = invoice?.lines.find((x) => x.purchaseOrderLineId === line.id);
        const place = line.receivingWarehouse ?? line.plannedReceivingArea ?? line.supplierLocation ?? line.supplierLocationArea;
        const draft: LineDraft = {
          key: line.id,
          purchaseOrderLineId: line.id,
          productId: line.productId,
          productCode: line.product?.code ?? "-",
          productName: line.product?.name ?? "",
          placeCode: place?.code ?? "-",
          placeName: place?.name ?? "",
          supplierLocationId: line.receivingWarehouseId ?? line.supplierLocationId ?? undefined,
          orderedQty: n(line.orderedQty),
          otherInvoicedQty: otherByLine.get(line.id) ?? 0,
          qty: 0,
          unitPrice: own ? n(own.unitPrice) : n(line.unitPrice),
          discount: own ? n(own.discountAmount) : n(line.discountAmount),
          taxRate: own ? n(own.taxRate) : n(line.taxRate),
          order: { unitPrice: n(line.unitPrice), discount: n(line.discountAmount), taxRate: n(line.taxRate) },
        };
        draft.qty = invoice ? (own ? n(own.qty) : 0) : remainingOf(draft);
        return draft;
      }),
    );
    if (invoice) {
      form.setFieldsValue({
        invoiceNo: invoice.invoiceNo,
        invoiceSymbol: invoice.invoiceSymbol || undefined,
        invoiceDate: invoice.invoiceDate ? dayjs(invoice.invoiceDate) : undefined,
        note: invoice.note || undefined,
      });
      setFile(invoice.sourceFileUrl ? { fileUrl: invoice.sourceFileUrl, fileName: invoice.sourceFileName || "File hóa đơn", fileChecksum: invoice.sourceFileChecksum, fileId: invoice.sourceFileId } : null);
    } else {
      form.resetFields();
      form.setFieldsValue({ invoiceDate: dayjs() });
      setFile(presetFile ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ready, invoiceId]);

  const totals = useMemo(
    () =>
      lines.reduce(
        (sum, line) => {
          const amount = lineAmounts(line);
          return { gross: sum.gross + amount.gross, discount: sum.discount + amount.discount, tax: sum.tax + amount.tax, total: sum.total + amount.total, qty: sum.qty + line.qty };
        },
        { gross: 0, discount: 0, tax: 0, total: 0, qty: 0 },
      ),
    [lines],
  );

  const patch = (key: string, values: Partial<LineDraft>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...values } : line)));

  /** Ô nhập kèm dòng "đơn: …" khi khác giá trên đơn; bấm để lấy theo đơn. */
  const priceCell = (line: LineDraft, field: "unitPrice" | "discount" | "taxRate", props: { max?: number } = {}) => (
    <div className="data-grid-stack">
      <InputNumber {...viNumber} min={0} {...props} value={line[field]} onChange={(value) => patch(line.key, { [field]: n(value) } as Partial<LineDraft>)} />
      {Math.abs(line[field] - line.order[field]) > 1e-9 ? (
        <a className="data-grid-sub" title="Lấy theo đơn" onClick={() => patch(line.key, { [field]: line.order[field] } as Partial<LineDraft>)}>
          đơn: {field === "taxRate" ? `${line.order.taxRate}%` : formatMoney(line.order[field])}
        </a>
      ) : null}
    </div>
  );
  const differsFromOrder = lines.some(
    (line) => line.qty > 0 && (line.unitPrice !== line.order.unitPrice || line.discount !== line.order.discount || line.taxRate !== line.order.taxRate),
  );

  // File mục 3 hồ sơ; file đã là file của hóa đơn khác thì không chọn lại được.
  const usedBy = new Map<string, string>(
    (po?.supplierInvoices ?? []).filter((x: any) => x.id !== invoiceId && x.sourceFileUrl).map((x: any) => [x.sourceFileUrl, x.invoiceNo]),
  );
  const dossierFiles: Array<{ id: string; fileName: string; fileUrl: string; fileChecksum?: string | null }> = po?.termDossierFiles ?? [];

  const fillFromPdf = (extracted?: { invoiceNo?: string | null; invoiceSymbol?: string | null; invoiceDate?: string | null } | null) => {
    if (!extracted) return;
    const current = form.getFieldsValue();
    form.setFieldsValue({
      invoiceNo: current.invoiceNo || extracted.invoiceNo || undefined,
      invoiceSymbol: current.invoiceSymbol || extracted.invoiceSymbol || undefined,
      invoiceDate: extracted.invoiceDate && !invoice ? dayjs(extracted.invoiceDate) : current.invoiceDate,
    });
  };

  const upload = async (picked: File) => {
    if (!po) return false;
    setUploading(true);
    try {
      const isPdf = /\.pdf$/i.test(picked.name) || picked.type === "application/pdf";
      if (dossierKind) {
        // Lưu vào mục 3 hồ sơ đơn (Drive MUA HANG TM/...), đọc số hóa đơn từ PDF song song.
        const [saved, parsed] = await Promise.all([
          CommercialLotsApi.uploadDossierFiles(po.id, 3, [picked], dossierKind),
          isPdf ? PurchasesApi.parseSupplierInvoicePdf(picked).catch(() => null) : Promise.resolve(null),
        ]);
        const row = Array.isArray(saved) ? saved[0] : null;
        if (!row) throw new Error("Không lưu được file vào hồ sơ");
        setFile({ fileUrl: row.fileUrl, fileName: row.fileName, fileChecksum: row.fileChecksum });
        fillFromPdf(parsed?.extracted);
        qc.invalidateQueries({ queryKey: ["purchaseOrders", "detail", po.id] });
        qc.invalidateQueries({ queryKey: ["commercial-lots"] });
      } else {
        const data = new FormData();
        data.append("file", picked);
        data.append("supplierCustomerId", po.supplierCustomerId);
        data.append("purchaseOrderId", po.id);
        const res = await PurchasesApi.importSupplierInvoicePdf(data);
        if (res.mode === "sync" && res.sourceFileUrl) {
          setFile({ fileUrl: res.sourceFileUrl, fileName: res.sourceFileName || picked.name, fileChecksum: res.sourceFileChecksum, fileId: res.sourceFileId });
          fillFromPdf(res.extracted);
        } else {
          notify.info("File lớn đang được xử lý, thử lại sau ít phút.");
        }
      }
    } catch (error) {
      notify.error(extractApiError(error).message || "Tải file thất bại");
    } finally {
      setUploading(false);
    }
    return false;
  };

  const save = async (andPost: boolean) => {
    const values = await form.validateFields();
    const chosen = lines.filter((line) => line.qty > 0);
    if (!chosen.length) {
      notify.error("Nhập số lượng hóa đơn cho ít nhất một dòng");
      return;
    }
    const over = chosen.find((line) => line.qty > remainingOf(line) + 1e-6);
    if (over) {
      notify.error(`${over.productCode}: số lượng hóa đơn vượt phần còn lại ${formatQty(remainingOf(over))}`);
      return;
    }
    const base = {
      invoiceNo: String(values.invoiceNo).trim(),
      invoiceSymbol: values.invoiceSymbol ? String(values.invoiceSymbol).trim() : undefined,
      invoiceDate: dayjs(values.invoiceDate).format("YYYY-MM-DD"),
      note: values.note ? String(values.note).trim() : undefined,
      lines: chosen.map((line) => ({
        supplierLocationId: line.supplierLocationId,
        productId: line.productId,
        purchaseOrderLineId: line.purchaseOrderLineId,
        qty: line.qty,
        unitPrice: line.unitPrice,
        discountAmount: line.discount,
        taxRate: line.taxRate,
      })),
    };
    const fileFields = {
      sourceFileId: file?.fileId ?? null,
      sourceFileUrl: file?.fileUrl ?? null,
      sourceFileName: file?.fileName ?? null,
      sourceFileChecksum: file?.fileChecksum ?? null,
    };
    setSaving(andPost ? "post" : "draft");
    try {
      let saved: SupplierInvoiceDetail;
      if (invoiceId) {
        saved = await updateMut.mutateAsync({ id: invoiceId, payload: { ...base, ...fileFields } });
      } else {
        saved = await createMut.mutateAsync({
          ...base,
          supplierCustomerId: po.supplierCustomerId,
          purchaseOrderId: po.id,
          sourceFileId: fileFields.sourceFileId ?? undefined,
          sourceFileUrl: fileFields.sourceFileUrl ?? undefined,
          sourceFileName: fileFields.sourceFileName ?? undefined,
          sourceFileChecksum: fileFields.sourceFileChecksum ?? undefined,
        });
      }
      if (andPost) saved = await postMut.mutateAsync({ id: saved.id, payload: {} });
      await refresh();
      notify.success(andPost ? `Đã ghi sổ hóa đơn ${saved.invoiceNo}` : invoiceId ? "Đã lưu hóa đơn" : `Đã nhập hóa đơn ${saved.invoiceNo}`);
      onSaved?.(saved);
      onClose();
    } catch (error) {
      await refresh();
      notify.error(extractApiError(error).message || "Lưu hóa đơn thất bại");
    } finally {
      setSaving(null);
    }
  };

  const columns: ColumnsType<LineDraft> = [
    {
      title: "Mặt hàng",
      key: "product",
      width: 96,
      render: (_, line) => (
        <Tooltip title={line.productName}>
          <span className="data-grid-clip data-grid-strong">{line.productCode}</span>
        </Tooltip>
      ),
    },
    {
      title: "Kho",
      key: "place",
      width: 80,
      render: (_, line) => (
        <Tooltip title={line.placeName}>
          <span className="data-grid-clip">{line.placeCode}</span>
        </Tooltip>
      ),
    },
    {
      title: "Còn lại",
      key: "remaining",
      width: 96,
      align: "right",
      render: (_, line) => (
        <div className="data-grid-stack">
          <span className="data-grid-num">{formatQty(remainingOf(line))}</span>
          <span className="data-grid-sub">đặt {formatQty(line.orderedQty)}</span>
        </div>
      ),
    },
    {
      title: "SL hóa đơn",
      key: "qty",
      width: 112,
      render: (_, line) => (
        <InputNumber {...viNumber} min={0} max={remainingOf(line)} value={line.qty} disabled={remainingOf(line) <= 0 && !line.qty} onChange={(value) => patch(line.key, { qty: n(value) })} />
      ),
    },
    {
      title: "Đơn giá",
      key: "price",
      width: 104,
      render: (_, line) => priceCell(line, "unitPrice"),
    },
    {
      title: "CK/đv",
      key: "discount",
      width: 84,
      render: (_, line) => priceCell(line, "discount"),
    },
    {
      title: "VAT %",
      key: "tax",
      width: 64,
      render: (_, line) => priceCell(line, "taxRate", { max: 100 }),
    },
    {
      title: "Thành tiền",
      key: "net",
      width: 124,
      align: "right",
      render: (_, line) => {
        const amount = lineAmounts(line);
        return (
          <div className="data-grid-stack">
            <span className="data-grid-num">{formatMoney(amount.net)}</span>
            {amount.discount ? <span className="data-grid-sub">CK {formatMoney(amount.discount)}</span> : null}
          </div>
        );
      },
    },
    {
      title: "Tổng (gồm VAT)",
      key: "total",
      width: 128,
      align: "right",
      render: (_, line) => {
        const amount = lineAmounts(line);
        return (
          <div className="data-grid-stack">
            <span className="data-grid-num data-grid-strong">{formatMoney(amount.total)}</span>
            {amount.tax ? <span className="data-grid-sub">VAT {formatMoney(amount.tax)}</span> : null}
          </div>
        );
      },
    },
  ];

  const linked = !!invoice?.inputDraft;
  const postLinked = async () => {
    if (!invoiceId || !linked) return;
    setSaving("post");
    try {
      const saved = await postMut.mutateAsync({ id: invoiceId, payload: {} });
      await refresh();
      notify.success("Đã ghi sổ hóa đơn " + saved.invoiceNo);
      onSaved?.(saved);
      onClose();
    } catch (error) {
      notify.error(extractApiError(error).message || "Không thể ghi sổ");
    } finally { setSaving(null); }
  };
  const title = linked ? "Xem nháp MISA · " + invoice?.invoiceNo : invoiceId ? `Sửa hóa đơn ${invoice?.invoiceNo ?? ""}` : `Nhận hóa đơn NCC${po?.orderNo ? ` · ${po.orderNo}` : ""}`;

  return (
    <Modal
      open={open}
      title={title}
      width={980}
      onCancel={onClose}
      destroyOnHidden
      maskClosable={false}
      footer={
        <Space size={6}>
          <Button size="small" onClick={onClose}>
            Đóng
          </Button>
          {linked ? <Popconfirm title="Ghi sổ hóa đơn MISA và cập nhật công nợ?" okText="Ghi sổ" cancelText="Hủy" onConfirm={postLinked}><Button size="small" type="primary" loading={!!saving}>Ghi sổ</Button></Popconfirm> : <>
          <Button size="small" loading={saving === "draft"} disabled={!ready || !!saving || uploading} onClick={() => save(false)}>
            Lưu nháp
          </Button>
          <Button size="small" type="primary" loading={saving === "post"} disabled={!ready || !!saving || uploading} onClick={() => save(true)}>
            Lưu và ghi sổ
          </Button></>}
        </Space>
      }
    >
      {!ready ? (
        <div style={{ padding: 32, textAlign: "center" }}>
          <Spin />
        </div>
      ) : (
        <ConfigProvider componentDisabled={linked}><div className="invoice-editor">
          {linked && <Alert type="info" message="Nháp từ MISA được giữ nguyên theo nguồn. Để chọn lại, hãy xóa bản nháp trước khi nhập lại."/>}
          {!invoiceId && !file && poId && <div><InputDraftPicker orderId={poId} onSaved={onClose}/></div>}
          <Form form={form} layout="vertical" size="small" className="lot-modal-form invoice-editor-head">
            <Form.Item name="invoiceNo" label="Số hóa đơn" rules={[{ required: true, message: "Nhập số hóa đơn" }]}>
              <Input placeholder="VD 0000125" />
            </Form.Item>
            <Form.Item name="invoiceSymbol" label="Ký hiệu">
              <Input placeholder="VD 1C26TTP" />
            </Form.Item>
            <Form.Item name="invoiceDate" label="Ngày hóa đơn" rules={[{ required: true, message: "Chọn ngày hóa đơn" }]}>
              <DatePicker format="DD/MM/YYYY" style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item name="note" label="Ghi chú">
              <Input />
            </Form.Item>
          </Form>

          <div className="invoice-editor-file">
            <span className="invoice-editor-label">File hóa đơn</span>
            {file ? (
              <a href={file.fileUrl} target="_blank" rel="noreferrer" className="invoice-editor-filename" title={file.fileName}>
                <PaperClipOutlined /> {file.fileName}
              </a>
            ) : (
              <span className="data-grid-sub">Chưa có</span>
            )}
            <Upload accept=".pdf,.png,.jpg,.jpeg,.webp,.xml" showUploadList={false} beforeUpload={upload} disabled={uploading}>
              <Button size="small" icon={<UploadOutlined />} loading={uploading}>
                {file ? "Đổi file" : "Tải file"}
              </Button>
            </Upload>
            {dossierKind && dossierFiles.length ? (
              <Select
                size="small"
                style={{ width: 240 }}
                placeholder="Chọn file trong hồ sơ (mục 3)"
                value={dossierFiles.find((x) => x.fileUrl === file?.fileUrl)?.id}
                onChange={(id) => {
                  const picked = dossierFiles.find((x) => x.id === id);
                  if (picked) setFile({ fileUrl: picked.fileUrl, fileName: picked.fileName, fileChecksum: picked.fileChecksum });
                }}
                options={dossierFiles.map((x) => ({
                  value: x.id,
                  label: usedBy.has(x.fileUrl) ? `${x.fileName} (HĐ ${usedBy.get(x.fileUrl)})` : x.fileName,
                  disabled: usedBy.has(x.fileUrl),
                }))}
              />
            ) : null}
            {file ? (
              <Button size="small" type="link" danger onClick={() => setFile(null)}>
                Bỏ file
              </Button>
            ) : null}
            {dossierKind ? <span className="data-grid-sub">File lưu vào mục 3 hồ sơ đơn</span> : null}
          </div>

          <CommonTable<LineDraft>
            tableKey="purchases:invoice-editor:lines:v1"
            rowKey="key"
            size="small"
            pagination={false}
            columns={columns}
            dataSource={lines}
            rowClassName={(line) => (line.qty > 0 ? "" : "invoice-editor-row-off")}
          />

          <div className="invoice-editor-totals">
            {!linked && differsFromOrder ? (
              <a
                className="invoice-editor-sync"
                onClick={() => setLines((current) => current.map((line) => ({ ...line, ...line.order })))}
              >
                Giá / CK / VAT khác đơn · lấy tất cả theo đơn
              </a>
            ) : null}
            <span>SL <strong>{formatQty(totals.qty)}</strong></span>
            <span>Tiền hàng <strong>{formatMoney(totals.gross)}</strong></span>
            <span>Chiết khấu <strong>{formatMoney(totals.discount)}</strong></span>
            <span>Thuế GTGT <strong>{formatMoney(totals.tax)}</strong></span>
            <span className="invoice-editor-grand">Tổng thanh toán <strong>{formatMoney(Math.round(totals.total))} đ</strong></span>
          </div>
        </div></ConfigProvider>
      )}
    </Modal>
  );
}
