import React from "react";
import { Button, Collapse, Drawer, Empty, Skeleton } from "antd";
import { HistoryOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useAuditDetail } from "../hooks";
import type { AuditChange, AuditDetail } from "../types";
import { ActionPill, actorName, deviceOf, entityTitle, SOURCE_LABEL } from "./audit-format";

type Props = {
  id?: string;
  onClose: () => void;
  /** Xem toàn bộ lịch sử của đối tượng của dòng này. */
  onEntityHistory: (row: AuditDetail) => void;
};

/** Chi tiết một dòng nhật ký: ai, lúc nào, làm gì với đối tượng nào, đổi những gì. */
export function AuditDetailDrawer({ id, onClose, onEntityHistory }: Props) {
  const q = useAuditDetail(id);
  const d = q.data;

  return (
    <Drawer open={!!id} onClose={onClose} width={580} destroyOnClose title={d ? <ActionPill row={d} /> : "Chi tiết nhật ký"}>
      {q.isLoading || !d ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : (
        <div className="audit-detail">
          <dl className="audit-facts">
            <dt>Thời gian</dt>
            <dd>{dayjs(d.at).format("DD/MM/YYYY HH:mm:ss")}</dd>
            <dt>Người thực hiện</dt>
            <dd>
              {actorName(d)}
              {d.user && <span className="audit-muted"> · {d.user.username}</span>}
            </dd>
            <dt>Đối tượng</dt>
            <dd>
              <span className="audit-muted">{d.entityLabel}</span> {entityTitle(d) || "—"}
            </dd>
            {d.source !== "WEB" && (
              <>
                <dt>Nguồn</dt>
                <dd>{SOURCE_LABEL[d.source] ?? d.source}</dd>
              </>
            )}
          </dl>

          {d.changes.length ? (
            <ChangesTable action={d.action} changes={d.changes} legacy={d.legacy} />
          ) : d.summary ? (
            <div className="audit-summary-box">{d.summary}</div>
          ) : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có chi tiết thay đổi" />
          )}
          {d.legacy && d.changes.length > 0 && (
            <div className="audit-note">Bản ghi trước khi nâng cấp nhật ký: chỉ lưu giá trị sau khi lưu.</div>
          )}

          {d.entityId && (
            <Button size="small" icon={<HistoryOutlined />} style={{ marginTop: 12 }} onClick={() => onEntityHistory(d)}>
              Toàn bộ lịch sử của đối tượng này
            </Button>
          )}

          <Collapse
            ghost
            size="small"
            style={{ marginTop: 12 }}
            items={[
              {
                key: "tech",
                label: <span className="audit-muted">Thông tin kỹ thuật</span>,
                children: (
                  <dl className="audit-facts audit-facts-tech">
                    <dt>Thiết bị</dt>
                    <dd>{deviceOf(d.technical.ua)}</dd>
                    <dt>Địa chỉ IP</dt>
                    <dd>{d.technical.ip || "—"}</dd>
                    <dt>Thao tác</dt>
                    <dd className="audit-mono">{[d.technical.method, d.technical.path].filter(Boolean).join(" ") || "—"}</dd>
                    {d.technical.requestId && (
                      <>
                        <dt>Mã yêu cầu</dt>
                        <dd className="audit-mono">{d.technical.requestId}</dd>
                      </>
                    )}
                  </dl>
                ),
              },
            ]}
          />
        </div>
      )}
    </Drawer>
  );
}

/** Bảng Trường / Trước / Sau. Tạo mới chỉ có cột Giá trị; xóa chỉ có Giá trị trước khi xóa. */
function ChangesTable({ action, changes, legacy }: { action: string; changes: AuditChange[]; legacy: boolean }) {
  const onlyAfter = action === "CREATE" || action === "IMPORT" || legacy;
  const onlyBefore = action === "DELETE";
  const single = onlyAfter || onlyBefore;
  return (
    <table className="audit-changes">
      <thead>
        <tr>
          <th style={{ width: "30%" }}>Trường</th>
          {single ? <th>{onlyBefore ? "Giá trị trước khi xóa" : "Giá trị"}</th> : (
            <>
              <th>Trước</th>
              <th>Sau</th>
            </>
          )}
        </tr>
      </thead>
      <tbody>
        {changes.map((c) => (
          <tr key={c.field}>
            <td className="audit-field">{c.label}</td>
            {c.added || c.removed ? (
              single ? (
                <td>
                  <Chips added={c.added} removed={c.removed} />
                </td>
              ) : (
                // Bớt nằm bên Trước, thêm nằm bên Sau — đọc như hai trạng thái.
                <>
                  <td>{c.removed?.length ? <Chips removed={c.removed} /> : <Dash />}</td>
                  <td>{c.added?.length ? <Chips added={c.added} /> : <Dash />}</td>
                </>
              )
            ) : single ? (
              <td className="audit-to">{(onlyBefore ? c.from : c.to) ?? <Dash />}</td>
            ) : (
              <>
                <td className="audit-from">{c.from ?? <Dash />}</td>
                <td className="audit-to">{c.to ?? <Dash />}</td>
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Dash = () => <span className="audit-muted">—</span>;

function Chips({ added, removed }: { added?: string[]; removed?: string[] }) {
  return (
    <>
      {(removed ?? []).map((x) => (
        <span key={`-${x}`} className="audit-chip audit-chip-remove">
          − {x}
        </span>
      ))}
      {(added ?? []).map((x) => (
        <span key={`+${x}`} className="audit-chip audit-chip-add">
          + {x}
        </span>
      ))}
    </>
  );
}
