import React from "react";
import { Alert, Button, Checkbox, Drawer, Empty, Popconfirm, Space, Tag, Tooltip, Upload } from "antd";
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  DeleteOutlined,
  ExclamationCircleFilled,
  FileAddOutlined,
  MinusCircleOutlined,
  PaperClipOutlined,
  RightOutlined,
  SwapOutlined,
  UploadOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import { useLotDossier } from "../hooks";
import SupplierInvoiceEditor, { type InvoiceFile } from "../../purchases/ui/SupplierInvoiceEditor";
import type { DossierKind } from "../api";
import type { LotDossierFile, LotDossierItemState } from "../types";
import { formatMoney, formatQty } from "./labels";
// Cùng giao diện với cột hồ sơ của TERM (term-dossier-*, term-card...).
import "../../purchase-term/ui/term-detail.css";

/** Tab của màn chi tiết mà mục hồ sơ dẫn tới (đơn lô / đơn lẻ đặt tên khác nhau). */
export type LotDetailTab = string;

/** Tab ứng với 3 nhóm chứng từ của hồ sơ, kèm tên hiện trên nút "Mở phần …". */
export type DossierTabs = { goods: [string, string]; payments: [string, string]; invoices: [string, string] };
export const LOT_DOSSIER_TABS: DossierTabs = {
  goods: ["goods", "Hàng hóa"],
  payments: ["payment-requests", "Thanh toán"],
  invoices: ["invoices", "Hóa đơn & công nợ"],
};

/** Phần dữ liệu đơn mà hồ sơ cần — đơn lô và đơn lẻ đều có. */
export type DossierOrder = {
  id: string;
  orderNo: string;
  status: string;
  supplier: { code: string };
  quantities: { orderedQty: number; invoicedQty: number };
  payment: { requestedAmount: number; unrequestedAmount: number; isPaid: boolean };
  termPaymentRequests?: Array<{
    id: string;
    requestNo: string;
    status: string;
    payments?: Array<{ id?: string; amountVnd: string; paidAt: string; proofFileUrl?: string | null; proofFileName?: string | null }>;
  }>;
  supplierInvoices: Array<{
    id: string;
    invoiceNo: string;
    status: string;
    invoiceDate?: string | null;
    totalAmount?: string | number | null;
    sourceFileUrl?: string | null;
    sourceFileName?: string | null;
  }>;
  termDossierItems?: LotDossierItemState[];
  termDossierFiles?: LotDossierFile[];
};

type DossierState = "done" | "partial" | "missing" | "untracked";
type LinkedFile = { key: string; name: string; url: string; source: string };
type DossierItem = {
  no: number;
  name: string;
  state: DossierState;
  hint: string;
  tab: LotDetailTab;
  tabLabel: string;
  bold?: boolean;
  needsBothSigned?: boolean;
  linked: LinkedFile[];
  fileCount: number;
  hasPhoto: boolean;
  hasOriginal: boolean;
};

const STATE_ICON: Record<DossierState, React.ReactNode> = {
  done: <CheckCircleFilled className="term-ok" />,
  partial: <ClockCircleOutlined className="term-up" />,
  missing: <ExclamationCircleFilled className="term-missing" />,
  untracked: <MinusCircleOutlined className="term-muted" />,
};


const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp";
const size = (bytes?: number | null) =>
  !bytes ? "" : bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * 4 mục hồ sơ mua thương mại lô. Trạng thái tự suy từ chứng từ trên hệ thống; file đính kèm thêm
 * (bản ký, bản scan) lưu Drive: MUA HANG TM / năm / mã NCC / số đơn — giống hồ sơ TERM.
 */
export function buildLotDossier(order: DossierOrder, tabs: DossierTabs = LOT_DOSSIER_TABS) {
  const q = order.quantities;
  const pay = order.payment;
  const approved = order.status !== "DRAFT" && order.status !== "CANCELLED";
  const requests = (order.termPaymentRequests ?? []).filter((request) => request.status !== "CANCELLED");
  const payments = requests.flatMap((request) => request.payments ?? []);
  const posted = order.supplierInvoices.filter((invoice) => invoice.status === "POSTED");
  const drafts = order.supplierInvoices.filter((invoice) => invoice.status === "DRAFT");
  const noProof = payments.filter((payment) => !payment.proofFileUrl);
  const files = order.termDossierFiles ?? [];
  const marks = order.termDossierItems ?? [];

  const base: Array<Omit<DossierItem, "fileCount" | "hasPhoto" | "hasOriginal">> = [
    {
      no: 1,
      name: "Đơn đặt hàng",
      needsBothSigned: true,
      state: approved ? "partial" : "missing",
      hint: approved ? "Đã duyệt · đính kèm bản ký 2 bên" : order.status === "CANCELLED" ? "Đơn đã hủy" : "Chưa duyệt",
      tab: tabs.goods[0],
      tabLabel: tabs.goods[1],
      linked: [{ key: "print", name: `Bản in đơn ${order.orderNo}`, url: `/api/purchase-orders/${order.id}/print`, source: "Hệ thống" }],
    },
    {
      no: 2,
      name: "Đề nghị thanh toán",
      state: !requests.length ? "missing" : pay.unrequestedAmount > 0 ? "partial" : "done",
      hint: !requests.length
        ? "Chưa đề nghị"
        : pay.unrequestedAmount > 0
          ? `Đã đề nghị ${formatMoney(pay.requestedAmount)} · còn ${formatMoney(pay.unrequestedAmount)}`
          : `${requests.length} đề nghị · ${formatMoney(pay.requestedAmount)} đ`,
      tab: tabs.payments[0],
      tabLabel: tabs.payments[1],
      linked: requests.map((request) => ({
        key: request.id,
        name: request.requestNo,
        url: `/api/purchase-orders/payment-requests/${request.id}/print`,
        source: "Bản in đề nghị",
      })),
    },
    {
      no: 3,
      name: "Hóa đơn NCC",
      state: !posted.length ? (drafts.length ? "partial" : "missing") : q.invoicedQty < q.orderedQty || drafts.length ? "partial" : "done",
      hint: !posted.length
        ? drafts.length
          ? `${drafts.map((invoice) => `HĐ ${invoice.invoiceNo}`).join(", ")} chưa ghi sổ`
          : "Chưa có hóa đơn"
        : q.invoicedQty < q.orderedQty
          ? `Có HĐ ${formatQty(q.invoicedQty)}/${formatQty(q.orderedQty)}`
          : posted.map((invoice) => `HĐ ${invoice.invoiceNo}`).join(", "),
      tab: tabs.invoices[0],
      tabLabel: tabs.invoices[1],
      linked: order.supplierInvoices
        .filter((invoice) => invoice.sourceFileUrl && !files.some((file) => file.itemNo === 3 && file.fileUrl === invoice.sourceFileUrl))
        .map((invoice) => ({ key: invoice.id, name: invoice.sourceFileName || `HĐ ${invoice.invoiceNo}`, url: invoice.sourceFileUrl!, source: `Hóa đơn ${invoice.invoiceNo}` })),
    },
    {
      no: 4,
      name: "Ủy nhiệm chi",
      bold: true,
      state: !payments.length ? "missing" : !pay.isPaid ? "partial" : "done",
      hint: !payments.length
        ? "Chưa chi"
        : !pay.isPaid
          ? `Đã chi ${formatMoney(payments.reduce((sum, payment) => sum + Number(payment.amountVnd ?? 0), 0))} đ`
          : "Đã chi đủ",
      tab: tabs.payments[0],
      tabLabel: tabs.payments[1],
      linked: payments
        .filter((payment) => payment.proofFileUrl)
        .map((payment, index) => ({
          key: `${payment.id}-${index}`,
          name: payment.proofFileName || `UNC ${dayjs(payment.paidAt).format("DD/MM")} · ${formatMoney(payment.amountVnd)} đ`,
          url: payment.proofFileUrl!,
          source: "Chứng từ lần chi",
        })),
    },
  ];

  const items: DossierItem[] = base.map((item) => {
    const own = files.filter((file) => file.itemNo === item.no);
    const mark = marks.find((x) => x.itemNo === item.no);
    const next: DossierItem = { ...item, fileCount: own.length + item.linked.length, hasPhoto: !!mark?.hasPhoto, hasOriginal: !!mark?.hasOriginal };
    if (item.needsBothSigned) {
      // Giấy tờ 2 bên ký chỉ xanh khi có bản scan và đã xác nhận đủ dấu 2 bên (bản in hệ thống không tính).
      if (mark?.bothSigned && own.length) {
        next.state = "done";
        next.hint = `Đủ dấu 2 bên · ${own.length} file`;
      } else if (own.length) {
        next.state = "partial";
        next.hint = `${own.length} file · chưa xác nhận đủ dấu 2 bên`;
      }
    }
    // Đã chi đủ mà còn lần chi chưa có UNC và chưa đính kèm bản UNC nào thì vẫn thiếu chứng từ.
    if (item.no === 4 && next.state === "done" && noProof.length && !own.length) {
      next.state = "partial";
      next.hint = `Đã chi đủ · ${noProof.length} lần chi chưa có UNC`;
    }
    return next;
  });
  const done = items.filter((item) => item.state === "done").length;
  return { items, done, total: items.length };
}

export function LotDossierPanel({
  order,
  open,
  onToggle,
  onGo,
  embedded,
  kind = "lot",
  tabs = LOT_DOSSIER_TABS,
}: {
  order: DossierOrder;
  open: boolean;
  onToggle: (open: boolean) => void;
  onGo: (tab: LotDetailTab) => void;
  /** Điện thoại: hiện như một tab, không thu gọn. */
  embedded?: boolean;
  /** Đơn lô / đơn lẻ: chọn API hồ sơ tương ứng. */
  kind?: DossierKind;
  tabs?: DossierTabs;
}) {
  const dossier = buildLotDossier(order, tabs);
  const [selectedNo, setSelectedNo] = React.useState<number | null>(null);
  const selected = selectedNo == null ? null : dossier.items.find((item) => item.no === selectedNo) ?? null;

  if (!open && !embedded) {
    return (
      <button type="button" className="term-dossier-strip" onClick={() => onToggle(true)} aria-label="Mở danh sách hồ sơ">
        <span>Hồ sơ</span>
        <b>
          {dossier.done}/{dossier.total}
        </b>
      </button>
    );
  }
  return (
    <aside className={`term-dossier ${embedded ? "is-embedded" : ""}`} aria-label="Danh sách hồ sơ mua thương mại">
      <div className="term-dossier-tabs">
        <button type="button" aria-pressed="true">
          Danh sách hồ sơ
        </button>
        {embedded ? null : (
          <Tooltip title="Thu gọn">
            <Button size="small" type="text" icon={<RightOutlined />} onClick={() => onToggle(false)} />
          </Tooltip>
        )}
      </div>
      <div className="term-dossier-head">
        <div>
          Mã PO <b>{order.orderNo}</b>
        </div>
        <div>
          NCC <b>{order.supplier.code}</b> · Có{" "}
          <b>
            {dossier.done}/{dossier.total}
          </b>
        </div>
        <div className="term-bar">
          <i style={{ width: `${dossier.total ? (dossier.done / dossier.total) * 100 : 0}%` }} />
        </div>
      </div>
      <div className="term-dossier-body">
        {dossier.items.map((item) => (
          <button key={item.no} type="button" className={`term-dossier-item ${item.bold ? "is-bold" : ""}`} onClick={() => setSelectedNo(item.no)}>
            <span className="term-dossier-no">{item.no}</span>
            <span className="term-dossier-text">
              <span className="term-dossier-name">{item.name}</span>
              <span className="term-dossier-hint">
                {item.fileCount ? (
                  <span className="term-dossier-badge">
                    <PaperClipOutlined /> {item.fileCount}
                  </span>
                ) : null}
                {item.hasPhoto ? <span className="term-dossier-badge">Photo</span> : null}
                {item.hasOriginal ? <span className="term-dossier-badge is-strong">Gốc</span> : null}
                {item.hint}
              </span>
            </span>
            <span className="term-dossier-state">{STATE_ICON[item.state]}</span>
          </button>
        ))}
      </div>
      <div className="term-dossier-foot">
        <CheckCircleFilled className="term-ok" /> có · <ClockCircleOutlined className="term-up" /> dở dang ·{" "}
        <ExclamationCircleFilled className="term-missing" /> thiếu · bấm mục để thêm file
      </div>
      <LotDossierItemDrawer
        order={order}
        kind={kind}
        item={selected}
        onClose={() => setSelectedNo(null)}
        onGo={() => {
          const tab = selected?.tab;
          setSelectedNo(null);
          if (tab) onGo(tab);
        }}
      />
    </aside>
  );
}

/** Ngăn chi tiết một mục: file đính kèm, file đã có ở chứng từ khác, bản photo / bản gốc / đủ dấu 2 bên. */
function LotDossierItemDrawer({ order, kind, item, onClose, onGo }: { order: DossierOrder; kind: DossierKind; item: DossierItem | null; onClose: () => void; onGo: () => void }) {
  const dossier = useLotDossier(order.id, kind);
  const navigate = useNavigate();
  // Mục 3 nối 2 chiều với hóa đơn NCC: undefined = đóng, null = nhận hóa đơn mới, file = lập từ file này.
  const [invoiceFrom, setInvoiceFrom] = React.useState<InvoiceFile | null | undefined>(undefined);
  if (!item) return null;
  const isInvoiceItem = item.no === 3;
  const invoiceOfFile = (url: string) => order.supplierInvoices.find((invoice) => invoice.status !== "VOIDED" && invoice.sourceFileUrl === url);
  const openInvoice = (id: string) => {
    onClose();
    navigate(`/purchase-invoices/${id}`);
  };
  const files = (order.termDossierFiles ?? []).filter((file) => file.itemNo === item.no);
  const state: LotDossierItemState = (order.termDossierItems ?? []).find((x) => x.itemNo === item.no) ?? {
    itemNo: item.no,
    hasPhoto: false,
    hasOriginal: false,
    bothSigned: false,
  };
  const set = (patch: Partial<LotDossierItemState>) => dossier.update.mutate({ itemNo: item.no, ...patch });

  return (
    <Drawer open title={`${item.no}. ${item.name}`} width={Math.min(480, window.innerWidth)} onClose={onClose} destroyOnHidden>
      <div className="term-muted" style={{ marginBottom: 12 }}>
        {item.hint}
      </div>
      {item.needsBothSigned ? (
        <Alert
          style={{ marginBottom: 12 }}
          type={state.bothSigned ? "success" : "info"}
          showIcon
          message={state.bothSigned ? "Đã có bản đủ dấu 2 bên" : "Giấy tờ hai bên cùng ký: chỉ tính là đủ khi đính kèm bản scan có dấu của cả hai bên."}
        />
      ) : null}

      <div className="term-section-head">
        <span className="term-section-title">File đính kèm</span>
        <Upload
          multiple
          accept={ACCEPT}
          showUploadList={false}
          beforeUpload={(first, list) => {
            // antd gọi beforeUpload cho từng file; chỉ gửi một lần cho cả lượt chọn.
            if (first === list[0]) dossier.upload.mutate({ itemNo: item.no, files: list as unknown as File[] });
            return false;
          }}
        >
          <Button size="small" type="primary" icon={<UploadOutlined />} loading={dossier.upload.isPending}>
            Tải file lên
          </Button>
        </Upload>
      </div>
      {files.length ? (
        <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
          {files.map((file) => (
            <div key={file.id} className="term-card" style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px" }}>
              <PaperClipOutlined />
              <div style={{ minWidth: 0, flex: 1 }}>
                <a href={file.fileUrl} target="_blank" rel="noreferrer" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {file.fileName}
                </a>
                <span className="term-muted">
                  {dayjs(file.createdAt).format("DD/MM/YYYY HH:mm")} {size(file.sizeBytes) ? `· ${size(file.sizeBytes)}` : ""}
                </span>
              </div>
              {isInvoiceItem ? (
                (() => {
                  const linked = invoiceOfFile(file.fileUrl);
                  return linked ? (
                    <Tag color={linked.status === "POSTED" ? "green" : "gold"} style={{ cursor: "pointer", marginInlineEnd: 0 }} onClick={() => openInvoice(linked.id)}>
                      HĐ {linked.invoiceNo}
                    </Tag>
                  ) : (
                    <Tooltip title="Nhập hóa đơn NCC dùng file này">
                      <Button size="small" type="link" style={{ padding: 0 }} onClick={() => setInvoiceFrom({ fileUrl: file.fileUrl, fileName: file.fileName, fileChecksum: file.fileChecksum })}>
                        Lập HĐ
                      </Button>
                    </Tooltip>
                  );
                })()
              ) : null}
              <Upload
                accept={ACCEPT}
                showUploadList={false}
                beforeUpload={(picked) => {
                  dossier.replace.mutate({ fileId: file.id, file: picked as unknown as File });
                  return false;
                }}
              >
                <Tooltip title={item.needsBothSigned ? "Thay file (phải xác nhận lại đủ dấu 2 bên)" : "Thay file"}>
                  <Button size="small" type="text" icon={<SwapOutlined />} aria-label="Thay file" loading={dossier.replace.isPending && dossier.replace.variables?.fileId === file.id} />
                </Tooltip>
              </Upload>
              <Popconfirm
                title="Xóa file này?"
                description="File chuyển vào thùng rác Google Drive, khôi phục được trong 30 ngày."
                okText="Xóa"
                cancelText="Thôi"
                okButtonProps={{ danger: true }}
                onConfirm={() => dossier.remove.mutateAsync(file.id)}
              >
                <Tooltip title="Xóa file">
                  <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="Xóa file" />
                </Tooltip>
              </Popconfirm>
            </div>
          ))}
        </div>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có file" style={{ margin: "8px 0 12px" }} />
      )}

      {isInvoiceItem ? (
        <>
          <div className="term-section-head">
            <span className="term-section-title">Hóa đơn NCC của đơn</span>
            <Button size="small" icon={<FileAddOutlined />} onClick={() => setInvoiceFrom(null)}>
              Nhận hóa đơn
            </Button>
          </div>
          {order.supplierInvoices.length ? (
            <div style={{ display: "grid", gap: 4, marginBottom: 12 }}>
              {order.supplierInvoices.map((invoice) => (
                <button
                  key={invoice.id}
                  type="button"
                  className="term-card"
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", textAlign: "left", cursor: "pointer", border: undefined }}
                  onClick={() => openInvoice(invoice.id)}
                >
                  <b style={{ minWidth: 0, flex: 1 }}>
                    HĐ {invoice.invoiceNo}
                    {invoice.invoiceDate ? <span className="term-muted" style={{ fontWeight: 400 }}> · {dayjs(invoice.invoiceDate).format("DD/MM/YYYY")}</span> : null}
                  </b>
                  {invoice.totalAmount != null ? <span>{formatMoney(invoice.totalAmount)} đ</span> : null}
                  {invoice.sourceFileUrl ? <PaperClipOutlined title={invoice.sourceFileName ?? undefined} /> : <span className="term-muted">chưa có file</span>}
                  <Tag color={invoice.status === "POSTED" ? "green" : "gold"} style={{ marginInlineEnd: 0 }}>
                    {invoice.status === "POSTED" ? "Đã ghi sổ" : "Nháp"}
                  </Tag>
                </button>
              ))}
            </div>
          ) : (
            <div className="term-muted" style={{ marginBottom: 12 }}>
              Chưa nhập hóa đơn. Tải file hóa đơn ở trên rồi bấm "Lập HĐ", hoặc bấm "Nhận hóa đơn".
            </div>
          )}
          <SupplierInvoiceEditor open={invoiceFrom !== undefined} poId={order.id} presetFile={invoiceFrom ?? null} onClose={() => setInvoiceFrom(undefined)} />
        </>
      ) : null}

      {item.linked.length ? (
        <>
          <div className="term-section-title" style={{ marginBottom: 6 }}>
            File đã có ở chỗ khác
          </div>
          <div style={{ display: "grid", gap: 4, marginBottom: 12 }}>
            {item.linked.map((file) => (
              <div key={file.key} className="term-card" style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px" }}>
                <PaperClipOutlined />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <a href={file.url} target="_blank" rel="noreferrer" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {file.name}
                  </a>
                  <Tag style={{ marginTop: 2 }}>{file.source}</Tag>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}

      <div className="term-section-title" style={{ marginBottom: 6 }}>
        Bản giấy
      </div>
      <Space direction="vertical">
        <Checkbox checked={state.hasPhoto} onChange={(event) => set({ hasPhoto: event.target.checked })}>
          Có bản photo
        </Checkbox>
        <Checkbox checked={state.hasOriginal} onChange={(event) => set({ hasOriginal: event.target.checked })}>
          Có bản gốc
        </Checkbox>
        {item.needsBothSigned ? (
          <Tooltip title={files.length ? undefined : "Tải bản scan có dấu lên trước"}>
            <Checkbox checked={state.bothSigned} disabled={!files.length} onChange={(event) => set({ bothSigned: event.target.checked })}>
              <b>Bản đính kèm đã đủ dấu 2 bên</b>
            </Checkbox>
          </Tooltip>
        ) : null}
      </Space>

      <div style={{ marginTop: 16 }}>
        <Button size="small" onClick={onGo}>
          Mở phần {item.tabLabel}
        </Button>
      </div>
    </Drawer>
  );
}
