import type { SalesOrderKind, SalesOrderStatus } from "../types";

export type C360PayStats = { count: number; days: number | null; lateDays: number | null };

export type C360Week = {
  end: string;
  /** null = khách chưa bắt đầu mua. */
  qty: number | null;
  debt: number | null;
  overdue: number | null;
  limit: number | null;
  payDays: number | null;
};

export type C360Event = {
  day: string;
  type: "CONTRACT" | "LIMIT" | "LOT" | "RETURN" | "ADJUSTMENT" | "DUE";
  title: string;
  path: string | null;
  warning: boolean;
};

export type C360Order = {
  id: string;
  orderNo: string;
  orderDate: string;
  kind: SalesOrderKind;
  status: SalesOrderStatus;
  qty: number;
  products: string[];
};

export type C360Lot = {
  id: string;
  salesOrderId: string;
  orderNo: string;
  orderDate: string;
  ageDays: number;
  productCode: string;
  uom: string;
  place: string | null;
  total: number;
  remaining: number;
};

export type C360OpenItem = {
  id: string;
  documentNo: string;
  salesOrderId: string | null;
  dueDay: string | null;
  overdueDays: number;
  outstanding: number;
};

export type C360Upcoming = { day: string; amount: number; label: string; invoiced: boolean; salesOrderId: string | null };

type Share = { id: string; code: string; name: string; qty: number; share: number };
export type C360Product = Share & { last: { day: string; unitPrice: number; discount: number } | null };

type Owner = { id: string; fullName: string; phone: string | null } | null;

export type Customer360 = {
  today: string;
  access: { debt: boolean };
  customer: {
    id: string;
    code: string;
    name: string;
    status: string;
    taxCode: string | null;
    merchantRole: string | null;
    merchantLabel: string | null;
    groupName: string | null;
    billingAddress: string | null;
    shippingAddress: string | null;
    contactPhone: string | null;
    contactEmail: string | null;
    note: string | null;
    paymentTermDays: number | null;
    firstDay: string | null;
    owners: { sales: Owner; accounting: Owner; legal: Owner };
    contacts: Array<{ id: string; fullName: string; position: string | null; phone: string | null; email: string | null; isPrimary: boolean }>;
    bankAccounts: Array<{ id: string; bankName: string; accountNo: string; accountName: string; isDefault: boolean }>;
  };
  contracts: {
    items: Array<{ id: string; code: string; name: string; typeName: string; allowsTrading: boolean; startDate: string; endDate: string; state: string }>;
    tradingUntil: string | null;
    tradingDaysLeft: number | null;
  };
  headline: { text: string; tone: "BAD" | "WARN" | "GOOD" };
  weeks: C360Week[];
  forecast: {
    volume: { ok: boolean; reason: string | null; weeks: Array<{ end: string; qty: number; low: number; high: number }> };
    debt: {
      ok: boolean;
      reason: string | null;
      crossWeek: number | null;
      crossDay: string | null;
      weeks: Array<{ end: string; debt: number; low: number; high: number }>;
    } | null;
  };
  events: C360Event[];
  activities: Array<{ at: string; type: string; title: string; path: string | null }>;
  attention: Array<{ code: string; level: "HIGH" | "MEDIUM" | "LOW"; title: string; detail: string; path: string | null }>;
  insights: Array<{ code: string; tone: "BAD" | "GOOD" | "NEUTRAL"; title: string; detail: string }>;
  buying: {
    uom: string;
    hasOtherUom: boolean;
    qty30: number;
    qty90: number;
    qtyPrevious90: number;
    change90: number | null;
    changeYear: number | null;
    qty365: number;
    returned365: number;
    rhythm: { typicalGap: number | null; lastDay: string | null; silentDays: number | null; isSilent: boolean };
    products: C360Product[];
    warehouses: Share[];
    vehicles: Array<{ plate: string; trips: number }>;
    recentOrders: C360Order[];
  };
  debt: {
    outstanding: number;
    overdue: number;
    exposure: number;
    limit: number | null;
    usePercent: number | null;
    aging: { notDue: number; d1to30: number; d31to60: number; over60: number };
    openItems: C360OpenItem[];
    openItemCount: number;
    pay: { current: C360PayStats; previous: C360PayStats };
    receipts: Array<{ id: string; day: string; amount: number; reference: string | null }>;
    upcoming: C360Upcoming[];
    payable: { outstanding: number; overdue: number; net: number } | null;
  } | null;
  inProgress: { orders: C360Order[]; orderCount: number; lots: C360Lot[]; lotTotal: number };
};

export type C360ProfitPeriod = {
  dateFrom: string;
  dateTo: string;
  revenue: number;
  cost: number;
  profit: number;
  deliveredQty: number;
  marginPercent: number | null;
  lossOrders: number;
  provisionalOrders: number;
  noCostOrders: number;
  orderCount: number;
  hasCost: boolean;
  lostInterest: number | null;
  missingRateDays: number;
  netProfit: number | null;
  profitPerUnit: number | null;
  netPerUnit: number | null;
};

export type Customer360Profit = { year: C360ProfitPeriod; recent: C360ProfitPeriod; company: C360ProfitPeriod };
