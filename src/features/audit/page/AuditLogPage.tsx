import React, { useMemo, useState } from "react";
import { Input, Segmented, Select, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { useQueryClient } from "@tanstack/react-query";
import { CommonTable, DateColumnFilter, type CommonColumnTool } from "../../../shared/ui/CommonTable";
import { FilterTags, RefreshButton, type ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { auditKeys, useAuditLogs, useAuditMeta } from "../hooks";
import type { AuditDetail, AuditListQuery, AuditRow } from "../types";
import { AuditDetailDrawer } from "../ui/AuditDetailDrawer";
import { ActionPill, actorName, entityTitle } from "../ui/audit-format";
import "../../sales/sales.css";
import "../audit.css";

const DAY = "YYYY-MM-DD";
/** Mặc định xem 7 ngày gần nhất; gỡ thẻ thời gian để xem toàn bộ. */
const DEFAULT_FROM = dayjs().subtract(6, "day").format(DAY);
const DEFAULT_TO = dayjs().format(DAY);

/** Đang xem lịch sử của một đối tượng cụ thể (bấm từ chi tiết). */
type EntityFocus = { type: string; id: string; label: string };

const fmtDay = (d?: string) => (d ? dayjs(d).format("DD/MM/YY") : "…");

/**
 * Nhật ký hệ thống: ai làm gì, lúc nào, với chứng từ nào, đổi những gì.
 * Thanh trên cùng chỉ có phạm vi + tìm kiếm; các bộ lọc khác nằm trên tiêu đề cột (như màn bán hàng),
 * điều kiện đang bật hiện thành thẻ gỡ được.
 */
export default function AuditLogPage() {
  const qc = useQueryClient();
  const meta = useAuditMeta();
  const [from, setFrom] = useState<string | undefined>(DEFAULT_FROM);
  const [to, setTo] = useState<string | undefined>(DEFAULT_TO);
  const [userId, setUserId] = useState<string>();
  const [entityType, setEntityType] = useState<string>();
  const [action, setAction] = useState<string>();
  const [scope, setScope] = useState<"all" | "sensitive">("all");
  const [draft, setDraft] = useState("");
  const [kw, setKw] = useState("");
  const [focus, setFocus] = useState<EntityFocus>();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(30);
  const [openId, setOpenId] = useState<string>();

  const query: AuditListQuery = {
    // Xem lịch sử một đối tượng thì bỏ giới hạn thời gian để thấy đủ từ đầu.
    from: focus ? undefined : from,
    to: focus ? undefined : to,
    userId,
    entityType: focus?.type ?? entityType,
    entityId: focus?.id,
    action,
    sensitive: scope === "sensitive" ? "1" : undefined,
    q: kw || undefined,
    page,
    pageSize,
  };
  const q = useAuditLogs(query);
  /** Đổi điều kiện lọc thì về trang 1. */
  const apply = (fn: () => void) => {
    fn();
    setPage(1);
  };

  const users = meta.data?.users ?? [];
  const entities = meta.data?.entities ?? [];
  const actions = useMemo(() => (meta.data?.actions ?? []).filter((a) => scope === "all" || a.sensitive), [meta.data, scope]);
  const labelOf = (list: { value: string; label: string }[], v?: string) => list.find((x) => x.value === v)?.label ?? v;

  const selectFilter = (placeholder: string, value: string | undefined, options: { value: string; label: string }[], set: (v?: string) => void) => (close: () => void) => (
    <Select
      size="small"
      autoFocus
      defaultOpen
      popupMatchSelectWidth={false}
      allowClear
      showSearch
      optionFilterProp="label"
      placeholder={placeholder}
      style={{ width: 220 }}
      value={value}
      options={options}
      onChange={(v) => {
        apply(() => set(v ?? undefined));
        close();
      }}
    />
  );

  const columnTools: Record<string, CommonColumnTool> = {
    at: {
      label: "Lọc thời gian",
      active: !focus && Boolean(from || to),
      render: (close) => <DateColumnFilter from={from} to={to} close={close} onApply={(f, t) => apply(() => { setFrom(f); setTo(t); })} />,
    },
    user: {
      label: "Lọc người thực hiện",
      active: Boolean(userId),
      render: selectFilter("Người thực hiện", userId, users.map((u) => ({ value: u.value, label: `${u.label} (${u.username})` })), setUserId),
    },
    action: { label: "Lọc hành động", active: Boolean(action), render: selectFilter("Hành động", action, actions, setAction) },
    ...(focus ? {} : { entity: { label: "Lọc đối tượng", active: Boolean(entityType), render: selectFilter("Đối tượng", entityType, entities, setEntityType) } }),
  };

  const filterTags = [
    focus ? { key: "focus", label: `Lịch sử: ${focus.label}`, onClear: () => apply(() => setFocus(undefined)) } : null,
    !focus && (from || to) ? { key: "at", label: `Thời gian: ${fmtDay(from)} – ${fmtDay(to)}`, onClear: () => apply(() => { setFrom(undefined); setTo(undefined); }) } : null,
    userId ? { key: "user", label: `Người: ${labelOf(users, userId)}`, onClear: () => apply(() => setUserId(undefined)) } : null,
    action ? { key: "action", label: `Hành động: ${labelOf(actions, action)}`, onClear: () => apply(() => setAction(undefined)) } : null,
    !focus && entityType ? { key: "entity", label: `Đối tượng: ${labelOf(entities, entityType)}`, onClear: () => apply(() => setEntityType(undefined)) } : null,
    kw ? { key: "kw", label: `Tìm: ${kw}`, onClear: () => apply(() => { setDraft(""); setKw(""); }) } : null,
  ].filter(Boolean) as ActiveFilterTag[];

  const columns: ColumnsType<AuditRow> = [
    {
      title: "Thời gian",
      key: "at",
      width: 128,
      render: (_, r) => (
        <div className="audit-stack">
          <div>{dayjs(r.at).format("DD/MM/YYYY")}</div>
          <div className="audit-muted">{dayjs(r.at).format("HH:mm:ss")}</div>
        </div>
      ),
    },
    {
      title: "Người thực hiện",
      key: "user",
      width: 170,
      render: (_, r) => (
        <div className="audit-stack">
          <div className={r.user ? "" : "audit-muted"}>{actorName(r)}</div>
          {r.user && <div className="audit-muted">{r.user.username}</div>}
        </div>
      ),
    },
    { title: "Hành động", key: "action", width: 168, render: (_, r) => <ActionPill row={r} /> },
    {
      title: "Đối tượng",
      key: "entity",
      width: 260,
      render: (_, r) => (
        <div className="audit-stack">
          <div className="audit-muted">{r.entityLabel}</div>
          <div className="audit-ellipsis" title={entityTitle(r)}>
            {entityTitle(r) || <span className="audit-muted">—</span>}
          </div>
        </div>
      ),
    },
    {
      // Không đặt độ rộng: nhận phần còn lại của bảng.
      title: "Nội dung",
      key: "summary",
      render: (_, r) => (
        <div className="audit-ellipsis" title={r.summary ?? undefined}>
          {r.summary ?? <span className="audit-muted">—</span>}
        </div>
      ),
    },
  ];

  const onEntityHistory = (d: AuditDetail) => {
    if (!d.entityId) return;
    apply(() => {
      setFocus({ type: d.entityType, id: d.entityId!, label: `${d.entityLabel} ${entityTitle(d)}`.trim() });
      setUserId(undefined);
      setAction(undefined);
      setScope("all");
      setDraft("");
      setKw("");
    });
    setOpenId(undefined);
  };

  return (
    <div className="sales-orders-page" style={{ padding: 10 }}>
      <div className="sales-orders-page-header audit-header">
        <Typography.Title level={4} style={{ margin: 0 }}>
          Quản trị <span className="sales-orders-page-separator">/</span> Nhật ký hệ thống
        </Typography.Title>
        <div className="audit-toolbar">
          <Segmented
            size="small"
            value={scope}
            onChange={(v) => apply(() => { setScope(v as "all" | "sensitive"); setAction(undefined); })}
            options={[
              { label: "Tất cả", value: "all" },
              { label: "Nhạy cảm", value: "sensitive" },
            ]}
          />
          <Input.Search
            size="small"
            allowClear
            placeholder="Tìm mã, tên, nội dung"
            style={{ width: 220 }}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (!e.target.value) apply(() => setKw(""));
            }}
            onSearch={(v) => apply(() => setKw(v.trim()))}
          />
          <RefreshButton loading={q.isFetching} onClick={() => qc.invalidateQueries({ queryKey: auditKeys.all })} />
        </div>
      </div>

      <FilterTags items={filterTags} />

      <CommonTable<AuditRow>
        tableKey="audit-logs"
        className="data-grid audit-grid"
        size="small"
        rowKey="id"
        loading={q.isFetching}
        columns={columns}
        columnTools={columnTools}
        dataSource={q.data?.items ?? []}
        tableLayout="fixed"
        scroll={{ x: 960 }}
        rowClassName={(r) => (r.sensitive ? "audit-row-sensitive" : "")}
        onRow={(r) => ({ onClick: () => setOpenId(r.id), style: { cursor: "pointer" } })}
        locale={{ emptyText: "Không có thao tác nào khớp bộ lọc" }}
        pagination={{
          current: page,
          pageSize,
          total: q.data?.total ?? 0,
          size: "small",
          showSizeChanger: true,
          pageSizeOptions: [30, 50, 100],
          showTotal: (t) => `${t.toLocaleString("vi-VN")} thao tác`,
          onChange: (p, ps) => {
            setPage(ps !== pageSize ? 1 : p);
            setPageSize(ps);
          },
        }}
      />

      <AuditDetailDrawer id={openId} onClose={() => setOpenId(undefined)} onEntityHistory={onEntityHistory} />
    </div>
  );
}
