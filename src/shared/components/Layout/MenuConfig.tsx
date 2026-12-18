import React from "react";
import {
  DashboardOutlined,
  ShoppingCartOutlined,
  DatabaseOutlined,
  UserOutlined,
  ApartmentOutlined,
  TeamOutlined,
  SolutionOutlined,
  UnorderedListOutlined,
  DeploymentUnitOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import { PERMS } from "../../authz/perms";

export type NavItem = {
  key: string;
  label: string;
  icon?: JSX.Element;
  children?: NavItem[];
  need?: string | string[];
  needAny?: string[];
  /** "group" dựng tiêu đề mục, không bấm được. */
  type?: "group";
};

export const NAV_ITEMS: NavItem[] = [
  { key: "/", label: "Dashboard", icon: <DashboardOutlined /> },
  {
    key: "/operations",
    label: "Vận hành",
    icon: <DeploymentUnitOutlined />,
    need: PERMS.OPERATIONS_VIEW,
    children: [
      { key: "/operations", label: "Dashboard vận hành" },
      {
        key: "/operations/charter-orders",
        label: "Thuê tàu",
        children: [
          { key: "/operations/ship-charters/dashboard", label: "Dashboard thuê tàu" },
          { key: "/operations/charter-orders", label: "Đơn thuê tàu" },
          { key: "/operations/shipping-agent-registrations", label: "Đăng ký đại lý tàu" },
          { key: "/operations/ship-owners", label: "Chủ tàu / Đơn vị vận tải biển" },
          { key: "/operations/vessels", label: "Danh mục tàu" },
          { key: "/operations/vessel-documents", label: "Hồ sơ con tàu" },
          { key: "/operations/charter-contracts", label: "Hợp đồng thuê tàu" },
          { key: "/operations/charter-appendices", label: "Phụ lục hợp đồng thuê tàu" },
          { key: "/operations/freight-rates", label: "Bảng giá thuê tàu" },
        ],
      },
      {
        key: "/operations/charter-insurances",
        label: "Bảo hiểm & giám định",
        children: [
          { key: "/operations/charter-insurances", label: "Bảo hiểm hàng hóa" },
          { key: "/operations/charter-inspections", label: "Giám định hàng hóa" },
        ],
      },
      {
        key: "/operations/vehicles",
        label: "Quản lý xe",
        need: PERMS.OPERATIONS_ROAD_MANAGE,
        children: [
          { key: "/operations/vehicles", label: "Danh mục xe" },
          { key: "/operations/drivers", label: "Lái xe" },
          { key: "/operations/vehicle-documents", label: "Hồ sơ xe" },
          { key: "/operations/driver-documents", label: "Hồ sơ lái xe" },
          { key: "/operations/sales-transport-requests", label: "Đơn có cước vận chuyển" },
          { key: "/operations/transport-vehicle-settings", label: "Định mức xe và nhiên liệu" },
          { key: "/operations/vehicle-fuel-logs", label: "Nhật ký đổ dầu xe" },
          { key: "/operations/vehicle-maintenance-expenses", label: "Sửa chữa và thay thế xe" },
          { key: "/operations/vehicle-monthly-fixed-costs", label: "Khấu hao và lương lái xe" },
          { key: "/operations/vehicle-efficiency-report", label: "Hiệu quả xe theo tháng" },
          { key: "/operations/vehicle-dispatches", label: "Đơn điều xe / chuyến xe" },
        ],
      },
      {
        key: "/operations/inventory-availability",
        label: "Quản lý kho",
        children: [
          { key: "/operations/warehouse-dashboard", label: "Dashboard kho" },
          { key: "/operations/daily-stock-report", label: "Báo cáo tồn hằng ngày" },
          { key: "/settings/inventory", label: "Danh mục kho" },
          { key: "/operations/storage-contracts", label: "Hợp đồng thuê kho" },
          { key: "/operations/inventory-availability", label: "Tồn kho kinh doanh" },
          { key: "/operations/inventory-receipts", label: "Nhập kho mua hàng" },
          { key: "/operations/inventory-accounting", label: "Tồn kho kế toán" },
          { key: "/operations/daily-stock-reconciliation", label: "Đối chiếu kho hằng ngày", need: PERMS.OPERATIONS_WAREHOUSE_MANAGE },
          { key: "/operations/expected-inventory", label: "Hàng dự kiến" },
          { key: "/operations/warehouse-transfers", label: "Chuyển kho" },
          { key: "/operations/inventory-matrix", label: "Ma trận tồn kho" },
        ],
      },
    ],
  },
  {
    key: "/orders",
    label: "Đơn hàng",
    icon: <ShoppingCartOutlined />,
  },
  {
    key: "/inventory",
    label: "Kho hàng",
    icon: <DatabaseOutlined />,
  },
  {
    key: "/users",
    label: "Người dùng",
    icon: <UserOutlined />,
    need: PERMS.USERS_VIEW,
  },
  {
    key: "/employees",
    label: "Nhân viên",
    icon: <UserOutlined />,
    need: PERMS.USERS_VIEW,
  },
  {
    key: "/department",
    label: "Phòng ban",
    icon: <ApartmentOutlined />,
  },
  {
    key: "/customers",
    label: "Khách hàng",
    icon: <TeamOutlined />,
  },
  { key: "/suppliers", label: "Nhà cung cấp", icon: <TeamOutlined /> },
  { key: "/purchase/input-invoices", label: "Hóa đơn đầu vào", icon: <DatabaseOutlined />, needAny: [PERMS.INPUT_VIEW, PERMS.INPUT_SYNC] },
  { key: "/purchase/payables", label: "Công nợ phải trả NCC", icon: <DatabaseOutlined />, needAny: [PERMS.PURCHASES_VIEW, PERMS.BANKING_VIEW] },
  {
    key: "/contracts",
    label: "Hợp đồng",
    icon: <SolutionOutlined />,
  },
  {
    key: "/contractTypes",
    label: "Loại hợp đồng",
    icon: <UnorderedListOutlined />,
  },
  {
    key: "/cron",
    label: "Công việc định kỳ",
    icon: <UnorderedListOutlined />,
    need: PERMS.SYSTEM_RBAC_ADMIN,
  },
  {
    key: "/settings/backups",
    label: "Sao lưu dữ liệu",
    icon: <DatabaseOutlined />,
    need: PERMS.SYSTEM_RBAC_ADMIN,
  },
  {
    key: "/settings/roles",
    label: "Phân quyền",
    icon: <UnorderedListOutlined />,
    need: PERMS.SYSTEM_RBAC_ADMIN,
  },
  {
    key: "/settings/audit-logs",
    label: "Nhật ký hệ thống",
    icon: <UnorderedListOutlined />,
    need: PERMS.SYSTEM_AUDIT_VIEW,
  },
  {
    key: "/settings/signing",
    label: "Ký số HSM",
    icon: <SafetyCertificateOutlined />,
    need: PERMS.SYSTEM_SIGNING_CONFIGURE,
  },
  {
    key: "/settings/opening-balances",
    label: "Số dư đầu kỳ",
    icon: <DatabaseOutlined />,
    need: PERMS.SYSTEM_OPENING_BALANCES_VIEW,
  },
  {
    key: "/settings/customer-groups",
    label: "Nhóm khách hàng",
    icon: <TeamOutlined />,
  },
  {
    key: "/settings/merchant-types",
    label: "Loại thương nhân",
    icon: <TeamOutlined />,
  },
  {
    key: "/settings/products",
    label: "Sản phẩm",
    icon: <TeamOutlined />,
  },
  {
    key: "/settings/supplierLocations",
    label: "Kho hàng",
    icon: <TeamOutlined />,
  },
];
