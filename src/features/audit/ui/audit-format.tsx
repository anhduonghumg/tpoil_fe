import React from "react";
import type { AuditRow } from "../types";

export const SOURCE_LABEL: Record<string, string> = { WEB: "Web", SYSTEM: "Hệ thống tự động", IMPORT: "Nhập Excel" };

/** Nhãn hành động có màu theo nhóm: tạo / sửa / xóa / duyệt / hoàn tác / bảo mật. */
export function ActionPill({ row }: { row: Pick<AuditRow, "actionLabel" | "tone" | "action"> }) {
  return <span className={`audit-pill audit-pill-${row.tone}`}>{row.actionLabel || row.action}</span>;
}

export function actorName(row: Pick<AuditRow, "user" | "action" | "source">) {
  if (row.user) return row.user.name;
  if (row.action === "LOGIN_FAILED") return "Không xác định";
  return row.source === "SYSTEM" ? "Hệ thống" : "—";
}

/** "KH0012 – Công ty A"; thiếu phần nào thì bỏ phần đó. */
export function entityTitle(row: Pick<AuditRow, "entityCode" | "entityName">) {
  if (row.entityCode && row.entityName && row.entityCode === row.entityName) return row.entityCode;
  return [row.entityCode, row.entityName].filter(Boolean).join(" – ");
}

/** Trình duyệt · hệ điều hành từ User-Agent, đủ để quản trị nhận ra máy. */
export function deviceOf(ua: string | null) {
  if (!ua) return "—";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Trình duyệt khác";
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad/.test(ua)
        ? "iOS"
        : /Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return [browser, os].filter(Boolean).join(" · ");
}
