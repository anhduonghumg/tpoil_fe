import React from "react";
import {
  ApartmentOutlined,
  AuditOutlined,
  BankOutlined,
  BarChartOutlined,
  BellOutlined,
  BookOutlined,
  FileExcelOutlined,
  CalculatorOutlined,
  CheckCircleOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  ContainerOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  DollarOutlined,
  DownloadOutlined,
  FileDoneOutlined,
  FileProtectOutlined,
  FileSearchOutlined,
  FileSyncOutlined,
  FileTextOutlined,
  FormOutlined,
  GoldOutlined,
  HddOutlined,
  OrderedListOutlined,
  PercentageOutlined,
  ReconciliationOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  ShoppingCartOutlined,
  SolutionOutlined,
  SwapOutlined,
  TeamOutlined,
  ToolOutlined,
  TruckOutlined,
  UploadOutlined,
  UserOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { PERMS } from "../../shared/authz/perms";
import type {
  DepartmentWorkspace,
  DepartmentWorkspaceKey,
  WorkspaceDashboard,
  WorkspaceMenuItem,
  WorkspaceProcessStep,
  WorkspaceReport,
  WorkspaceShortcut,
} from "./types";

export const DEFAULT_WORKSPACES: DepartmentWorkspace[] = [
  {
    key: "purchase",
    name: "Mua hàng",
    departmentCode: "PURCHASE",
    dashboardKey: "purchase.dashboard",
    isPrimary: true,
  },
  {
    key: "banking",
    name: "Ngân hàng",
    departmentCode: "BANKING",
    dashboardKey: "banking.dashboard",
  },
  {
    key: "sales",
    name: "Bán hàng",
    departmentCode: "SALES",
    dashboardKey: "sales.dashboard",
  },
  {
    key: "operations",
    name: "Vận hành",
    departmentCode: "OPERATIONS",
    dashboardKey: "operations.dashboard",
  },
  {
    key: "warehouse",
    name: "Kho",
    departmentCode: "WAREHOUSE",
    dashboardKey: "warehouse.dashboard",
  },
  {
    key: "legal",
    name: "Pháp chế",
    departmentCode: "LEGAL",
    dashboardKey: "legal.dashboard",
  },
  {
    key: "executive",
    name: "Ban giám đốc",
    departmentCode: "EXECUTIVE",
    dashboardKey: "executive.dashboard",
  },
  {
    key: "admin",
    name: "Quản trị",
    departmentCode: "ADMIN",
    dashboardKey: "admin.dashboard",
  },
];

/** "Việc của tôi" luôn đứng đầu menu mọi khu vực (kể cả menu lấy từ máy chủ), không cần quyền riêng. */
export const MY_TASKS_MENU_ITEM: WorkspaceMenuItem = {
  key: "/my-tasks",
  label: "Việc của tôi",
  icon: <CheckSquareOutlined />,
};

export const WORKSPACE_MENU: Record<string, WorkspaceMenuItem[]> = {
  purchase: [
    { key: "/my-tasks", label: "Việc của tôi", icon: <CheckSquareOutlined /> },
    { key: "/dashboard", label: "Tổng quan", icon: <DashboardOutlined />, need: PERMS.PURCHASES_VIEW },
    { key: "/contracts", label: "Hợp đồng", icon: <SolutionOutlined />, need: PERMS.CONTRACTS_VIEW },
    { key: "/purchase-terms", label: "Mua kỳ hạn", icon: <FileDoneOutlined />, need: PERMS.PURCHASES_VIEW },
    {
      key: "commercial-purchases",
      label: "Mua thương mại",
      icon: <ShoppingCartOutlined />,
      children: [
        { key: "/commercial-purchases/lots", label: "Mua lô", need: PERMS.PURCHASES_VIEW },
        { key: "/commercial-purchases/retail", label: "Mua lẻ", need: PERMS.PURCHASES_VIEW },
      ],
    },
    { key: "/purchase/input-invoices", label: "Hóa đơn đầu vào", icon: <FileDoneOutlined />, needAny: [PERMS.INPUT_VIEW, PERMS.INPUT_SYNC] },
    { key: "/operations/inventory-receipts", label: "Nhập kho", icon: <DatabaseOutlined />, needAny: [PERMS.PURCHASES_VIEW, PERMS.OPERATIONS_WAREHOUSE_MANAGE] },
    { key: "/purchase/payables", label: "Công nợ phải trả NCC", icon: <CalculatorOutlined />, needAny: [PERMS.PURCHASES_VIEW, PERMS.BANKING_VIEW] },
    { key: "/suppliers", label: "Nhà cung cấp", icon: <TeamOutlined />, need: PERMS.PURCHASES_VIEW },
    { key: "/settings/merchant-types", label: "Loại thương nhân", icon: <TeamOutlined />, need: PERMS.PURCHASES_VIEW },
    { key: "/purchase-order-templates", label: "Mẫu đơn đặt hàng", icon: <FileTextOutlined />, need: PERMS.PURCHASES_VIEW },
    { key: "/purchase/goods-origins", label: "Nguồn gốc hàng", icon: <OrderedListOutlined />, need: PERMS.PURCHASES_VIEW },
    { key: "/settings/products", label: "Hàng hóa, dịch vụ", icon: <GoldOutlined />, need: PERMS.PRODUCTS_VIEW },
    {
      key: "purchase-price-config",
      label: "Giá & thuế",
      icon: <BarChartOutlined />,
      children: [
        { key: "/purchase/platts-prices", label: "Platts/MOPS", need: PERMS.PURCHASES_VIEW },
        { key: "/purchase/vcb-rates", label: "Tỷ giá VCB", need: PERMS.PURCHASES_VIEW },
        { key: "/purchase/tax-rates", label: "Thuế GTGT", need: PERMS.PURCHASES_VIEW },
        { key: "/purchase/environment-taxes", label: "Phí BVMT", need: PERMS.PURCHASES_VIEW },
      ],
    },
  ],
  /**
   * Ngân hàng theo vòng việc hằng ngày: chi tiền → đối soát sao kê → xem số dư. Trước đây 8 mục
   * chia theo loại chứng từ (duyệt chi / thực hiện chi / sao kê / thu tiền / báo cáo…).
   */
  banking: [
    { key: "/my-tasks", label: "Việc của tôi", icon: <CheckSquareOutlined /> },
    { key: "/banking/payments", label: "Chi tiền", icon: <BankOutlined />, need: PERMS.BANKING_VIEW },
    { key: "/banking/reconcile", label: "Đối soát sao kê", icon: <ReconciliationOutlined />, need: PERMS.BANKING_VIEW },
    { key: "/banking", label: "Số dư & dòng tiền", icon: <DollarOutlined />, need: PERMS.BANKING_VIEW },
    { key: "/purchase/payables", label: "Công nợ phải trả NCC", icon: <CalculatorOutlined />, needAny: [PERMS.PURCHASES_VIEW, PERMS.BANKING_VIEW] },
    { key: "/banking/approvals", label: "Duyệt chi", icon: <CheckCircleOutlined />, needAny: [PERMS.PURCHASES_PAYMENT_REQUESTS_APPROVE, PERMS.OPERATIONS_PAYMENT_REQUESTS_APPROVE] },
    {
      key: "banking-settings",
      label: "Cài đặt",
      icon: <SettingOutlined />,
      children: [
        { key: "/bank-accounts", label: "Tài khoản công ty", need: PERMS.BANKING_VIEW },
        { key: "/bank-import-templates", label: "Mẫu import sao kê", need: PERMS.BANKING_VIEW },
        { key: "/bank-purposes", label: "Mục đích chi", need: PERMS.BANKING_VIEW },
      ],
    },
  ],
  /**
   * Gom nhóm theo loại việc, cùng kiểu với menu mua hàng. Trước đây 18 mục để phẳng nên
   * lúc nào cũng phải cuộn, và những màn đi liền nhau trong quy trình lại nằm cách nhau
   * cả chục dòng — "Phê duyệt đơn bán" ở tận cuối trong khi nó là bước ngay sau "Đơn bán".
   *
   * Thứ tự trong nhóm "Đơn hàng" bám đúng luồng: lập đơn → duyệt → rút lô → xuất kho.
   */
  sales: [
    { key: "/dashboard", label: "Tổng quan bán hàng", icon: <DashboardOutlined />, need: PERMS.SALES_VIEW },
    { key: "/sales/customer-360", label: "Khách hàng 360°", icon: <UserOutlined />, need: PERMS.SALES_PROFITABILITY_VIEW },
    {
      key: "sales-orders",
      label: "Đơn hàng",
      icon: <OrderedListOutlined />,
      children: [
        { key: "/sales/orders", label: "Đơn bán", need: PERMS.SALES_VIEW },
        { key: "/sales/approvals", label: "Phê duyệt đơn bán", need: PERMS.SALES_VIEW },
        { key: "/sales/quotas", label: "Hạn mức bán", need: PERMS.SALES_VIEW },
        { key: "/sales/withdrawals", label: "Rút lô", need: PERMS.SALES_VIEW },
        { key: "/sales/deliveries", label: "Lệnh xuất kho", needAny: [PERMS.SALES_VIEW, PERMS.SALES_DELIVERY_CONFIRM] },
        { key: "/sales/customer-stock", label: "Tồn kho của khách", need: PERMS.SALES_VIEW },
        { key: "/sales/consignment-statements", label: "Bảng kê giao nhận", need: PERMS.SALES_VIEW },
        { key: "/sales/document-check", label: "Theo dõi chứng từ", need: PERMS.SALES_VIEW },
      ],
    },
    {
      key: "sales-billing",
      label: "Hóa đơn & công nợ",
      icon: <FileTextOutlined />,
      children: [
        {
          key: "/sales/invoices",
          label: "Hóa đơn bán hàng",
          needAny: [PERMS.SALES_INVOICE_VIEW, PERMS.SALES_INVOICE_ISSUE],
        },
        {
          key: "/sales/output-invoices",
          label: "Hóa đơn đầu ra (CQT)",
          needAny: [PERMS.SALES_INVOICE_VIEW, PERMS.SALES_INVOICE_ISSUE, PERMS.INPUT_SYNC],
        },
        {
          key: "/sales/receivables",
          label: "Công nợ phải thu",
          need: PERMS.SALES_RECEIVABLE_VIEW,
        },
        {
          key: "/sales/payment-plans",
          label: "Kế hoạch thanh toán",
          need: PERMS.SALES_RECEIVABLE_VIEW,
        },
        {
          key: "/sales/receivable-interest",
          label: "Lãi bị mất do khách nợ",
          need: PERMS.SALES_RECEIVABLE_VIEW,
        },
        {
          key: "/sales/receipts",
          label: "Thu tiền & đối soát",
          need: PERMS.SALES_RECEIVABLE_VIEW,
        },
        {
          key: "/settings/opening-balances",
          label: "Số dư đầu kỳ",
          need: PERMS.SYSTEM_OPENING_BALANCES_VIEW,
        },
      ],
    },
    {
      key: "sales-reports",
      label: "Báo cáo",
      icon: <BarChartOutlined />,
      children: [
        {
          key: "/sales/invoice-register",
          label: "Bảng kê hóa đơn bán ra",
          needAny: [PERMS.SALES_INVOICE_VIEW, PERMS.SALES_INVOICE_ISSUE],
        },
        {
          key: "/operations/misa-reconciliation",
          label: "Đối soát hệ thống – MISA",
          needAny: [PERMS.OPERATIONS_VIEW, PERMS.SALES_RECONCILE, PERMS.SALES_INVOICE_VIEW],
        },
        {
          key: "/sales/reports",
          label: "Báo cáo điều hành",
          need: PERMS.SALES_PROFITABILITY_VIEW,
        },
        {
          key: "/sales/profitability",
          label: "Lãi/lỗ theo nguồn mua",
          need: PERMS.SALES_PROFITABILITY_VIEW,
        },
      ],
    },
    {
      key: "sales-catalog",
      label: "Danh mục",
      icon: <TeamOutlined />,
      children: [
        { key: "/customers", label: "Khách hàng" },
        { key: "/settings/merchant-types", label: "Loại thương nhân" },
        { key: "/settings/products", label: "Hàng hóa" },
        { key: "/contracts", label: "Hợp đồng bán hàng" },
        { key: "/sales/aliases", label: "Cách khách viết tên", needAny: [PERMS.SALES_VIEW, PERMS.SALES_ALIAS_MANAGE] },
      ],
    },
    {
      key: "sales-config",
      label: "Cấu hình",
      icon: <SettingOutlined />,
      children: [
        {
          key: "/sales/credit",
          label: "Cấu hình tín dụng",
          needAny: [PERMS.SALES_RECEIVABLE_VIEW, PERMS.SALES_CREDIT_MANAGE],
        },
        {
          key: "/sales/invoices/settings",
          label: "Cấu hình xuất hóa đơn",
          needAny: [PERMS.SALES_INVOICE_VIEW, PERMS.SALES_INVOICE_ISSUE],
        },
        { key: "/sales/print-templates", label: "Mẫu in bán hàng", need: PERMS.SALES_VIEW },
      ],
    },
  ],
  operationsLegacy: [
    { key: "/dashboard", label: "Tổng quan vận hành", icon: <DashboardOutlined /> },
    { key: "/settings/inventory", label: "Tồn kho", icon: <DatabaseOutlined /> },
    { key: "/purchase-terms", label: "Giao nhận", icon: <TruckOutlined /> },
    { key: "/settings/inventory", label: "Đối chiếu kho", icon: <SwapOutlined /> },
    { key: "/purchase-terms", label: "Tàu/chuyến biển", icon: <ContainerOutlined /> },
    { key: "/purchase-terms", label: "Logistics", icon: <TruckOutlined /> },
    { key: "/purchase-terms", label: "Hao hụt", icon: <WarningOutlined /> },
  ],
  operations: [
    { key: "/my-tasks", label: "Việc của tôi", icon: <CheckSquareOutlined /> },
    {
      key: "/operations",
      label: "Tổng quan vận hành",
      icon: <DashboardOutlined />,
      need: PERMS.OPERATIONS_VIEW,
    },
    {
      key: "/operations/price-discounts",
      label: "Giá bán",
      icon: <PercentageOutlined />,
      need: PERMS.OPERATIONS_VIEW,
    },
    {
      key: "operations-charter",
      label: "Thuê tàu",
      icon: <ContainerOutlined />,
      need: PERMS.OPERATIONS_VIEW,
      children: [
        {
          key: "charter-work", label: "Nghiệp vụ", type: "group",
          children: [
            { key: "/operations/ship-charters/dashboard", label: "Tổng quan thuê tàu" },
            { key: "/operations/charter-orders", label: "Đơn thuê tàu" },
            { key: "/operations/shipping-agent-registrations", label: "Đăng ký đại lý tàu" },
          ],
        },
        {
          key: "charter-contracts", label: "Hợp đồng & giá cước", type: "group",
          children: [
            { key: "/operations/charter-contracts", label: "Hợp đồng thuê tàu" },
            { key: "/operations/charter-appendices", label: "Phụ lục hợp đồng thuê tàu" },
            { key: "/operations/freight-rates", label: "Bảng giá thuê tàu" },
          ],
        },
        {
          key: "charter-catalog", label: "Danh mục & hồ sơ", type: "group",
          children: [
            { key: "/operations/ship-owners", label: "Chủ tàu / Đơn vị vận tải biển" },
            { key: "/operations/vessels", label: "Danh mục tàu" },
            { key: "/operations/vessel-documents", label: "Hồ sơ con tàu" },
          ],
        },
      ],
    },
    {
      key: "operations-cargo-insurance",
      label: "Bảo hiểm & giám định",
      icon: <SafetyCertificateOutlined />,
      need: PERMS.OPERATIONS_VIEW,
      children: [
        { key: "/operations/charter-insurances", label: "Bảo hiểm hàng hóa" },
        { key: "/operations/charter-inspections", label: "Giám định hàng hóa" },
      ],
    },
    {
      key: "operations-road",
      label: "Quản lý xe",
      icon: <TruckOutlined />,
      need: PERMS.OPERATIONS_ROAD_MANAGE,
      children: [
        {
          key: "road-dispatch", label: "Điều phối", type: "group",
          children: [
            { key: "/operations/sales-transport-requests", label: "Đơn có cước vận chuyển" },
            { key: "/operations/vehicle-dispatches", label: "Đơn điều xe / chuyến xe" },
          ],
        },
        {
          key: "road-costs", label: "Chi phí", type: "group",
          children: [
            { key: "/operations/vehicle-fuel-logs", label: "Nhật ký đổ dầu xe" },
            { key: "/operations/vehicle-maintenance-expenses", label: "Sửa chữa và thay thế xe" },
            { key: "/operations/vehicle-monthly-fixed-costs", label: "Khấu hao và lương lái xe" },
          ],
        },
        {
          key: "road-reports", label: "Báo cáo", type: "group",
          children: [
            { key: "/operations/vehicle-efficiency-report", label: "Hiệu quả xe theo tháng" },
          ],
        },
        {
          key: "road-catalog", label: "Danh mục & thiết lập", type: "group",
          children: [
            { key: "/operations/vehicles", label: "Danh mục xe" },
            { key: "/operations/drivers", label: "Lái xe" },
            { key: "/operations/vehicle-documents", label: "Hồ sơ xe" },
            { key: "/operations/driver-documents", label: "Hồ sơ lái xe" },
            { key: "/operations/transport-vehicle-settings", label: "Định mức xe và nhiên liệu" },
          ],
        },
      ],
    },
    {
      key: "/operations/warehouse-dashboard",
      label: "Quản lý kho",
      icon: <DatabaseOutlined />,
      need: PERMS.OPERATIONS_VIEW,
    },
  ],
  /**
   * Kho tách khỏi Vận hành thành workspace riêng: 12 mục để phẳng trong một submenu
   * thì thủ kho phải tự đoán mục nào là danh mục, mục nào là việc hằng ngày.
   *
   * Đưa nghiệp vụ hằng ngày và tồn kho lên trước, danh mục khai báo xuống cuối.
   * Vận hành chỉ giữ một lối vào
   * Dashboard kho, tránh hai bản danh sách kho trôi lệch nhau.
   */
  warehouse: [
    { key: "/my-tasks", label: "Việc của tôi", icon: <CheckSquareOutlined /> },
    {
      key: "warehouse-overview",
      label: "TỔNG QUAN",
      type: "group",
      need: PERMS.OPERATIONS_VIEW,
      children: [
        {
          key: "/operations/warehouse-dashboard",
          label: "Tổng quan kho",
          icon: <DashboardOutlined />,
        },
      ],
    },
    {
      key: "warehouse-operations",
      label: "NGHIỆP VỤ",
      type: "group",
      children: [
        {
          key: "/operations/inventory-receipts",
          label: "Nhập kho",
          need: PERMS.OPERATIONS_VIEW,
          icon: <DownloadOutlined />,
        },
        { key: "/sales/deliveries", label: "Xuất kho", icon: <UploadOutlined />, needAny: [PERMS.SALES_VIEW, PERMS.SALES_DELIVERY_CONFIRM] },
        {
          key: "/operations/warehouse-transfers",
          label: "Chuyển kho",
          need: PERMS.OPERATIONS_VIEW,
          icon: <SwapOutlined />,
        },
        {
          key: "/operations/expected-inventory",
          label: "Hàng dự kiến",
          need: PERMS.OPERATIONS_VIEW,
          icon: <ClockCircleOutlined />,
        },
      ],
    },
    {
      key: "warehouse-stock",
      label: "TỒN KHO",
      type: "group",
      needAny: [PERMS.OPERATIONS_VIEW, PERMS.OPERATIONS_WAREHOUSE_MANAGE],
      children: [
        {
          key: "/operations/inventory-availability",
          need: PERMS.OPERATIONS_VIEW,
          label: "Tồn kho kinh doanh",
          icon: <DatabaseOutlined />,
        },
        {
          key: "/operations/inventory-accounting",
          need: PERMS.OPERATIONS_VIEW,
          label: "Tồn kho kế toán",
          icon: <ReconciliationOutlined />,
        },
        {
          key: "/operations/daily-stock-reconciliation",
          label: "Đối chiếu kho hằng ngày",
          need: PERMS.OPERATIONS_WAREHOUSE_MANAGE,
        },
        {
          key: "/operations/misa-reconciliation",
          label: "Đối soát hệ thống – MISA",
          needAny: [PERMS.OPERATIONS_VIEW, PERMS.SALES_RECONCILE, PERMS.SALES_INVOICE_VIEW],
        },
      ],
    },
    {
      key: "warehouse-reports",
      label: "BÁO CÁO",
      type: "group",
      need: PERMS.OPERATIONS_VIEW,
      children: [
        {
          key: "/operations/daily-stock-report",
          label: "Báo cáo tồn hằng ngày",
          icon: <FileExcelOutlined />,
        },
        {
          key: "/operations/stock-card",
          label: "Thẻ kho",
          icon: <BookOutlined />,
        },
        {
          key: "/operations/inventory-matrix",
          label: "Ma trận tồn kho",
          icon: <BarChartOutlined />,
        },
      ],
    },
    {
      key: "warehouse-catalog",
      label: "KHAI BÁO",
      type: "group",
      children: [
        { key: "/settings/products", label: "Hàng hóa", icon: <GoldOutlined /> },
        { key: "/settings/inventory", label: "Kho hàng", icon: <HddOutlined /> },
        {
          key: "/operations/storage-contracts",
          label: "Hợp đồng thuê kho",
          icon: <FileDoneOutlined />,
          need: PERMS.OPERATIONS_VIEW,
        },
      ],
    },
  ],
  legal: [
    { key: "/dashboard", label: "Tổng quan pháp chế", icon: <DashboardOutlined />, need: PERMS.CONTRACTS_VIEW },
    { key: "/contracts", label: "Hợp đồng", icon: <SolutionOutlined />, need: PERMS.CONTRACTS_VIEW },
    { key: "/contractTypes", label: "Loại hợp đồng", icon: <BookOutlined />, need: PERMS.CONTRACTS_VIEW },
    { key: "/contracts/expiry-report", label: "Cảnh báo hết hạn", icon: <BellOutlined />, need: PERMS.CONTRACTS_VIEW },
    { key: "/customers", label: "Khách hàng", icon: <SafetyCertificateOutlined />, needAny: [PERMS.CONTRACTS_VIEW, PERMS.CUSTOMERS_VIEW] },
    { key: "/settings/merchant-types", label: "Loại thương nhân", icon: <TeamOutlined />, needAny: [PERMS.CONTRACTS_VIEW, PERMS.CUSTOMERS_VIEW] },
  ],
  executive: [
    { key: "/my-tasks", label: "Việc của tôi", icon: <CheckSquareOutlined /> },
    { key: "/dashboard", label: "Tổng quan tổng hợp", icon: <DashboardOutlined />, need: PERMS.PURCHASES_PAYMENT_REQUESTS_APPROVE },
    { key: "/purchase-terms", label: "Mua kỳ hạn", icon: <BarChartOutlined />, need: PERMS.PURCHASES_VIEW },
    { key: "/banking/approvals", label: "Duyệt chi", icon: <CheckCircleOutlined />, needAny: [PERMS.PURCHASES_PAYMENT_REQUESTS_APPROVE, PERMS.OPERATIONS_PAYMENT_REQUESTS_APPROVE] },
    { key: "/banking", label: "Dòng tiền", icon: <DollarOutlined />, need: PERMS.BANKING_VIEW },
    { key: "/suppliers", label: "Công nợ", icon: <FileSearchOutlined />, need: PERMS.PURCHASES_VIEW },
    { key: "/operations/inventory-availability", label: "Tồn kho kinh doanh", icon: <DatabaseOutlined />, need: PERMS.OPERATIONS_VIEW },
  ],
  admin: [
    { key: "/dashboard", label: "Tổng quan quản trị", icon: <DashboardOutlined /> },
    { key: "/users", label: "Người dùng", icon: <UserOutlined />, need: PERMS.USERS_VIEW },
    { key: "/employees", label: "Nhân viên", icon: <UserOutlined /> },
    { key: "/department", label: "Phòng ban", icon: <ApartmentOutlined /> },
    { key: "/settings/roles", label: "Vai trò & quyền", icon: <SafetyCertificateOutlined />, need: PERMS.SYSTEM_RBAC_ADMIN },
    { key: "/settings/backups", label: "Sao lưu dữ liệu", icon: <DatabaseOutlined />, need: PERMS.SYSTEM_RBAC_ADMIN },
    { key: "/settings/audit-logs", label: "Nhật ký hệ thống", icon: <AuditOutlined />, need: PERMS.SYSTEM_AUDIT_VIEW },
    { key: "/settings/signing", label: "Ký số HSM", icon: <SafetyCertificateOutlined />, need: PERMS.SYSTEM_SIGNING_CONFIGURE },
    { key: "/settings/opening-balances", label: "Số dư đầu kỳ", icon: <DatabaseOutlined />, need: PERMS.SYSTEM_OPENING_BALANCES_VIEW },
    { key: "/settings/products", label: "Hàng hóa", icon: <GoldOutlined /> },
    {
      key: "/operations/price-discounts",
      needAny: [PERMS.OPERATIONS_VIEW, PERMS.SALES_VIEW, PERMS.SALES_DISCOUNT_MANAGE],
      label: "Giá bán",
      icon: <PercentageOutlined />,
    },
    { key: "/purchase/platts-prices", label: "Platts/MOPS", icon: <BarChartOutlined /> },
    { key: "/purchase/environment-taxes", label: "Phí BVMT", icon: <DatabaseOutlined /> },
    { key: "/cron", label: "Công việc định kỳ", icon: <OrderedListOutlined />, need: PERMS.SYSTEM_RBAC_ADMIN },
  ],
};

export const ICONS: Record<string, React.ReactNode> = {
  apartment: <ApartmentOutlined />,
  audit: <AuditOutlined />,
  bank: <BankOutlined />,
  chart: <BarChartOutlined />,
  contract: <SolutionOutlined />,
  dashboard: <DashboardOutlined />,
  database: <DatabaseOutlined />,
  dollar: <DollarOutlined />,
  file: <FileTextOutlined />,
  inventory: <HddOutlined />,
  order: <OrderedListOutlined />,
  payment: <BankOutlined />,
  percentage: <PercentageOutlined />,
  purchase: <ShoppingCartOutlined />,
  safety: <SafetyCertificateOutlined />,
  settings: <SettingOutlined />,
  team: <TeamOutlined />,
  truck: <TruckOutlined />,
  user: <UserOutlined />,
  warning: <WarningOutlined />,
};

type WorkspaceDefaultConfig = {
  title: string;
  description: string;
  metrics: WorkspaceDashboard["metrics"];
  quickActions: WorkspaceDashboard["quickActions"];
  processSteps: WorkspaceProcessStep[];
  reports: WorkspaceReport[];
  shortcuts: WorkspaceShortcut[];
};

const WORKSPACE_DASHBOARDS: Record<string, WorkspaceDefaultConfig> = {
  "purchase.dashboard": {
    title: "Mua hàng",
    description: "Theo dõi mua kỳ hạn, thanh toán NCC, nhận hàng và giá vốn.",
    metrics: [
      { label: "Mua kỳ hạn đang mở", value: "-", hint: "Theo trạng thái xử lý" },
      { label: "Thanh toán chờ duyệt", value: "-", hint: "Đề nghị chưa hoàn tất" },
      { label: "Giá chính thức chưa chốt", value: "-", hint: "Cần cập nhật bảng chính thức" },
      { label: "Công nợ NCC", value: "-", hint: "Chờ dữ liệu kế toán" },
    ],
    quickActions: [
      { label: "Tạo đơn mua kỳ hạn", href: "/purchase-terms/create" },
      { label: "Tạo đơn mua lô", href: "/commercial-purchases/lots/create" },
    ],
    processSteps: [
      { label: "Hợp đồng mua hàng", href: "/contracts", icon: <SolutionOutlined /> },
      { label: "Mua kỳ hạn / Bảng tạm", href: "/purchase-terms", icon: <FileDoneOutlined /> },
      { label: "Mua thương mại lô", href: "/commercial-purchases/lots", icon: <ShoppingCartOutlined /> },
      { label: "Đề nghị thanh toán", href: "/banking/payments?stage=PLAN", icon: <FileTextOutlined /> },
      { label: "Chi tiền / Ủy nhiệm chi", href: "/banking/payments", icon: <BankOutlined /> },
      { label: "Nhận hàng hóa, dịch vụ", href: "/purchase-terms", icon: <TruckOutlined /> },
      { label: "Nhận hóa đơn", href: "/purchase-invoices/create", icon: <FileSyncOutlined /> },
      { label: "Xử lý hóa đơn đầu vào", href: "/purchase-invoices/create", icon: <ReconciliationOutlined /> },
      { label: "Bảng chính thức", href: "/purchase-terms", icon: <CalculatorOutlined /> },
      { label: "Bảng sếp / Giá vốn", href: "/purchase-terms", icon: <BarChartOutlined /> },
    ],
    reports: [
      { label: "Sổ chi tiết mua hàng", href: "/commercial-purchases/lots" },
      { label: "Chi tiết công nợ phải trả NCC", href: "/purchase/payables" },
      { label: "Tổng hợp mua hàng theo mặt hàng", href: "/commercial-purchases/lots" },
      { label: "Tổng hợp công nợ phải trả NCC", href: "/purchase/payables" },
      { label: "Chênh lệch giá tạm và giá chính thức", href: "/purchase-terms" },
      { label: "Báo cáo giá vốn TERM", href: "/purchase-terms" },
    ],
    shortcuts: [
      { label: "Nhà cung cấp", href: "/suppliers", icon: <TeamOutlined /> },
      { label: "Hàng hóa, dịch vụ", href: "/settings/products", icon: <GoldOutlined /> },
      { label: "Kho / nơi nhận NCC", href: "/settings/inventory", icon: <HddOutlined /> },
      { label: "Điều khoản thanh toán", href: "/bank-purposes", icon: <FileTextOutlined /> },
      { label: "Platts / MOPS", href: "/purchase/platts-prices", icon: <BarChartOutlined /> },
      { label: "Tỷ giá VCB", href: "/purchase/vcb-rates", icon: <DollarOutlined /> },
      { label: "Phí BVMT", href: "/purchase/environment-taxes", icon: <DatabaseOutlined /> },
    ],
  },
  "banking.dashboard": {
    title: "Ngân hàng",
    description: "Chi tiền theo đợt, đối soát sao kê và theo dõi số dư.",
    metrics: [
      { label: "Chờ lập kế hoạch", value: "-", hint: "Đề nghị mua hàng gửi sang" },
      { label: "Chờ chi", value: "-", hint: "Đợt đã được duyệt" },
      { label: "Đã chi · chờ khớp", value: "-", hint: "Chưa khớp sao kê" },
      { label: "Số dư", value: "-", hint: "Theo sao kê đã import" },
    ],
    quickActions: [
      { label: "Chi tiền", href: "/banking/payments" },
      { label: "Đối soát sao kê", href: "/banking/reconcile" },
    ],
    processSteps: [
      { label: "Lập kế hoạch thanh toán", href: "/banking/payments?stage=PLAN", icon: <FileTextOutlined /> },
      { label: "Giám đốc duyệt chi", href: "/banking/approvals", icon: <CheckCircleOutlined /> },
      { label: "Chi tiền / lập bảng kê TERM", href: "/banking/payments?stage=PAY", icon: <BankOutlined /> },
      { label: "Import và khớp sao kê", href: "/banking/reconcile", icon: <ReconciliationOutlined /> },
      { label: "Số dư & dòng tiền", href: "/banking", icon: <DollarOutlined /> },
    ],
    reports: [
      { label: "Số dư ngân hàng", href: "/banking" },
      { label: "Dòng tiền theo kỳ", href: "/banking?tab=flow" },
      { label: "Đợt chi đã hoàn tất", href: "/banking/payments?stage=DONE" },
    ],
    shortcuts: [
      { label: "Tài khoản công ty", href: "/bank-accounts", icon: <BankOutlined /> },
      { label: "Mẫu import sao kê", href: "/bank-import-templates", icon: <SettingOutlined /> },
      { label: "Mục đích chi", href: "/bank-purposes", icon: <FileTextOutlined /> },
    ],
  },
  "sales.dashboard": {
    title: "Bán hàng",
    description: "Quản lý hợp đồng, đơn bán, xuất hàng, hóa đơn và thu tiền.",
    metrics: [
      { label: "Đơn bán đang xử lý", value: "-", hint: "Theo quy trình bán hàng" },
      { label: "Hóa đơn chờ phát hành", value: "-", hint: "Chờ dữ liệu kế toán" },
      { label: "Thu tiền trong kỳ", value: "-", hint: "Theo giao dịch ngân hàng" },
      { label: "Công nợ khách hàng", value: "-", hint: "Chờ dữ liệu đối chiếu" },
    ],
    quickActions: [
      { label: "Mở đơn bán", href: "/purchase-orders" },
      { label: "Khách hàng", href: "/customers" },
    ],
    processSteps: [
      { label: "Hợp đồng bán hàng", href: "/contracts", icon: <SolutionOutlined /> },
      { label: "Báo giá", href: "/operations/price-discounts?tab=price", icon: <BarChartOutlined /> },
      { label: "Đơn bán hàng", href: "/purchase-orders", icon: <OrderedListOutlined /> },
      { label: "Xuất hàng", href: "/settings/inventory", icon: <TruckOutlined /> },
      { label: "Hóa đơn bán hàng", href: "/purchase-invoices/create", icon: <FileTextOutlined /> },
      { label: "Thu tiền", href: "/banking/reconcile?direction=in", icon: <BankOutlined /> },
      { label: "Trả lại hàng bán", href: "/purchase-orders", icon: <SwapOutlined /> },
      { label: "Giảm giá hàng bán", href: "/operations/price-discounts?tab=discount", icon: <PercentageOutlined /> },
      { label: "Đối chiếu công nợ khách hàng", href: "/customers", icon: <ReconciliationOutlined /> },
    ],
    reports: [
      { label: "Tổng hợp bán hàng", href: "/purchase-orders" },
      { label: "Doanh số theo khách hàng", href: "/customers" },
      { label: "Công nợ phải thu khách hàng", href: "/customers" },
      { label: "Hóa đơn bán hàng", href: "/purchase-invoices/create" },
    ],
    shortcuts: [
      { label: "Khách hàng", href: "/customers", icon: <TeamOutlined /> },
      { label: "Giá bán", href: "/operations/price-discounts", icon: <BarChartOutlined /> },
      { label: "Hàng hóa", href: "/settings/products", icon: <GoldOutlined /> },
      { label: "Tài khoản ngân hàng", href: "/bank-accounts", icon: <BankOutlined /> },
    ],
  },
  "operations.dashboard": {
    title: "Vận hành",
    description: "Điều phối nhận xuất hàng, tồn kho, giao nhận và hao hụt.",
    metrics: [
      { label: "Kế hoạch trong ngày", value: "-", hint: "Nhận/xuất hàng" },
      { label: "Phiếu giao nhận mở", value: "-", hint: "Chờ xác nhận" },
      { label: "Tồn kho cần đối chiếu", value: "-", hint: "Theo kho/NCC" },
      { label: "Hao hụt cần xử lý", value: "-", hint: "Chờ dữ liệu vận hành" },
    ],
    quickActions: [
      { label: "Giao nhận", href: "/purchase-terms" },
      { label: "Tồn kho", href: "/settings/inventory" },
    ],
    processSteps: [
      { label: "Kế hoạch nhận/xuất hàng", href: "/purchase-terms", icon: <OrderedListOutlined /> },
      { label: "Phiếu giao nhận", href: "/purchase-terms", icon: <FileDoneOutlined /> },
      { label: "Xe / lái xe", href: "/employees", icon: <TruckOutlined /> },
      { label: "Tàu / chuyến biển", href: "/purchase-terms", icon: <ContainerOutlined /> },
      { label: "Giám định", href: "/purchase-terms", icon: <FileSearchOutlined /> },
      { label: "Cập nhật tồn kho", href: "/settings/inventory", icon: <DatabaseOutlined /> },
      { label: "Đối chiếu kho NCC", href: "/settings/inventory", icon: <SwapOutlined /> },
      { label: "Hao hụt tồn chứa", href: "/purchase-terms", icon: <WarningOutlined /> },
      { label: "Hao hụt xuất", href: "/purchase-terms", icon: <PercentageOutlined /> },
      { label: "Điều chỉnh tồn kho", href: "/settings/inventory", icon: <ToolOutlined /> },
    ],
    reports: [
      { label: "Tồn kho theo kho", href: "/settings/inventory" },
      { label: "Đối chiếu kho NCC", href: "/settings/inventory" },
      { label: "Hao hụt theo chuyến", href: "/purchase-terms" },
      { label: "Lịch nhận/xuất hàng", href: "/purchase-terms" },
    ],
    shortcuts: [
      { label: "Kho hàng", href: "/settings/inventory", icon: <HddOutlined /> },
      { label: "Sản phẩm", href: "/settings/products", icon: <GoldOutlined /> },
      { label: "Nhân viên", href: "/employees", icon: <UserOutlined /> },
      { label: "Nhà cung cấp", href: "/suppliers", icon: <TeamOutlined /> },
    ],
  },
  /**
   * Chỉ là màn chờ cho /dashboard: workspace Kho vào thẳng Dashboard kho, nơi có
   * số liệu thật. Không có mục này thì /dashboard rơi về dashboard Mua hàng.
   */
  "warehouse.dashboard": {
    title: "Kho",
    description: "Nhập xuất tồn, phiếu chờ kho xử lý và tồn theo từng kho.",
    metrics: [
      { label: "Tổng tồn thực tế", value: "-", hint: "Xem Tổng quan kho" },
      { label: "Sẵn sàng bán", value: "-", hint: "Đã trừ giữ / chờ / khóa" },
      { label: "Phiếu chờ kho", value: "-", hint: "Đề nghị nhập và rút lô" },
      { label: "Chuyển kho đang đi", value: "-", hint: "Chưa nhận tại kho đến" },
    ],
    quickActions: [
      { label: "Tổng quan kho", href: "/operations/warehouse-dashboard" },
      { label: "Tồn kho kinh doanh", href: "/operations/inventory-availability" },
    ],
    processSteps: [
      { label: "Nhập kho", href: "/operations/inventory-receipts", icon: <DownloadOutlined /> },
      { label: "Xuất kho", href: "/sales/deliveries", icon: <UploadOutlined /> },
      { label: "Chuyển kho", href: "/operations/warehouse-transfers", icon: <SwapOutlined /> },
      { label: "Hàng dự kiến", href: "/operations/expected-inventory", icon: <ClockCircleOutlined /> },
    ],
    reports: [
      { label: "Báo cáo tồn hằng ngày", href: "/operations/daily-stock-report" },
      { label: "Tồn kho kinh doanh", href: "/operations/inventory-availability" },
      { label: "Tồn kho kế toán", href: "/operations/inventory-accounting" },
      { label: "Ma trận tồn kho", href: "/operations/inventory-matrix" },
    ],
    shortcuts: [
      { label: "Hàng hóa", href: "/settings/products", icon: <GoldOutlined /> },
      { label: "Kho hàng", href: "/settings/inventory", icon: <HddOutlined /> },
      { label: "Hợp đồng thuê kho", href: "/operations/storage-contracts", icon: <FileDoneOutlined /> },
    ],
  },
  "legal.dashboard": {
    title: "Pháp chế",
    description: "Theo dõi vòng đời hợp đồng, phụ lục, bản ký và cảnh báo hiệu lực.",
    metrics: [
      { label: "Hợp đồng cần review", value: "-", hint: "Chờ pháp chế xử lý" },
      { label: "Hợp đồng chờ duyệt", value: "-", hint: "Theo workflow" },
      { label: "Sắp hết hạn", value: "-", hint: "Cảnh báo hiệu lực" },
      { label: "Thiếu bản scan ký", value: "-", hint: "Cần bổ sung hồ sơ" },
    ],
    quickActions: [
      { label: "Tạo hợp đồng", href: "/contracts" },
      { label: "Cảnh báo hết hạn", href: "/contracts/expiry-report" },
    ],
    processSteps: [
      { label: "Tạo hợp đồng", href: "/contracts", icon: <FormOutlined /> },
      { label: "Review hợp đồng", href: "/contracts", icon: <FileSearchOutlined /> },
      { label: "Phê duyệt hợp đồng", href: "/contracts", icon: <CheckCircleOutlined /> },
      { label: "Loại hợp đồng", href: "/contractTypes", icon: <BookOutlined /> },
      { label: "Upload bản scan ký", href: "/contracts", icon: <FileProtectOutlined /> },
      { label: "Theo dõi hiệu lực", href: "/contracts", icon: <SafetyCertificateOutlined /> },
      { label: "Cảnh báo hết hạn", href: "/contracts/expiry-report", icon: <BellOutlined /> },
      { label: "Gia hạn / chấm dứt hợp đồng", href: "/contracts", icon: <FileSyncOutlined /> },
    ],
    reports: [
      { label: "Hợp đồng sắp hết hạn", href: "/contracts/expiry-report" },
      { label: "Hợp đồng theo đối tác", href: "/contracts" },
      { label: "Loại hợp đồng", href: "/contractTypes" },
      { label: "Rủi ro đối tác", href: "/customers" },
    ],
    shortcuts: [
      { label: "Hợp đồng", href: "/contracts", icon: <SolutionOutlined /> },
      { label: "Loại hợp đồng", href: "/contractTypes", icon: <BookOutlined /> },
      { label: "Khách hàng", href: "/customers", icon: <TeamOutlined /> },
      { label: "Nhà cung cấp", href: "/suppliers", icon: <TeamOutlined /> },
    ],
  },
  "executive.dashboard": {
    title: "Ban giám đốc",
    description: "Theo dõi hiệu quả, dòng tiền, công nợ, tồn kho và phê duyệt trọng yếu.",
    metrics: [
      { label: "Hồ sơ chờ duyệt", value: "-", hint: "Thanh toán/hợp đồng" },
      { label: "Dòng tiền", value: "-", hint: "Theo ngân hàng" },
      { label: "Công nợ", value: "-", hint: "Phải thu/phải trả" },
      { label: "Tồn kho", value: "-", hint: "Giá trị và sản lượng" },
    ],
    quickActions: [
      { label: "Duyệt hồ sơ", href: "/purchase-terms" },
      { label: "Dòng tiền", href: "/banking" },
    ],
    processSteps: [
      { label: "Dashboard tổng hợp", href: "/dashboard", icon: <DashboardOutlined /> },
      { label: "Duyệt đề nghị thanh toán", href: "/banking/approvals", icon: <CheckCircleOutlined /> },
      { label: "Duyệt hợp đồng", href: "/contracts", icon: <SolutionOutlined /> },
      { label: "Xem giá vốn / bảng sếp", href: "/purchase-terms", icon: <BarChartOutlined /> },
      { label: "Xem dòng tiền", href: "/banking", icon: <DollarOutlined /> },
      { label: "Xem công nợ", href: "/suppliers", icon: <FileSearchOutlined /> },
      { label: "Xem tồn kho", href: "/settings/inventory", icon: <DatabaseOutlined /> },
      { label: "Xem cảnh báo rủi ro", href: "/contracts/expiry-report", icon: <WarningOutlined /> },
    ],
    reports: [
      { label: "Dashboard tổng hợp", href: "/dashboard" },
      { label: "Báo cáo giá vốn", href: "/purchase-terms" },
      { label: "Dòng tiền", href: "/banking" },
      { label: "Công nợ tổng hợp", href: "/suppliers" },
    ],
    shortcuts: [
      { label: "Mua kỳ hạn", href: "/purchase-terms", icon: <FileDoneOutlined /> },
      { label: "Ngân hàng", href: "/banking", icon: <BankOutlined /> },
      { label: "Hợp đồng", href: "/contracts", icon: <SolutionOutlined /> },
      { label: "Tồn kho", href: "/settings/inventory", icon: <DatabaseOutlined /> },
    ],
  },
  "admin.dashboard": {
    title: "Quản trị",
    description: "Quản lý người dùng, phòng ban, phân quyền và cấu hình hệ thống.",
    metrics: [
      { label: "Người dùng", value: "-", hint: "Tài khoản đang quản lý" },
      { label: "Phòng ban", value: "-", hint: "Cấu trúc tổ chức" },
      { label: "Vai trò", value: "-", hint: "Nhóm quyền" },
      { label: "Audit cần xem", value: "-", hint: "Nhật ký hệ thống" },
    ],
    quickActions: [
      { label: "Người dùng", href: "/users" },
      { label: "Vai trò & quyền", href: "/settings/roles" },
    ],
    processSteps: [
      { label: "Quản lý người dùng", href: "/users", icon: <UserOutlined />, need: PERMS.USERS_VIEW },
      { label: "Quản lý nhân viên", href: "/employees", icon: <TeamOutlined /> },
      { label: "Quản lý phòng ban", href: "/department", icon: <ApartmentOutlined /> },
      { label: "Quản lý vai trò", href: "/settings/roles", icon: <SafetyCertificateOutlined />, need: PERMS.SYSTEM_RBAC_ADMIN },
      { label: "Quản lý quyền", href: "/settings/roles", icon: <SettingOutlined />, need: PERMS.SYSTEM_RBAC_ADMIN },
      { label: "Công việc định kỳ", href: "/cron", icon: <ClockCircleOutlined />, need: PERMS.SYSTEM_RBAC_ADMIN },
    ],
    reports: [
      { label: "Người dùng theo vai trò", href: "/users", need: PERMS.USERS_VIEW },
      { label: "Phân quyền hệ thống", href: "/settings/roles", need: PERMS.SYSTEM_RBAC_ADMIN },
      { label: "Nhật ký hệ thống", href: "/settings/audit-logs", need: PERMS.SYSTEM_AUDIT_VIEW },
      { label: "Nhật ký định kỳ", href: "/cron", need: PERMS.SYSTEM_RBAC_ADMIN },
    ],
    shortcuts: [
      { label: "Người dùng", href: "/users", icon: <UserOutlined />, need: PERMS.USERS_VIEW },
      { label: "Nhân viên", href: "/employees", icon: <TeamOutlined /> },
      { label: "Phòng ban", href: "/department", icon: <ApartmentOutlined /> },
      { label: "Vai trò & quyền", href: "/settings/roles", icon: <SafetyCertificateOutlined />, need: PERMS.SYSTEM_RBAC_ADMIN },
      { label: "Công việc định kỳ", href: "/cron", icon: <OrderedListOutlined />, need: PERMS.SYSTEM_RBAC_ADMIN },
      { label: "Sao lưu dữ liệu", href: "/settings/backups", icon: <DatabaseOutlined />, need: PERMS.SYSTEM_RBAC_ADMIN },
    ],
  },
};

const DASHBOARD_BY_WORKSPACE: Record<string, string> = {
  purchase: "purchase.dashboard",
  banking: "banking.dashboard",
  sales: "sales.dashboard",
  operations: "operations.dashboard",
  warehouse: "warehouse.dashboard",
  legal: "legal.dashboard",
  executive: "executive.dashboard",
  admin: "admin.dashboard",
};

export function getDefaultWorkspace(key?: DepartmentWorkspaceKey | null) {
  return (
    DEFAULT_WORKSPACES.find((item) => item.key === key) ??
    DEFAULT_WORKSPACES[0]
  );
}

export function getDefaultMenu(key?: DepartmentWorkspaceKey | null) {
  return WORKSPACE_MENU[String(key || "purchase")] ?? WORKSPACE_MENU.purchase;
}

export function getDefaultDashboard(
  dashboardKey?: string | null,
  workspaceName?: string | null,
): WorkspaceDashboard {
  const key =
    dashboardKey ||
    DASHBOARD_BY_WORKSPACE[String(workspaceName || "purchase")] ||
    "purchase.dashboard";
  const config =
    WORKSPACE_DASHBOARDS[key] ?? WORKSPACE_DASHBOARDS["purchase.dashboard"];

  return {
    key,
    workspaceName,
    title: config.title,
    description: config.description,
    metrics: config.metrics,
    tasks: [],
    alerts: [],
    quickActions: config.quickActions,
    processSteps: config.processSteps,
    reports: config.reports,
    shortcuts: config.shortcuts,
  };
}
