import React from "react";
import { Alert, Button, Checkbox, Drawer, Empty, Popconfirm, Space, Tag, Tooltip, Upload } from "antd";
import { DeleteOutlined, PaperClipOutlined, UploadOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useTermDossier } from "../hooks";
import type { TermDossierFile, TermDossierItemState, TermPurchaseOrderDetail } from "../types";

export type DossierLinkedFile = { key: string; name: string; url: string; source: string };

const size = (bytes?: number | null) =>
  !bytes ? "" : bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Ngăn chi tiết một mục của bộ hồ sơ TERM: file đính kèm (nhiều file), file đã có ở chỗ khác,
 * đánh dấu bản photo / bản gốc, và với giấy tờ hai bên ký: xác nhận bản scan đã đủ dấu 2 bên.
 */
export function DossierItemDrawer({
  data,
  item,
  onClose,
  onGo,
}: {
  data: TermPurchaseOrderDetail;
  item: { no: number; name: string; hint: string; needsBothSigned: boolean; tabLabel: string; linked: DossierLinkedFile[] } | null;
  onClose: () => void;
  onGo: () => void;
}) {
  const dossier = useTermDossier(data.id);
  if (!item) return null;
  const files: TermDossierFile[] = (data.dossierFiles || []).filter((f) => f.itemNo === item.no);
  const state: TermDossierItemState = (data.dossierItems || []).find((x) => x.itemNo === item.no) ?? {
    itemNo: item.no,
    hasPhoto: false,
    hasOriginal: false,
    bothSigned: false,
  };
  const set = (patch: Partial<TermDossierItemState>) => dossier.update.mutate({ itemNo: item.no, ...patch });

  return (
    <Drawer open title={`${item.no}. ${item.name}`} width={Math.min(480, window.innerWidth)} onClose={onClose} destroyOnClose>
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
          showUploadList={false}
          beforeUpload={(_, list) => {
            // antd gọi beforeUpload cho từng file; chỉ gửi một lần cho cả lượt chọn.
            if (_ === list[0]) dossier.upload.mutate({ itemNo: item.no, files: list as unknown as File[] });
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
              <Popconfirm title="Xóa file này?" okText="Xóa" cancelText="Thôi" okButtonProps={{ danger: true }} onConfirm={() => dossier.remove.mutateAsync(file.id)}>
                <Button size="small" type="text" danger icon={<DeleteOutlined />} aria-label="Xóa file" />
              </Popconfirm>
            </div>
          ))}
        </div>
      ) : (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có file" style={{ margin: "8px 0 12px" }} />
      )}

      {item.linked.length ? (
        <>
          <div className="term-section-title" style={{ marginBottom: 6 }}>
            File đã có ở chỗ khác
          </div>
          <div style={{ display: "grid", gap: 4, marginBottom: 12 }}>
            {item.linked.map((file) => (
              <div key={file.key}>
                <PaperClipOutlined />{" "}
                <a href={file.url} target="_blank" rel="noreferrer">
                  {file.name}
                </a>{" "}
                <Tag style={{ marginLeft: 4 }}>{file.source}</Tag>
              </div>
            ))}
          </div>
        </>
      ) : null}

      <div className="term-section-title" style={{ marginBottom: 6 }}>
        Bản giấy
      </div>
      <Space direction="vertical">
        <Checkbox checked={state.hasPhoto} onChange={(e) => set({ hasPhoto: e.target.checked })}>
          Có bản photo
        </Checkbox>
        <Checkbox checked={state.hasOriginal} onChange={(e) => set({ hasOriginal: e.target.checked })}>
          Có bản gốc
        </Checkbox>
        {item.needsBothSigned ? (
          <Tooltip title={files.length ? undefined : "Tải bản scan có dấu lên trước"}>
            <Checkbox checked={state.bothSigned} disabled={!files.length} onChange={(e) => set({ bothSigned: e.target.checked })}>
              <b>Bản đính kèm đã đủ dấu 2 bên</b>
            </Checkbox>
          </Tooltip>
        ) : null}
      </Space>

      <div style={{ marginTop: 16 }}>
        <Button onClick={onGo}>Mở phần {item.tabLabel}</Button>
      </div>
    </Drawer>
  );
}
