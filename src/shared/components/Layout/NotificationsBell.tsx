import { useState } from "react";
import { Badge, Button, Drawer, Empty, List, Space, Spin, Tag, Typography } from "antd";
import { BellOutlined, CheckOutlined, FileExclamationOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotificationQuick, useNotificationRealtime, useNotificationUnreadCount } from "../../../features/notifications/hooks";
import { notificationPath } from "../../../features/notifications/notification-navigation";
import { notificationTag } from "../../../features/notifications/labels";
import type { CommonNotification } from "../../../features/notifications/types";
import { useAppSession } from "../../authz/AppSessionProvider";
import "../../../features/notifications/notification-center.css";

export default function NotificationsBell({ extraCount = 0 }: { extraCount?: number }) {
  const navigate = useNavigate();
  const { ready, bootstrap } = useAppSession();
  const [open, setOpen] = useState(false);
  useNotificationRealtime(ready);
  const quick = useNotificationQuick();
  const count = useNotificationUnreadCount();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const contracts = bootstrap?.data?.notifications?.contracts;
  const expiring = contracts?.expiringCount ?? 0;
  const expired = contracts?.expiredCount ?? 0;
  const hasContracts = expiring + expired > 0;
  const unread = count.data?.count ?? 0;
  const badgeCount = extraCount + unread + (hasContracts ? 1 : 0);
  const tasks = quick.data?.tasks ?? [];
  const updates = quick.data?.updates ?? [];
  const items = [...tasks, ...updates];
  const summaryText = [tasks.length ? `${tasks.length} việc cần xử lý` : "", updates.length ? `${updates.length} tin mới nhất` : ""]
    .filter(Boolean)
    .join(" · ");
  const go = (path: string) => { setOpen(false); navigate(path); };
  const openItem = (item: CommonNotification) => {
    if (item.status === "UNREAD") markRead.mutate(item.id);
    const path = notificationPath(item);
    if (path) go(path);
  };
  return <>
    <Badge count={badgeCount} size="small" offset={[-2, 3]}><button type="button" className="notification-bell-button" aria-label={`Thông báo${badgeCount ? `, ${badgeCount} chưa đọc` : ""}`} onClick={() => setOpen(true)}><BellOutlined /></button></Badge>
    <Drawer title={<Space><BellOutlined /><span>Thông báo</span>{unread > 0 && <Tag color="blue">{unread} chưa đọc</Tag>}</Space>} placement="right" width={460} open={open} onClose={() => setOpen(false)} extra={unread > 0 ? <Button type="text" icon={<CheckOutlined />} loading={markAllRead.isPending} onClick={() => markAllRead.mutate()}>Đọc tất cả</Button> : null}>
      <div className="notification-center-toolbar"><Typography.Text type="secondary">{summaryText}</Typography.Text><Button type="link" onClick={() => go("/notifications")}>Xem tất cả</Button></div>
      {/* Cảnh báo hợp đồng được tính vào số trên chuông nên phải hiện ở đây, không thì số và danh sách lệch nhau. */}
      {hasContracts && (
        <div className="notification-center-item is-unread" role="button" tabIndex={0} onClick={() => go("/contracts/expiry-report")} onKeyDown={(event) => { if (event.key === "Enter") go("/contracts/expiry-report"); }}>
          <span className="notification-center-dot" />
          <div style={{ width: "100%" }}>
            <div className="notification-center-title"><Space size={6}><Tag color="red" icon={<FileExclamationOutlined />}>Hợp đồng</Tag><Typography.Text strong>Hợp đồng cần gia hạn</Typography.Text></Space></div>
            <Typography.Text className="notification-center-body">{[expired ? `${expired} hợp đồng đã hết hạn` : "", expiring ? `${expiring} hợp đồng sắp hết hạn` : ""].filter(Boolean).join(", ")}</Typography.Text>
          </div>
        </div>
      )}
      <Spin spinning={quick.isLoading}>{items.length ? <List className="notification-center-list" dataSource={items} renderItem={(item) => {
        const tag = notificationTag(item);
        return <List.Item className={`notification-center-item ${item.status === "UNREAD" ? "is-unread" : ""}`} onClick={() => openItem(item)}>
          {item.status === "UNREAD" && <span className="notification-center-dot" />}
          <div style={{ width: "100%" }}><div className="notification-center-title"><Space size={6}><Tag color={tag.color}>{tag.label}</Tag><Typography.Text strong>{item.title}</Typography.Text></Space></div><Typography.Text className="notification-center-body">{item.body}</Typography.Text></div>
        </List.Item>;
      }} /> : hasContracts ? null : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có thông báo mới" style={{ marginTop: 72 }} />}</Spin>
    </Drawer>
  </>;
}
