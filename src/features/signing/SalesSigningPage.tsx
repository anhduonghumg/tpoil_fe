import { useEffect, useMemo, useState } from "react";
import { Alert, Button, DatePicker, Input, Modal, Select, Space, Tabs, Tag, Tooltip, Typography } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import type { ColumnsType } from "antd/es/table";
import { CloseOutlined, DownloadOutlined, EyeOutlined, FilePdfOutlined, InboxOutlined, SafetyCertificateOutlined, SearchOutlined, WarningOutlined } from "@ant-design/icons";
import { CommonTable } from "../../shared/ui/CommonTable";
import { PartySelect } from "../../shared/ui/PartySelect";
import { FilterButton, FilterTags, RefreshButton } from "../../shared/ui/TableFilter";
import type { ActiveFilterTag } from "../../shared/ui/TableFilter";
import "../sales/sales.css";
import { useCan } from "../../shared/authz/useCan";
import { PERMS } from "../../shared/authz/perms";
import { BuyerIntakeModal } from "./BuyerIntakeModal";
import {
  type BuyerFilter,
  downloadSignedPdf,
  openSignedPdf,
  openSigningPreview,
  type SigningRow,
  type SigningTab,
  useCancelItems,
  useDownloadZip,
  useSignItems,
  useSigningList,
  useSigningMeta,
} from "./salesSigningApi";

const BUYER_TAG: Record<NonNullable<SigningRow["buyerStatus"]>, { color: string; label: string }> = {
  VALID: { color: "green", label: "Khách đã ký" },
  ACCEPTED: { color: "green", label: "Khách đã ký (đã duyệt)" },
  NEEDS_REVIEW: { color: "gold", label: "Khách ký — cần xem lại" },
  REJECTED: { color: "red", label: "Bản khách ký bị từ chối" },
  INVALID: { color: "default", label: "Bản khách gửi không hợp lệ" },
};
/** Cột thao tác rộng hơn ở tab Đã ký (thêm nút tải về). */
const r0 = (tab: SigningTab) => (tab === "signed" ? 76 : 44);
const time = (value?: string | null) => (value ? new Date(value).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" }) : "");
const cn = (subject?: string) => subject?.split("\n").find((line) => line.startsWith("CN="))?.slice(3) ?? "";

/**
 * Ký số → Danh sách chờ ký. "In (KS)" ở các màn in đưa chứng từ vào đây (mỗi chứng từ một file); người có
 * quyền ký chọn nhiều rồi ký một lần (worker ký nền). Gửi khách: tải từng file hoặc ZIP theo bộ lọc (khách +
 * kỳ). Khách gửi lại (1 file, nhiều file, ZIP, RAR): "Nhận bản khách ký" — tự nhận chứng từ, kiểm tra từng file.
 */
export default function SalesSigningPage() {
  const { can } = useCan();
  const canSign = can(PERMS.SALES_SIGN);
  const canReceive = can(PERMS.SALES_SIGN) || can(PERMS.SALES_UPDATE);
  const [intakeOpen, setIntakeOpen] = useState(false);
  /** Kỳ chứng từ (theo ngày đơn / cuối kỳ bảng kê), chọn theo tháng. */
  const [period, setPeriod] = useState<[Dayjs, Dayjs] | null>(null);
  const [buyer, setBuyer] = useState<BuyerFilter>();
  const [tab, setTab] = useState<SigningTab>("pending");
  const [sourceType, setSourceType] = useState<string>();
  const [customerPartyId, setCustomerPartyId] = useState<string | null>(null);
  const [keyword, setKeyword] = useState("");
  const [searchText, setSearchText] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selected, setSelected] = useState<string[]>([]);
  const [certificateId, setCertificateId] = useState<string>();
  const meta = useSigningMeta();
  const filter = {
    sourceType,
    customerPartyId: customerPartyId ?? undefined,
    keyword: keyword || undefined,
    dateFrom: period?.[0].startOf("month").format("YYYY-MM-DD"),
    dateTo: period?.[1].endOf("month").format("YYYY-MM-DD"),
    buyer: tab === "signed" ? buyer : undefined,
  };
  const list = useSigningList({ tab, ...filter, page, pageSize });
  const sign = useSignItems();
  const cancel = useCancelItems();
  const zip = useDownloadZip();

  useEffect(() => setSelected([]), [tab, sourceType, customerPartyId, keyword, period, buyer]);
  useEffect(() => {
    if (!certificateId && meta.data?.certificates.length) setCertificateId(meta.data.certificates[0].id);
  }, [meta.data, certificateId]);

  const rows = list.data?.items ?? [];
  const selectable = useMemo(() => new Set(rows.filter((r) => (tab === "pending" ? r.status === "PENDING" : tab === "signed")).map((r) => r.id)), [rows, tab]);
  const picked = selected.filter((id) => selectable.has(id));

  const confirmSign = () => {
    const cert = meta.data?.certificates.find((c) => c.id === certificateId);
    Modal.confirm({
      title: `Ký ${picked.length} chứng từ?`,
      content: `Bằng chứng thư "${cert?.label}" — ${cert?.signerName}.${meta.data?.environment === "TEST" ? " Môi trường THỬ: bản ký không có giá trị pháp lý." : ""}`,
      okText: "Ký",
      cancelText: "Hủy",
      onOk: () => sign.mutateAsync({ ids: picked, certificateId: certificateId! }).then(() => setSelected([])),
    });
  };

  const columns: ColumnsType<SigningRow> = [
    { title: "Loại chứng từ", dataIndex: "typeLabel", width: 190, ellipsis: true },
    {
      title: "Ngày CT",
      dataIndex: "documentDate",
      width: 95,
      render: (v: string | null) => (v ? dayjs(v).format("DD/MM/YYYY") : ""),
    },
    {
      title: "Số chứng từ",
      dataIndex: "documentNo",
      width: 200,
      render: (v: string | null, r) => (
        <Tooltip title={r.title}>
          <a onClick={() => (r.status === "SIGNED" ? openSignedPdf(r.id) : openSigningPreview(r.id))}>{v ?? r.title}</a>
        </Tooltip>
      ),
    },
    {
      title: "Khách hàng",
      width: 120,
      ellipsis: true,
      render: (_, r) => (r.customer ? <Tooltip title={r.customer.name}>{r.customer.code}</Tooltip> : "—"),
    },
    ...(tab === "signed"
      ? ([
          { title: "Ký lúc", width: 130, render: (_, r) => time(r.completedAt) },
          { title: "Chứng thư", width: 180, ellipsis: true, render: (_, r) => `${r.signingCertificate?.label ?? ""} — ${cn(r.certificate?.subject)}` },
          {
            title: "Khách ký",
            width: 190,
            render: (_, r) =>
              r.sourceType === "UPLOAD" ? (
                "—"
              ) : r.buyerStatus ? (
                <Tag color={BUYER_TAG[r.buyerStatus].color}>{BUYER_TAG[r.buyerStatus].label}</Tag>
              ) : (
                <Typography.Text type="secondary">Chưa nhận</Typography.Text>
              ),
          },
          {
            title: "",
            width: 90,
            render: (_, r) => (
              <Space size={4}>
                {r.environment === "TEST" && <Tag color="orange">Thử</Tag>}
                {!!r.verification?.warnings?.length && (
                  <Tooltip title={r.verification.warnings.join(" · ")}>
                    <WarningOutlined style={{ color: "#d48806" }} />
                  </Tooltip>
                )}
              </Space>
            ),
          },
        ] as ColumnsType<SigningRow>)
      : ([
          { title: "Tạo lúc", width: 130, render: (_, r) => time(r.createdAt) },
          {
            title: "Trạng thái",
            width: 260,
            render: (_, r) =>
              r.status === "SIGNING" ? (
                <Tag color="processing">Đang ký…</Tag>
              ) : r.status === "CANCELLED" ? (
                <Typography.Text type="secondary">{r.error ?? "Đã bỏ"}</Typography.Text>
              ) : r.error ? (
                <Tooltip title={r.error}>
                  <Tag color="red" style={{ maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis" }}>
                    Lỗi: {r.error}
                  </Tag>
                </Tooltip>
              ) : (
                <Tag>Chờ ký</Tag>
              ),
          },
        ] as ColumnsType<SigningRow>)),
    {
      title: "",
      width: r0(tab),
      fixed: "right",
      render: (_, r) => (
        <Space size={0}>
        {r.status === "SIGNED" && (
          <Tooltip title="Tải file về máy để gửi khách">
            <Button size="small" type="text" icon={<DownloadOutlined />} onClick={() => void downloadSignedPdf(r.id)} />
          </Tooltip>
        )}
        <Tooltip title={r.status === "SIGNED" ? "Mở file đã ký" : "Xem trước bản sẽ ký"}>
          <Button
            size="small"
            type="text"
            icon={r.status === "SIGNED" ? <FilePdfOutlined /> : <EyeOutlined />}
            onClick={() => (r.status === "SIGNED" ? openSignedPdf(r.id) : openSigningPreview(r.id))}
          />
        </Tooltip>
        </Space>
      ),
    },
  ];

  const pendingCount = list.data?.pendingCount ?? 0;
  const typeLabel = (type?: string) => meta.data?.types.find((t) => t.type === type)?.label ?? type
  const BUYER_FILTER_LABEL: Record<BuyerFilter, string> = { none: "Khách chưa ký", signed: "Khách đã ký", review: "Cần xem lại" };
  const activeFilterCount = [sourceType, customerPartyId, period, tab === "signed" ? buyer : undefined].filter(Boolean).length;
  const filterTags = [
    sourceType && { key: "type", label: `Loại: ${typeLabel(sourceType)}`, onClear: () => { setSourceType(undefined); setPage(1); } },
    customerPartyId && { key: "customer", label: "Đang lọc theo khách hàng", onClear: () => { setCustomerPartyId(null); setPage(1); } },
    period && {
      key: "period",
      label: `Kỳ chứng từ: ${period[0].format("MM/YYYY")}${period[1].isSame(period[0], "month") ? "" : ` – ${period[1].format("MM/YYYY")}`}`,
      onClear: () => { setPeriod(null); setPage(1); },
    },
    tab === "signed" && buyer && { key: "buyer", label: BUYER_FILTER_LABEL[buyer], onClear: () => { setBuyer(undefined); setPage(1); } },
  ].filter(Boolean) as ActiveFilterTag[];

  const filterPanel = (
    <div className="table-filter-panel">
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Loại chứng từ</Typography.Text>
        <Select
          size="small"
          allowClear
          style={{ width: "100%" }}
          placeholder="Mọi loại"
          value={sourceType}
          onChange={(v) => { setSourceType(v); setPage(1); }}
          options={meta.data?.types.map((t) => ({ value: t.type, label: t.label }))}
        />
      </div>
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Khách hàng</Typography.Text>
        <PartySelect
          partyRole="CUSTOMER"
          size="small"
          displayMode="code"
          optionDisplayMode="code"
          allowClear
          style={{ width: "100%" }}
          placeholder="Mọi khách hàng"
          value={customerPartyId}
          onChange={(v) => { setCustomerPartyId(v ?? null); setPage(1); }}
        />
      </div>
      <div style={{ marginBottom: 10 }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>Kỳ chứng từ (theo ngày đơn / cuối kỳ)</Typography.Text>
        <DatePicker.RangePicker
          size="small"
          picker="month"
          format="MM/YYYY"
          style={{ width: "100%" }}
          value={period}
          onChange={(v) => { setPeriod(v?.[0] && v[1] ? [v[0], v[1]] : null); setPage(1); }}
          presets={[
            { label: "Tháng này", value: [dayjs(), dayjs()] },
            { label: "Tháng trước", value: [dayjs().subtract(1, "month"), dayjs().subtract(1, "month")] },
          ]}
        />
      </div>
      {tab === "signed" && (
        <div style={{ marginBottom: 10 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>Tình trạng khách ký</Typography.Text>
          <Select
            size="small"
            allowClear
            style={{ width: "100%" }}
            placeholder="Tất cả"
            value={buyer}
            onChange={(v) => { setBuyer(v); setPage(1); }}
            options={(Object.keys(BUYER_FILTER_LABEL) as BuyerFilter[]).map((value) => ({ value, label: BUYER_FILTER_LABEL[value] }))}
          />
        </div>
      )}
      <div style={{ textAlign: "right" }}>
        <Button
          size="small"
          onClick={() => { setSourceType(undefined); setCustomerPartyId(null); setPeriod(null); setBuyer(undefined); setPage(1); }}
        >
          Xóa lọc
        </Button>
      </div>
    </div>
  );

  const tabExtra = (
    <div className="sales-orders-tabs-extra">
      <Input
        allowClear
        size="small"
        style={{ width: 220 }}
        prefix={<SearchOutlined />}
        placeholder="Tìm số chứng từ"
        value={searchText}
        onChange={(event) => {
          setSearchText(event.target.value);
          if (!event.target.value) { setKeyword(""); setPage(1); }
        }}
        onPressEnter={() => { setKeyword(searchText.trim()); setPage(1); }}
      />
      <FilterButton count={activeFilterCount} open={filterOpen} onOpenChange={setFilterOpen} content={filterPanel} />
      <RefreshButton loading={list.isFetching} onClick={() => list.refetch()} />
    </div>
  );

  /** Thao tác trên các dòng đã chọn — nằm trên thanh công cụ của bảng. */
  const toolbar = (
    <Space wrap size={6}>
      {tab === "pending" && canSign && (
        <>
          <Select
            size="small"
            style={{ width: 240 }}
            placeholder="Chứng thư ký"
            value={certificateId}
            onChange={setCertificateId}
            options={meta.data?.certificates.map((c) => ({ value: c.id, label: `${c.label} — ${c.signerName}${c.expired ? " (hết hạn)" : ""}` }))}
            notFoundContent="Bạn chưa được gán chứng thư"
          />
          <Button size="small" type="primary" icon={<SafetyCertificateOutlined />} disabled={!picked.length || !certificateId} loading={sign.isPending} onClick={confirmSign}>
            Ký {picked.length || ""} đã chọn
          </Button>
        </>
      )}
      {tab === "pending" && (
        <Button size="small" icon={<CloseOutlined />} disabled={!picked.length} loading={cancel.isPending} onClick={() => cancel.mutate(picked, { onSuccess: () => setSelected([]) })}>
          Bỏ khỏi hàng chờ
        </Button>
      )}
      {tab === "signed" && (
        <>
          <Button size="small" icon={<DownloadOutlined />} disabled={!picked.length} loading={zip.isPending} onClick={() => zip.mutate({ ids: picked })}>
            Tải ZIP {picked.length || ""} đã chọn
          </Button>
          <Tooltip title="Tất cả bản đã ký khớp bộ lọc (khách, kỳ, loại…), mỗi khách một thư mục — tối đa 500 file">
            <Button size="small" icon={<DownloadOutlined />} disabled={!list.data?.total} loading={zip.isPending} onClick={() => zip.mutate({ filter })}>
              Tải ZIP theo bộ lọc ({list.data?.total ?? 0})
            </Button>
          </Tooltip>
          {list.data?.buyerSummary && list.data.buyerSummary.total > 0 && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Khách đã ký <b>{list.data.buyerSummary.signed}</b>/{list.data.buyerSummary.total}
              {list.data.buyerSummary.review ? ` · cần xem lại ${list.data.buyerSummary.review}` : ""}
            </Typography.Text>
          )}
        </>
      )}
    </Space>
  );

  const total = list.data?.total ?? 0;
  const tabItems = [
    {
      key: "pending",
      label: pendingCount ? <span className="sales-tab-attention">Chờ ký ({pendingCount})</span> : "Chờ ký (0)",
    },
    { key: "signed", label: tab === "signed" ? `Đã ký (${total})` : "Đã ký" },
    { key: "cancelled", label: tab === "cancelled" ? `Đã bỏ (${total})` : "Đã bỏ" },
  ];
  const notice = !meta.data
    ? null
    : !meta.data.environment
      ? "Chưa cấu hình ký số (Quản trị → Ký số HSM)."
      : meta.data.environment === "TEST"
        ? "Đang ký bằng EasySign thử nghiệm — bản ký không có giá trị pháp lý."
        : null;

  return (
    <div className="sales-orders-page" style={{ padding: 10 }}>
      <div
        className="sales-orders-page-header"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 12, flexWrap: "wrap" }}
      >
        <Typography.Title level={4} style={{ margin: 0 }}>
          Ký số <span className="sales-orders-page-separator">/</span> Danh sách chờ ký
        </Typography.Title>
        {canReceive && (
          <Button size="small" type="primary" icon={<InboxOutlined />} onClick={() => setIntakeOpen(true)}>
            Nhận bản khách ký
          </Button>
        )}
      </div>

      <div className="sales-orders-tabs">
        <Tabs
          activeKey={tab}
          items={tabItems}
          onChange={(next) => { setTab(next as SigningTab); setPage(1); }}
          tabBarExtraContent={{ right: tabExtra }}
        />
      </div>

      <FilterTags items={filterTags} />
      {notice && <Alert type="warning" showIcon message={notice} style={{ marginBottom: 6, padding: "2px 8px", fontSize: 12 }} />}

      <CommonTable<SigningRow>
        tableKey={`sales-signing-${tab}`}
        className="sales-grid"
        size="small"
        rowKey="id"
        loading={list.isLoading}
        columns={columns}
        dataSource={rows}
        toolbar={toolbar}
        rowSelection={
          tab === "cancelled"
            ? undefined
            : {
                selectedRowKeys: selected,
                onChange: (keys) => setSelected(keys as string[]),
                getCheckboxProps: (r) => ({ disabled: !selectable.has(r.id) }),
              }
        }
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          pageSizeOptions: [20, 50, 100, 200],
          showTotal: (count) => `${count} chứng từ`,
          onChange: (p, size) => { setPage(p); setPageSize(size); },
        }}
        locale={{
          emptyText:
            keyword || activeFilterCount
              ? "Không có chứng từ nào khớp bộ lọc"
              : tab === "pending"
                ? "Không có chứng từ chờ ký — bấm In (KS) ở các màn in để tạo."
                : tab === "signed"
                  ? "Chưa có bản đã ký"
                  : "Không có",
        }}
      />
      <BuyerIntakeModal open={intakeOpen} onClose={() => setIntakeOpen(false)} />
    </div>
  );
}
