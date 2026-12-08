import React from "react";
import { Button, Dropdown, Space } from "antd";
import type { MenuProps } from "antd";
import { DownOutlined, PrinterOutlined, SafetyCertificateOutlined, SettingOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { useSalesPrintMeta } from "../api";
import { isOrderPrintKind, ORDER_PRINT_KINDS, SALES_PRINT_KIND_ORDER, type SalesPrintKind } from "../types";
import { CustomerOrdersPrintModal } from "./CustomerOrdersPrintModal";
import { CustomerPrintModal } from "./CustomerPrintModal";

const MANAGE_KEY = "manage-templates";
const ALL_ORDERS_KEY = "all-orders";
type PrintKey = SalesPrintKind | typeof ALL_ORDERS_KEY;

/**
 * Hai nút in của màn khách hàng, cùng danh sách chứng từ:
 * - **In**: in đóng dấu — tên chứng từ giữ nguyên.
 * - **In (KS)**: in ký số — mỗi chứng từ một bản, đưa vào danh sách chờ ký của module Ký số; tên có "(KS)".
 */
export function CustomerPrintMenu({ customer }: { customer: { id: string; code?: string | null; name: string } | null }) {
  const { can } = useCan();
  const navigate = useNavigate();
  const canPrint = can(PERMS.SALES_VIEW);
  const meta = useSalesPrintMeta(canPrint).data;
  const [kind, setKind] = React.useState<PrintKey | null>(null);
  const [sign, setSign] = React.useState(false);
  if (!canPrint) return null;

  const kinds = SALES_PRINT_KIND_ORDER.filter((k) => k !== "DEBT_RECONCILIATION" || can(PERMS.SALES_RECEIVABLE_VIEW));
  const label = (k: SalesPrintKind) => meta?.kinds.find((item) => item.kind === k)?.label ?? k;
  const items = (suffix: string): MenuProps["items"] => [
    {
      key: "orders",
      type: "group",
      label: `Đơn đặt hàng · ${customer?.code ?? customer?.name ?? ""}`,
      children: [
        { key: ALL_ORDERS_KEY, label: `Tất cả loại đơn${suffix}` },
        ...kinds.filter(isOrderPrintKind).map((k) => ({ key: k, label: `${label(k)}${suffix}` })),
      ],
    },
    { key: "documents", type: "group", label: "Bảng kê, biên bản", children: kinds.filter((k) => !isOrderPrintKind(k)).map((k) => ({ key: k, label: `${label(k)}${suffix}` })) },
    ...(suffix ? [] : [{ type: "divider" as const }, { key: MANAGE_KEY, icon: <SettingOutlined />, label: "Quản lý mẫu in" }]),
  ];
  const onClick =
    (ks: boolean): MenuProps["onClick"] =>
    ({ key }) => {
      if (key === MANAGE_KEY) {
        navigate("/sales/print-templates");
        return;
      }
      setSign(ks);
      setKind(key as PrintKey);
    };
  const noCustomer = customer ? undefined : "Chọn một khách hàng để in";

  return (
    <>
      <Space size={6}>
        <Dropdown trigger={["click"]} placement="bottomRight" disabled={!customer} menu={{ items: items(""), onClick: onClick(false) }}>
          <Button size="small" icon={<PrinterOutlined />} disabled={!customer} title={noCustomer}>
            In <DownOutlined />
          </Button>
        </Dropdown>
        <Dropdown trigger={["click"]} placement="bottomRight" disabled={!customer} menu={{ items: items(" (KS)"), onClick: onClick(true) }}>
          <Button size="small" icon={<SafetyCertificateOutlined />} disabled={!customer} title={noCustomer ?? "Tạo bản ký số, đưa vào danh sách chờ ký"}>
            In (KS) <DownOutlined />
          </Button>
        </Dropdown>
      </Space>
      {customer && kind === ALL_ORDERS_KEY && <CustomerOrdersPrintModal sign={sign} customer={customer} initialKinds={ORDER_PRINT_KINDS} onClose={() => setKind(null)} />}
      {customer && kind && kind !== ALL_ORDERS_KEY && <CustomerPrintModal open sign={sign} kind={kind} customer={customer} onClose={() => setKind(null)} />}
    </>
  );
}
