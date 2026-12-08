import React, { useMemo } from "react";
import { Dropdown, Button } from "antd";
import type { MenuProps } from "antd";
import { MoreOutlined } from "@ant-design/icons";
import { useCan } from "../authz/useCan";
import { hasPerm, type Need } from "../authz/authz";

export type ActionKey =
  | "view"
  | "addressHistory"
  | "ownerHistory"
  | "purchaseDefaults"
  | "edit"
  | "resetPassword"
  | "assignEmployee"
  | "assignRoles"
  | "delete"
  | "public"
  | "void"
  | "draft"
  | "approve"
  | "reject"
  | "cancel"
  | "copyNotice"
  | "printNotice"
  | "printDecision"
  | "sendMoit";

export type ActionItem = {
  key: ActionKey;
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  need?: Need;
};

export function CommonActionMenu({
  items,
  onAction,
  ariaLabel = "Chức năng",
  compact = false,
}: {
  items: ActionItem[];
  ariaLabel?: string;
  /** Chỉ hiện nút ⋮, dùng cho cột thao tác hẹp. */
  compact?: boolean;
  onAction: (key: ActionKey) => void;
}) {
  const { permissions, ready } = useCan();

  const allowedItems = useMemo(() => {
    if (!ready) return [];
    return items.filter((x) => !x.need || hasPerm({ permissions }, x.need));
  }, [items, permissions, ready]);

  const menuItems: MenuProps["items"] = allowedItems.map((x) => ({
    key: x.key,
    label: x.label,
    icon: x.icon,
    danger: x.danger,
    disabled: x.disabled,
  }));

  return (
    <Dropdown
      trigger={["click"]}
      placement={compact ? "bottomRight" : "bottomLeft"}
      menu={{
        items: menuItems,
        onClick: (info) => { info.domEvent.stopPropagation(); onAction(info.key as ActionKey); },
      }}
    >
      <Button
        size="small"
        type={compact ? "text" : "default"}
        icon={<MoreOutlined />}
        aria-label={ariaLabel}
        onClick={event => event.stopPropagation()}
        disabled={!ready || menuItems.length === 0}
      >
        {compact ? null : "Chức năng"}
      </Button>
    </Dropdown>
  );
}
