import React, { useMemo, useState } from "react";
import {
  Alert,
  Button,
  Divider,
  Dropdown,
  Empty,
  Input,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Space,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  DeleteOutlined,
  EditOutlined,
  FilePdfOutlined,
  FilterOutlined,
  MoreOutlined,
  PlusOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import type { ColumnsType } from "antd/es/table";
import { useContractList, useDeleteContract } from "../../contracts/hooks";
import { notify } from "../../../shared/lib/notification";
import type { ContractListItem, ContractStatus } from "../../contracts/types";
import { useContractTypeOptions } from "../../../shared/hook/seContractTypeOptions";
import { useSupplierLocationList } from "../hooks";
import { WarehouseRentalContractModal } from "../ui/WarehouseRentalContractModal";
import { FilterButton, FilterTags, RefreshButton } from "../../../shared/ui/TableFilter";
import { CommonTable, DateColumnFilter } from "../../../shared/ui/CommonTable";
import { MobileActiveFilters, MobileList, MobileListItem, MobileListToolbar, MobileListValues } from "../../../shared/ui/MobileList";
import { mobileListSummary, useIsMobile } from "../../../shared/ui/mobile";
import type { ActiveFilterTag } from "../../../shared/ui/TableFilter";
import { toAbsUrl } from "../../../shared/lib/url";
import type { WarehouseRentalContract } from "../types";
import "../../../shared/ui/data-grid.css";
import "../warehouse-catalog.css";

const STATUS_OPTIONS: { value: ContractStatus; label: string }[] = [
  { value: "Draft", label: "Nháp" },
  { value: "Pending", label: "Chờ duyệt" },
  { value: "Active", label: "Hiệu lực" },
  { value: "Terminated", label: "Kết thúc" },
  { value: "Cancelled", label: "Hủy" },
];

const EMPTY = <span className="data-grid-empty">—</span>;

/** Số kho hiện thẳng trong ô; phần dư gói vào "+N" có tooltip liệt kê đủ. */
const VISIBLE_WAREHOUSE_TAGS = 2;

function displayState(contract: ContractListItem) {
  const today = dayjs().startOf("day");
  const start = dayjs(contract.startDate).startOf("day");
  const end = dayjs(contract.endDate).startOf("day");
  if (contract.status === "Active" && !today.isBefore(start) && !today.isAfter(end)) {
    const remaining = end.diff(today, "day");
    return remaining <= 30
      ? { label: `Sắp hết hạn (${remaining} ngày)`, color: "gold" }
      : { label: "Đang hiệu lực", color: "green" };
  }
  if (today.isAfter(end)) return { label: "Đã hết hạn", color: "volcano" };
  if (today.isBefore(start)) return { label: "Chưa hiệu lực", color: "blue" };
  return { label: "Đã được gia hạn", color: "default" };
}

export const WarehouseRentalContractsPage: React.FC = () => {
  const mobile = useIsMobile();
  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [startFrom, setStartFrom] = useState<string>();
  const [startTo, setStartTo] = useState<string>();
  const { data: contractTypes } = useContractTypeOptions(true);
  const warehouseRentalType = (contractTypes as any)?.data?.find(
    (item: any) => item.code === "WAREHOUSE_RENTAL",
  );

  const [keywordDraft, setKeywordDraft] = useState("");
  const [keyword, setKeyword] = useState<string | undefined>();
  const [statusDraft, setStatusDraft] = useState<ContractStatus | undefined>();
  const [status, setStatus] = useState<ContractStatus | undefined>();
  const [filterOpen, setFilterOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingContract, setEditingContract] = useState<ContractListItem | null>(null);

  const deleteMutation = useDeleteContract();
  const contractsQuery = useContractList(
    { contractTypeId: warehouseRentalType?.id, keyword, status, startFrom, startTo, page, pageSize },
    !!warehouseRentalType?.id,
  );
  const warehousesQuery = useSupplierLocationList({ page: 1, pageSize: 100 });
  const warehouses = useMemo(
    () =>
      (warehousesQuery.data?.items ?? []).filter(
        (warehouse) => warehouse.warehouseType === "THIRD_PARTY",
      ),
    [warehousesQuery.data?.items],
  );
  const activeWarehouses = useMemo(
    () => warehouses.filter((warehouse) => warehouse.isActive),
    [warehouses],
  );
  const editingWarehouse = useMemo(
    () =>
      warehouses.find((warehouse) => warehouse.id === editingContract?.warehouses?.[0]?.id) ??
      null,
    [editingContract?.warehouses, warehouses],
  );

  const confirmDelete = (row: ContractListItem) => {
    Modal.confirm({
      title: "Xóa hợp đồng thuê kho?",
      content: `Hợp đồng ${row.code} và các file đã tải lên sẽ bị xóa.`,
      okText: "Xóa",
      cancelText: "Hủy",
      okButtonProps: { danger: true },
      onOk: async () => {
        await deleteMutation.mutateAsync(row.id);
        notify.success("Đã xóa hợp đồng thuê kho.");
        await contractsQuery.refetch();
      },
    });
  };

  const columns: ColumnsType<ContractListItem> = [
    {
      // Tên hợp đồng trước đây tìm được nhưng không hiện ra; đưa xuống dòng phụ của mã
      // để nhận ra hợp đồng mà không tốn thêm một cột.
      title: "Mã HĐ",
      dataIndex: "code",
      width: 172,
      fixed: "left",
      render: (_, row) => (
        <div className="data-grid-stack">
          <Tooltip title={row.code}>
            <span className="data-grid-clip data-grid-strong">{row.code}</span>
          </Tooltip>
          <Tooltip title={row.name}>
            <span className="data-grid-clip data-grid-sub">{row.name || "Chưa đặt tên"}</span>
          </Tooltip>
        </div>
      ),
    },
    {
      title: "Kho thuê",
      key: "warehouses",
      width: 196,
      render: (_, row) => {
        const list = row.warehouses ?? [];
        if (!list.length) return EMPTY;
        const shown = list.slice(0, VISIBLE_WAREHOUSE_TAGS);
        const hidden = list.slice(VISIBLE_WAREHOUSE_TAGS);
        return (
          <span className="data-grid-tags">
            {shown.map((warehouse) => (
              <Tooltip key={warehouse.id} title={warehouse.name}>
                <Tag>{warehouse.code || warehouse.name}</Tag>
              </Tooltip>
            ))}
            {hidden.length ? (
              <Tooltip title={hidden.map((warehouse) => warehouse.name).join(", ")}>
                <Tag className="data-grid-tag-more">+{hidden.length}</Tag>
              </Tooltip>
            ) : null}
          </span>
        );
      },
    },
    {
      title: "Bên cho thuê",
      dataIndex: "customerName",
      width: 186,
      render: (value: string | null, row) =>
        value ? (
          <Tooltip title={row.customerCode ? `${value} (${row.customerCode})` : value}>
            <span className="data-grid-clip">{value}</span>
          </Tooltip>
        ) : (
          EMPTY
        ),
    },
    {
      title: "Hiệu lực",
      key: "period",
      width: 172,
      align: "center",
      render: (_, row) => (
        <span className="data-grid-num">
          {dayjs(row.startDate).format("DD/MM/YYYY")} → {dayjs(row.endDate).format("DD/MM/YYYY")}
        </span>
      ),
    },
    {
      title: "Tình trạng",
      key: "state",
      width: 154,
      render: (_, row) => {
        const item = displayState(row);
        return <Tag color={item.color}>{item.label}</Tag>;
      },
    },
    {
      title: "PDF",
      key: "pdf",
      width: 58,
      align: "center",
      render: (_, row) => {
        const file = row.attachments?.find((item) => item.fileUrl || item.externalUrl);
        const url = toAbsUrl(file?.fileUrl || file?.externalUrl);
        return url ? (
          <Tooltip title="Xem PDF">
            <Button
              size="small"
              type="text"
              icon={<FilePdfOutlined />}
              aria-label={`Xem PDF hợp đồng ${row.code}`}
              onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
            />
          </Tooltip>
        ) : (
          EMPTY
        );
      },
    },
    {
      title: "",
      key: "actions",
      width: 46,
      align: "center",
      fixed: "right",
      render: (_, row) => (
        <Dropdown
          menu={{
            items: [
              {
                key: "edit",
                icon: <EditOutlined />,
                label: "Sửa / thay PDF",
                disabled: !row.warehouses?.[0],
                onClick: () => setEditingContract(row),
              },
              {
                key: "delete",
                icon: <DeleteOutlined />,
                label: "Xóa hợp đồng",
                danger: true,
                onClick: () => confirmDelete(row),
              },
            ],
          }}
          trigger={["click"]}
          placement="bottomRight"
        >
          <Button
            size="small"
            type="text"
            icon={<MoreOutlined />}
            aria-label={`Thao tác hợp đồng ${row.code}`}
          />
        </Dropdown>
      ),
    },
  ];

  const filterTags: ActiveFilterTag[] = [
    ...(startFrom || startTo ? [{ key: "start", label: `Ngày bắt đầu: ${startFrom ? dayjs(startFrom).format("DD/MM/YYYY") : "…"} – ${startTo ? dayjs(startTo).format("DD/MM/YYYY") : "…"}`, onClear: () => { setStartFrom(undefined); setStartTo(undefined); setPage(1); } }] : []),
    ...(status
      ? [
          {
            key: "status",
            label: `Trạng thái: ${STATUS_OPTIONS.find((item) => item.value === status)?.label ?? status}`,
            onClear: () => {
              setStatus(undefined);
              setStatusDraft(undefined);
              setPage(1);
            },
          },
        ]
      : []),
    ...(keyword
      ? [
          {
            key: "keyword",
            label: `Từ khóa: ${keyword}`,
            onClear: () => {
              setKeyword(undefined);
              setKeywordDraft("");
              setPage(1);
            },
          },
        ]
      : []),
  ];

  const filterPanel = (
    <div className="table-filter-panel" style={{ width: 260 }}>
      <div className="table-filter-label">Trạng thái hợp đồng</div>
      <Select
        allowClear
        size="small"
        style={{ width: "100%" }}
        value={statusDraft}
        options={STATUS_OPTIONS}
        placeholder="Tất cả trạng thái"
        onChange={setStatusDraft}
      />
      <Divider style={{ margin: "12px 0" }} />
      <Space style={{ width: "100%", justifyContent: "flex-end" }}>
        <Button
          size="small"
          type="text"
          onClick={() => {
            setStatusDraft(undefined);
            setStatus(undefined);
            setFilterOpen(false);
            setActiveTool(null);
            setPage(1);
          }}
        >
          Xóa lọc
        </Button>
        <Button
          size="small"
          type="primary"
          onClick={() => {
            setStatus(statusDraft);
            setFilterOpen(false);
            setActiveTool(null);
            setPage(1);
          }}
        >
          Áp dụng
        </Button>
      </Space>
    </div>
  );

  return (
    <div className="warehouse-page">
      {!mobile && <div className="warehouse-toolbar">
        <Typography.Title level={4} style={{ margin: 0 }}>
          Hợp đồng thuê kho
        </Typography.Title>

        <Space size={6}>
          <Input.Search
            size="small"
            allowClear
            value={keywordDraft}
            placeholder="Tìm mã hoặc tên hợp đồng"
            onChange={(event) => setKeywordDraft(event.target.value)}
            onSearch={(value) => { setKeyword(value.trim() || undefined); setPage(1); }}
            loading={contractsQuery.isFetching}
            style={{ width: 280 }}
          />
          <FilterButton
            count={Number(Boolean(status))}
            open={filterOpen}
            onOpenChange={setFilterOpen}
            content={filterPanel}
          />
          <RefreshButton
            loading={contractsQuery.isFetching}
            onClick={() => contractsQuery.refetch()}
          />
          <Button
            size="small"
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setCreateOpen(true)}
          >
            Thêm hợp đồng
          </Button>
        </Space>
      </div>}

      {mobile ? <MobileActiveFilters items={filterTags} /> : <FilterTags items={filterTags} />}
      {contractsQuery.isError && <Alert type="error" showIcon message="Không tải được hợp đồng thuê kho." />}

      {mobile ? !contractsQuery.data && (contractsQuery.isPending || !warehouseRentalType) ? <Skeleton active paragraph={{ rows: 4 }} /> : contractsQuery.data ? (contractsQuery.data.items as ContractListItem[]).length ? <MobileList>{(contractsQuery.data.items as ContractListItem[]).map((row) => {
        const state = displayState(row);
        const file = row.attachments?.find((item) => item.fileUrl || item.externalUrl);
        const url = toAbsUrl(file?.fileUrl || file?.externalUrl);
        return <MobileListItem key={row.id} title={row.code} status={<Tag color={state.color}>{state.label}</Tag>}
          description={<><span>{row.name || "Chưa đặt tên"} · {row.customerName || "Chưa có bên cho thuê"}</span><span>{(row.warehouses ?? []).map((warehouse) => warehouse.name).join(", ") || "Chưa gắn kho"}</span></>}
          moreLabel={`Thao tác hợp đồng ${row.code}`} detailsTitle={row.code} details={<Space direction="vertical"><Button size="small" disabled={!row.warehouses?.[0]} onClick={() => setEditingContract(row)}>Sửa / thay PDF</Button>{url && <Button size="small" onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>Xem PDF</Button>}<Button size="small" danger onClick={() => confirmDelete(row)}>Xóa hợp đồng</Button></Space>}>
          <MobileListValues items={[{ label: "Hiệu lực", value: `${dayjs(row.startDate).format("DD/MM/YYYY")} – ${dayjs(row.endDate).format("DD/MM/YYYY")}` }]} />
        </MobileListItem>;
      })}</MobileList> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có hợp đồng thuê kho" /> : null : <CommonTable<ContractListItem>
        tableKey="operations:warehouse-rental-contracts"
        columnTools={{ period: { label: "Ngày bắt đầu", active: Boolean(startFrom || startTo), render: (close) => <DateColumnFilter from={startFrom} to={startTo} close={close} onApply={(from, to) => { setStartFrom(from); setStartTo(to); setPage(1); }} /> } }}
        className="data-grid"
        size="small"
        bordered
        tableLayout="fixed"
        scroll={{ x: 984 }}
        rowKey="id"
        loading={
          contractsQuery.isFetching || deleteMutation.isPending || !warehouseRentalType
        }
        columns={columns}
        dataSource={(contractsQuery.data?.items ?? []) as ContractListItem[]}
        pagination={{ current: page, pageSize, total: contractsQuery.data?.total ?? 0, showSizeChanger: true, onChange: (next, size) => { setPage(next); setPageSize(size); } }}
      />}

      {mobile && <MobileListToolbar openTool={activeTool} onToolChange={(tool) => { setActiveTool(tool); if (tool === "filter") setStatusDraft(status); }} tools={[
        { key: "search", label: "Tìm hợp đồng", icon: <SearchOutlined />, active: Boolean(keyword), content: <Input.Search size="small" aria-label="Tìm hợp đồng" allowClear value={keywordDraft} placeholder="Mã hoặc tên hợp đồng" onChange={(event) => { setKeywordDraft(event.target.value); if (!event.target.value) { setKeyword(undefined); setPage(1); } }} onSearch={(value) => { setKeyword(value.trim() || undefined); setPage(1); setActiveTool(null); }} /> },
        { key: "filter", label: "Lọc hợp đồng", icon: <FilterOutlined />, active: Boolean(status || startFrom || startTo), content: <Space direction="vertical" style={{ width: "100%" }}>{filterPanel}<Typography.Text>Ngày bắt đầu</Typography.Text><DateColumnFilter from={startFrom} to={startTo} close={() => setActiveTool(null)} onApply={(from, to) => { setStartFrom(from); setStartTo(to); setPage(1); }} /></Space> },
      ]} actions={<><RefreshButton loading={contractsQuery.isFetching} onClick={() => contractsQuery.refetch()} /><Button size="small" type="text" aria-label="Thêm hợp đồng" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)} /></>}
        summary={mobileListSummary(contractsQuery, contractsQuery.data?.total ?? 0, Boolean(keyword || status || startFrom || startTo))}
        pagination={(contractsQuery.data?.total ?? 0) > pageSize ? <Pagination size="small" simple current={page} pageSize={pageSize} total={contractsQuery.data?.total ?? 0} disabled={contractsQuery.isFetching} onChange={setPage} /> : null} />}

      <WarehouseRentalContractModal
        open={createOpen}
        availableWarehouses={activeWarehouses}
        onClose={() => setCreateOpen(false)}
        onSaved={() => contractsQuery.refetch()}
      />
      <WarehouseRentalContractModal
        open={!!editingContract && !!editingWarehouse}
        warehouse={editingWarehouse}
        contract={editingContract as WarehouseRentalContract | null}
        mode="edit"
        onClose={() => setEditingContract(null)}
        onSaved={() => contractsQuery.refetch()}
      />
    </div>
  );
};
