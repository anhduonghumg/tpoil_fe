import React, { useEffect, useState } from "react";
import { Alert, Button, DatePicker, Dropdown, Input, Modal, Radio, Space, Spin, Table, Tag, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { CheckCircleOutlined, MailOutlined, MoreOutlined, PrinterOutlined, SafetyCertificateOutlined } from "@ant-design/icons";
import dayjs, { type Dayjs } from "dayjs";
import { CommonDrawer } from "../../../shared/ui/CommonDrawer";
import { DocumentSigningModal } from "../../../shared/ui/document-signing/DocumentSigningModal";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { openPdfInNewTab } from "../../../shared/lib/pdfTab";
import { extractApiError } from "../../../shared/lib/httpError";
import { notify } from "../../../shared/lib/notification";
import { fetchPdf, useReprintGuard } from "./ReprintGuard";
import {
  type DocumentEvent,
  type DocumentItem,
  type DocumentCheckKind,
  REPRINT_REASON_LABEL,
  useConfirmSets,
  useDocumentSetDetail,
  useMarkMailed,
  useMarkReceived,
  useUndoReceived,
  useUpdateSetNote,
} from "../documentCheckApi";

export const KIND_LABEL: Record<DocumentCheckKind, string> = { LOT_ORDER: "Đơn lô", RETAIL_ORDER: "Đơn lẻ", DELIVERY_STATEMENT: "Bảng kê giao nhận" };
const DIGITAL_LABEL: Record<NonNullable<DocumentItem["digitalState"]>, { label: string; color: string }> = {
  PENDING: { label: "Chờ công ty ký", color: "default" },
  SIGNED: { label: "Công ty đã ký", color: "blue" },
  SENT: { label: "Đã gửi file", color: "geekblue" },
  REVIEW: { label: "Khách ký — cần xem lại", color: "gold" },
  BUYER_SIGNED: { label: "Khách đã ký số", color: "green" },
};
const day = (value: string | null) => (value ? dayjs(value).format("DD/MM/YYYY") : "");
const time = (value: string | null) => (value ? dayjs(value).format("DD/MM HH:mm") : "");
/** Đại diện bên A nhớ ở màn Bảng kê giao nhận — in bảng kê từ đây dùng lại. */
const REP_A_KEY = "tpoil:consignment-statement:rep-a";

/** Hộp chọn ngày (gửi thư / nhận bản giấy) + ghi chú. */
export function DateNoteModal({
  open,
  title,
  hint,
  loading,
  onCancel,
  onOk,
}: {
  open: boolean;
  title: string;
  hint?: React.ReactNode;
  loading?: boolean;
  onCancel: () => void;
  onOk: (value: { date: string; note?: string }) => void;
}) {
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [note, setNote] = useState("");
  useEffect(() => {
    if (open) {
      setDate(dayjs());
      setNote("");
    }
  }, [open]);
  return (
    <Modal
      open={open}
      title={title}
      width={420}
      okText="Lưu"
      cancelText="Hủy"
      okButtonProps={{ size: "small" }}
      cancelButtonProps={{ size: "small" }}
      confirmLoading={loading}
      onCancel={onCancel}
      onOk={() => onOk({ date: date.format("YYYY-MM-DD"), note: note.trim() || undefined })}
      destroyOnHidden
    >
      <Space direction="vertical" size={8} style={{ width: "100%" }}>
        {hint ? <Typography.Text type="secondary" style={{ fontSize: 12 }}>{hint}</Typography.Text> : null}
        <DatePicker size="small" format="DD/MM/YYYY" allowClear={false} value={date} onChange={(value) => value && setDate(value)} style={{ width: 160 }} />
        <Input.TextArea size="small" rows={2} maxLength={500} placeholder="Ghi chú (không bắt buộc)" value={note} onChange={(event) => setNote(event.target.value)} />
      </Space>
    </Modal>
  );
}

/** Kế toán xác nhận bộ đủ / chưa đủ, hoặc bỏ xác nhận — luôn ghi chú. */
export function ConfirmSetsModal({ open, count, onClose }: { open: boolean; count: number; onClose: (payload?: { status: "COMPLETE" | "INCOMPLETE" | null; note: string }) => void }) {
  const [status, setStatus] = useState<"COMPLETE" | "INCOMPLETE" | "CLEAR">("COMPLETE");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (open) {
      setStatus("COMPLETE");
      setNote("");
    }
  }, [open]);
  return (
    <Modal
      open={open}
      title={`Kế toán xác nhận ${count > 1 ? `${count} bộ chứng từ` : "bộ chứng từ"}`}
      width={440}
      okText="Lưu xác nhận"
      cancelText="Hủy"
      okButtonProps={{ size: "small", disabled: !note.trim() }}
      cancelButtonProps={{ size: "small" }}
      onCancel={() => onClose()}
      onOk={() => onClose({ status: status === "CLEAR" ? null : status, note: note.trim() })}
      destroyOnHidden
    >
      <Space direction="vertical" size={8} style={{ width: "100%" }}>
        <Radio.Group size="small" value={status} onChange={(event) => setStatus(event.target.value)}>
          <Radio value="COMPLETE">Đủ</Radio>
          <Radio value="INCOMPLETE">Chưa đủ</Radio>
          <Radio value="CLEAR">Bỏ xác nhận (theo hệ thống)</Radio>
        </Radio.Group>
        <Input.TextArea size="small" rows={3} maxLength={500} placeholder="Lý do / ghi chú (bắt buộc)" value={note} onChange={(event) => setNote(event.target.value)} />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Kết quả hệ thống tự tính vẫn được giữ để đối chiếu.
        </Typography.Text>
      </Space>
    </Modal>
  );
}

/** Tình trạng một tờ: đủ (giấy / ký số), khác nội dung, đã gửi chờ nhận, đã in, chưa in. */
export function itemStatus(item: DocumentItem) {
  if (!item.active) return <Tag>Không còn phát sinh</Tag>;
  if (item.completeChannel === "PAPER") return <Tag color="green">Đủ · bản giấy</Tag>;
  if (item.completeChannel === "DIGITAL") return <Tag color="green">Đủ · ký số</Tag>;
  if (item.stale) return <Tag color="red">Khác nội dung — làm lại</Tag>;
  if (item.digitalState === "REVIEW") return <Tag color="gold">Bản khách ký cần xem lại</Tag>;
  if (item.digitalState === "SENT") return <Tag color="orange">Đã gửi file, chờ khách ký số</Tag>;
  if (item.mailedAt) return <Tag color="orange">Đã gửi thư, chờ nhận</Tag>;
  if (item.digitalState === "SIGNED") return <Tag color="gold">Đã ký số, chưa gửi khách</Tag>;
  if (item.printCount) return <Tag color="gold">Đã in, chưa gửi</Tag>;
  return <Tag>Chưa in</Tag>;
}

function eventText(event: DocumentEvent, items: Map<string, DocumentItem>) {
  const doc = event.itemId ? items.get(event.itemId)?.documentNo : null;
  const on = doc ? ` ${doc}` : "";
  switch (event.type) {
    case "PRINTED":
      return `In${on} lần ${event.printNo}${event.internal ? " (bản lưu nội bộ)" : ""}${event.reason ? ` — ${REPRINT_REASON_LABEL[event.reason] ?? event.reason}` : ""}`;
    case "MAILED":
      return `Gửi thư${on || " (cả bộ)"} ngày ${day(event.date)}`;
    case "PAPER_RECEIVED":
      return `Nhận bản giấy${on} (bản ${event.version}) ngày ${day(event.date)}`;
    case "CONTENT_CHANGED":
      return `Nội dung${on} đổi → bản ${event.version}`;
    case "DEACTIVATED":
      return `${doc ?? "Tờ"} không còn phát sinh (đơn hủy / chuyển kỳ)`;
    case "REACTIVATED":
      return `${doc ?? "Tờ"} phát sinh lại`;
    case "UNDONE":
      return `Bỏ đánh dấu nhận${on}`;
    case "CONFIRMED": {
      const status = (event.meta as { status?: string } | null)?.status;
      return `Kế toán ${status === "COMPLETE" ? "xác nhận đủ" : status === "INCOMPLETE" ? "xác nhận chưa đủ" : "bỏ xác nhận"}`;
    }
    case "IMPORTED":
      return "Nhập từ file Excel cũ";
    default:
      return event.type;
  }
}

/**
 * Ngăn chi tiết một bộ chứng từ khách × tháng: từng tờ (giấy + ký số), in / In (KS), đánh dấu gửi thư / nhận bản giấy,
 * kế toán xác nhận, ghi chú, lịch sử.
 */
export function DocumentCheckDrawer({ setId, onClose }: { setId: string | null; onClose: () => void }) {
  const { can } = useCan();
  const canTrack = can(PERMS.SALES_DOCUMENT_TRACK);
  const canConfirm = can(PERMS.SALES_DOCUMENT_CONFIRM);
  const detail = useDocumentSetDetail(setId);
  const mailed = useMarkMailed();
  const received = useMarkReceived();
  const undo = useUndoReceived();
  const confirm = useConfirmSets();
  const saveNote = useUpdateSetNote();
  const reprint = useReprintGuard();
  const [mark, setMark] = useState<{ kind: "mailed" | "received"; itemIds?: string[] } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signing, setSigning] = useState<DocumentItem | null>(null);
  const [note, setNote] = useState("");
  const data = detail.data;
  useEffect(() => setNote(data?.note ?? ""), [data?.id, data?.note]);

  const items = data?.items ?? [];
  const byId = new Map(items.map((item) => [item.id, item]));
  const customerId = data?.customer.id;

  const printPaper = (item: DocumentItem) => {
    const run = (choice?: { reason: string; note?: string }) => {
      if (item.sourceType === "SALES_ORDER") return openPdfInNewTab(() => fetchPdf(`/sales-orders/${item.sourceKey}/print`, { ...choice }), `đơn ${item.documentNo}`);
      const [customerPartyId, month] = item.sourceKey.split(":");
      let repA: Record<string, string> = {};
      try {
        repA = JSON.parse(window.localStorage.getItem(REP_A_KEY) || "{}");
      } catch {
        /* không có thì in dòng chấm */
      }
      return openPdfInNewTab(
        () => fetchPdf("/sales-customer-stock/statement.pdf", { customerPartyId, month, repAName: repA.repAName?.trim(), repATitle: repA.repATitle?.trim(), ...choice }),
        "bảng kê giao nhận",
      );
    };
    void reprint
      .run(run)
      .then(() => detail.refetch())
      .catch((error) => notify.error(extractApiError(error).message || "Không in được"));
  };

  const undoReceived = (item: DocumentItem) => {
    let reason = "";
    Modal.confirm({
      title: `Bỏ đánh dấu đã nhận ${item.documentNo}?`,
      content: <Input.TextArea rows={2} placeholder="Lý do (bắt buộc)" onChange={(event) => (reason = event.target.value)} />,
      okText: "Bỏ đánh dấu",
      cancelText: "Hủy",
      onOk: () => {
        if (!reason.trim()) {
          notify.error("Ghi lý do bỏ đánh dấu");
          return Promise.reject();
        }
        return undo.mutateAsync({ itemId: item.id, note: reason.trim() });
      },
    });
  };

  const columns: ColumnsType<DocumentItem> = [
    { title: "Loại", width: 140, render: (_, item) => KIND_LABEL[item.kind] },
    {
      title: "Số chứng từ",
      width: 200,
      render: (_, item) => (
        <Typography.Text delete={!item.active} style={{ fontSize: 12 }}>
          {item.documentNo}
        </Typography.Text>
      ),
    },
    { title: "Ngày", width: 88, render: (_, item) => day(item.documentDate) },
    { title: "Bản", width: 50, align: "center", render: (_, item) => (item.version > 1 ? <Tooltip title="Nội dung đã sửa sau lần lập đầu">v{item.version}</Tooltip> : "v1") },
    {
      title: "Bản giấy",
      width: 220,
      render: (_, item) => (
        <span style={{ fontSize: 12 }}>
          {[
            item.printCount ? (
              <Tooltip key="p" title={`Lần cuối ${time(item.lastPrintedAt)}${item.lastPrintedBy ? ` · ${item.lastPrintedBy}` : ""}`}>
                <span style={{ color: item.printCount > 1 ? "#d46b08" : undefined }}>In {item.printCount} lần</span>
              </Tooltip>
            ) : null,
            item.mailedAt ? <span key="m">Gửi {day(item.mailedAt)}</span> : null,
            item.paperReceivedAt ? (
              <span key="r" style={{ color: item.paperReceivedVersion === item.version ? "#389e0d" : "#cf1322" }}>
                Nhận {day(item.paperReceivedAt)}
                {item.paperReceivedVersion !== item.version ? ` (bản ${item.paperReceivedVersion})` : ""}
              </span>
            ) : null,
          ]
            .filter(Boolean)
            .reduce<React.ReactNode[]>((all, node, index) => (index ? [...all, " · ", node] : [node]), []) }
          {!item.printCount && !item.paperReceivedAt ? <Typography.Text type="secondary" style={{ fontSize: 12 }}>—</Typography.Text> : null}
        </span>
      ),
    },
    {
      title: "Ký số",
      width: 150,
      render: (_, item) =>
        item.digitalState ? (
          <Tooltip title={item.digitalCurrent ? undefined : "Bản ký số là nội dung cũ"}>
            <Tag color={item.digitalCurrent ? DIGITAL_LABEL[item.digitalState].color : "red"}>{DIGITAL_LABEL[item.digitalState].label}</Tag>
          </Tooltip>
        ) : (
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>—</Typography.Text>
        ),
    },
    { title: "Tình trạng", width: 200, render: (_, item) => itemStatus(item) },
    {
      title: "",
      width: 92,
      fixed: "right",
      render: (_, item) =>
        item.active ? (
          <Space size={0}>
            <Tooltip title="In (đóng dấu)">
              <Button size="small" type="text" icon={<PrinterOutlined />} onClick={() => printPaper(item)} />
            </Tooltip>
            <Tooltip title="In (KS)">
              <Button size="small" type="text" icon={<SafetyCertificateOutlined />} onClick={() => setSigning(item)} />
            </Tooltip>
            {canTrack && (
              <Dropdown
                trigger={["click"]}
                menu={{
                  items: [
                    { key: "mailed", label: "Đã gửi thư…", onClick: () => setMark({ kind: "mailed", itemIds: [item.id] }) },
                    { key: "received", label: "Đã nhận bản giấy khách ký…", onClick: () => setMark({ kind: "received", itemIds: [item.id] }) },
                    ...(item.paperReceivedAt ? [{ key: "undo", danger: true, label: "Bỏ đánh dấu đã nhận…", onClick: () => undoReceived(item) }] : []),
                  ],
                }}
              >
                <Button size="small" type="text" icon={<MoreOutlined />} />
              </Dropdown>
            )}
          </Space>
        ) : null,
    },
  ];

  const status = data ? (data.accountantStatus ?? data.autoStatus) : null;
  const statusTag =
    status === "COMPLETE" ? <Tag color="green">Đủ</Tag> : status === "INCOMPLETE" ? <Tag color="orange">Chưa đủ</Tag> : <Tag>Không phát sinh</Tag>;

  return (
    <CommonDrawer
      title={data ? `Chứng từ ${data.customer.code} · tháng ${dayjs(`${data.month}-01`).format("MM/YYYY")}` : "Chứng từ"}
      open={!!setId}
      onClose={onClose}
      size="xl"
      maskClosable
      extra={
        data ? (
          <Space size={6}>
            {canTrack && (
              <>
                <Button size="small" icon={<MailOutlined />} onClick={() => setMark({ kind: "mailed" })}>
                  Cả bộ đã gửi thư
                </Button>
                <Button size="small" icon={<CheckCircleOutlined />} onClick={() => setMark({ kind: "received" })}>
                  Cả bộ đã nhận
                </Button>
              </>
            )}
            {canConfirm && (
              <Button size="small" type="primary" onClick={() => setConfirmOpen(true)}>
                Kế toán xác nhận
              </Button>
            )}
          </Space>
        ) : null
      }
    >
      {!data ? (
        <Spin />
      ) : (
        <Space direction="vertical" size={10} style={{ width: "100%" }}>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
            <Typography.Text type="secondary">{data.customer.name}</Typography.Text>
            <span>Trạng thái: {statusTag}</span>
            {data.accountantStatus && (
              <span>
                Hệ thống: {data.autoStatus === "COMPLETE" ? "đủ" : data.autoStatus === "INCOMPLETE" ? "chưa đủ" : "không phát sinh"} · KT{" "}
                {data.accountantBy ?? ""} {day(data.accountantAt)}: <i>{data.accountantNote}</i>
              </span>
            )}
            {data.mailedAt && <span>Gửi thư {day(data.mailedAt)}</span>}
            {data.receivedAt && <span>Nhận thư {day(data.receivedAt)}</span>}
          </div>
          {data.legacy && (
            <Alert
              type="info"
              showIcon
              style={{ padding: "2px 8px", fontSize: 12 }}
              message={`Dữ liệu từ file Excel cũ: đơn lô ${data.legacy.lot || "-"}, đơn lẻ ${data.legacy.retail || "-"}, BB giao nhận ${data.legacy.delivery || "-"}, BB gửi hàng ${data.legacy.consignment || "-"} · ${data.legacy.statusText || ""}${data.legacy.printer ? ` · in: ${data.legacy.printer}` : ""}`}
            />
          )}
          <Table<DocumentItem>
            size="small"
            className="sales-grid"
            rowKey="id"
            pagination={false}
            columns={columns}
            dataSource={[...items.filter((i) => i.active), ...items.filter((i) => !i.active)]}
            scroll={{ x: 1080 }}
            locale={{ emptyText: "Tháng này không phát sinh chứng từ" }}
          />
          <div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>Ghi chú</Typography.Text>
            <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
              <Input.TextArea size="small" rows={2} maxLength={2000} value={note} disabled={!canTrack} onChange={(event) => setNote(event.target.value)} />
              {canTrack && (
                <Button size="small" disabled={note === (data.note ?? "")} loading={saveNote.isPending} onClick={() => saveNote.mutate({ id: data.id, note })}>
                  Lưu
                </Button>
              )}
            </div>
          </div>
          <div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>Lịch sử</Typography.Text>
            <div style={{ maxHeight: 260, overflow: "auto", fontSize: 12 }}>
              {data.events.length ? (
                data.events.map((event) => (
                  <div key={event.id} style={{ padding: "3px 0", borderBottom: "1px solid #f5f5f5", display: "flex", gap: 8 }}>
                    <span style={{ color: "#8c8c8c", width: 90, flex: "none" }}>{time(event.at)}</span>
                    <span style={{ flex: 1 }}>
                      {eventText(event, byId)}
                      {event.note ? <Typography.Text type="secondary" style={{ fontSize: 12 }}> — {event.note}</Typography.Text> : null}
                    </span>
                    <span style={{ color: "#8c8c8c" }}>{event.user ?? ""}</span>
                  </div>
                ))
              ) : (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>Chưa có</Typography.Text>
              )}
            </div>
          </div>
        </Space>
      )}

      <DateNoteModal
        open={!!mark}
        title={mark?.kind === "mailed" ? "Đánh dấu đã gửi thư" : "Đánh dấu đã nhận bản giấy khách ký"}
        hint={
          mark?.itemIds
            ? undefined
            : mark?.kind === "mailed"
              ? "Áp cho mọi tờ đã in mà chưa nhận về của bộ này."
              : "Áp cho mọi tờ đã in mà chưa nhận đúng bản đã in."
        }
        loading={mailed.isPending || received.isPending}
        onCancel={() => setMark(null)}
        onOk={(value) => {
          const payload = mark?.itemIds ? { itemIds: mark.itemIds, ...value } : { setIds: [data!.id], ...value };
          (mark?.kind === "mailed" ? mailed : received).mutate(payload, { onSuccess: () => setMark(null) });
        }}
      />
      <ConfirmSetsModal
        open={confirmOpen}
        count={1}
        onClose={(payload) => {
          if (!payload) return setConfirmOpen(false);
          confirm.mutate({ setIds: [data!.id], ...payload }, { onSuccess: () => setConfirmOpen(false) });
        }}
      />
      {signing && customerId && (
        <DocumentSigningModal
          open
          onClose={() => {
            setSigning(null);
            void detail.refetch();
          }}
          type={signing.sourceType}
          sourceKey={signing.sourceKey}
          signParams={signing.sourceType === "SALES_ORDER" ? { orderId: signing.sourceKey } : { customerPartyId: customerId, month: data!.month }}
          title={`In (KS) · ${signing.documentNo}`}
          canSign={can(PERMS.SALES_SIGN)}
          canUploadBuyer={can(PERMS.SALES_SIGN) || can(PERMS.SALES_UPDATE)}
        />
      )}
      {reprint.modal}
    </CommonDrawer>
  );
}
