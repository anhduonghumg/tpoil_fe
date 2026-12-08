// features/price-bulletins/types.ts
export type PriceBulletinStatus = "DRAFT" | "PUBLISHED" | "VOID";

export type ProductOption = {
  id: string;
  code?: string | null;
  name: string;
  label: string;
};
export type RegionOption = {
  id: string;
  code: string;
  name: string;
  label: string;
};

export type PriceBulletinListQuery = {
  keyword?: string;
  status?: PriceBulletinStatus;
  page?: number;
  pageSize?: number;
  /** Ngày áp dụng từ / đến, YYYY-MM-DD (ngày Việt Nam), tính cả hai đầu. */
  dateFrom?: string;
  dateTo?: string;
  /** Chỉ bảng giá có các mặt hàng này; mỗi bảng giá cũng chỉ hiện các mặt hàng đó. */
  productIds?: string[];
  /** Trạng thái gửi Bộ Công Thương, khớp nhãn cột "Gửi Bộ". */
  moitStatus?: MoitSendStatus;
};

export type MoitSendStatus = "SENT" | "FAILED" | "NOT_SENT";

export type PriceBulletinItemInput = {
  productId: string;
  regionId: string;
  price: number;
  note?: string;
};

export type PriceBulletinDetail = PriceBulletinListItem & {
  items: Array<{
    id: string;
    productId: string;
    regionId: string;
    price: string | number;
    note?: string | null;
    product?: { id: string; code?: string | null; name: string; uom?: string };
    region?: { id: string; code: string; name: string };
  }>;
};

export type CreatePriceBulletinPayload = {
  /** ISO đầy đủ, giữ cả giờ — quyết định in ra ghi "có hiệu lực từ 15 giờ 00". */
  effectiveFrom: string;
  effectiveTo?: string;
  /** Số quyết định của công ty, ví dụ "03.09.2026/TP". */
  decisionNo?: string;
  /** Công văn Bộ Công Thương làm căn cứ, ví dụ "7010/BCT-TTTN". */
  basisDocNo?: string;
  basisDocDate?: string;
  note?: string;
  fileUrl?: string;
  fileChecksum?: string;
  items: PriceBulletinItemInput[];
};

export type UpdatePriceBulletinPayload = Partial<CreatePriceBulletinPayload>;

export type PriceBulletinItemLite = {
  id: string;
  price: number;
  product: { id: string; code: string; name: string };
  region: { id: string; code: string; name: string };
};

export type PriceBulletinListItem = {
  id: string;
  status: PriceBulletinStatus;
  effectiveFrom: string;
  effectiveTo?: string | null;
  publishedAt?: string | null;
  decisionNo?: string | null;
  basisDocNo?: string | null;
  basisDocDate?: string | null;
  note?: string | null;
  items?: PriceBulletinItemLite[];
  /** Lần gửi Bộ Công Thương thành công gần nhất. */
  moitEmailSentAt?: string | null;
  moitEmailSentTo?: string | null;
  /** Lần bấm gửi Bộ gần nhất (0–1 dòng), kể cả lỗi. */
  emailLogs?: { status: "SENT" | "FAILED"; createdAt: string; error: string | null }[];
};

export type PriceImportLine = {
  lineNo: number;
  productNameRaw: string;
  productId?: string;
  regionId: string;
  price: number;
  effectiveFrom: string;
  conflict?: {
    type: "EXIST_SAME_DATE" | "OLDER_THAN_CURRENT";
    message: string;
  };
};

export type PriceImportPreviewResponse = {
  effectiveFrom: string;
  lines: PriceImportLine[];
};

/** Hộp thư gửi: mail hệ thống hoặc một tài khoản SMTP riêng. Mật khẩu không bao giờ trả về, chỉ báo đã có. */
export type MoitSender = {
  mode: "SYSTEM" | "CUSTOM";
  fromEmail?: string;
  fromName?: string;
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  hasPassword?: boolean;
};

/** Gửi lên khi lưu / kiểm tra: mật khẩu để trống = giữ mật khẩu đã lưu. */
export type MoitSenderInput = Omit<MoitSender, "hasPassword"> & { password?: string };

/** Email nhận quyết định điều chỉnh giá của Bộ Công Thương, và hộp thư gửi đi. */
export type MoitEmailSetting = {
  to: string[];
  cc: string[];
  sender: MoitSender;
  /** Địa chỉ của mail hệ thống, để biết chọn "mail hệ thống" thì thư đi từ đâu. */
  systemFrom: string | null;
  updatedAt?: string | null;
};

export type MoitEmailDraft = {
  /** Thư sẽ đi từ địa chỉ này. */
  from: string | null;
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  fileName: string;
  decisionNo: string | null;
  lastSent: { at: string; by: string | null; to: string | null } | null;
  /** Các lần bấm gửi gần nhất, cả lỗi — mới nhất trước. */
  history: MoitEmailLog[];
};

export type MoitEmailLog = {
  id: string;
  at: string;
  /** SENT = máy chủ mail đã nhận thư; FAILED = không gửi được. */
  status: "SENT" | "FAILED";
  by: string | null;
  from: string | null;
  to: string;
  cc: string | null;
  subject: string;
  error: string | null;
  /** Nguyên văn máy chủ mail trả, để tra / gửi kỹ thuật. */
  serverResponse: string | null;
};
