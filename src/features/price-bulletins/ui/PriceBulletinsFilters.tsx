// features/price-bulletins/ui/PriceBulletinsFilters.tsx
import React, { useEffect, useState } from "react";
import { Button, Dropdown, Input, Select } from "antd";
import type { PriceBulletinStatus } from "../types";
import { DownloadOutlined, MailOutlined, PlusOutlined, SearchOutlined } from "@ant-design/icons";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";

export const PriceBulletinsFilters: React.FC<{
  defaultKeyword?: string;
  defaultStatus?: PriceBulletinStatus;
  loading?: boolean;
  onSearch: (q: { keyword?: string; status?: PriceBulletinStatus }) => void;
  onCreate: () => void;
  onCreatePdf: () => void;
  onMoitSetting: () => void;
  onExport: () => void;
  exporting?: boolean;
}> = ({
  defaultKeyword,
  defaultStatus,
  loading,
  onSearch,
  onCreate,
  onCreatePdf,
  onMoitSetting,
  onExport,
  exporting,
}) => {
  const { can } = useCan();
  const [draftKeyword, setDraftKeyword] = useState(defaultKeyword ?? "");
  const [status, setStatus] = useState<PriceBulletinStatus | undefined>(
    defaultStatus,
  );

  useEffect(() => setDraftKeyword(defaultKeyword ?? ""), [defaultKeyword]);
  useEffect(() => setStatus(defaultStatus), [defaultStatus]);

  const doSearch = () =>
    onSearch({ keyword: draftKeyword?.trim() || undefined, status });

  const actionMenuItems = [
    { key: "create", label: "Thêm mới" },
    { key: "import", label: "Thêm từ pdf" },
  ];

  const handleActionClick = ({ key }: { key: string }) => {
    if (key === "create") {
      onCreate();
    } else if (key === "import") {
      onCreatePdf();
      // setImportOpen(true);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        gap: 12,
        alignItems: "center",
        marginBottom: 12,
      }}
    >
      <Input
        size="small"
        style={{ width: 280 }}
        placeholder="Tìm theo từ khóa....."
        value={draftKeyword}
        onChange={(e) => setDraftKeyword(e.target.value)}
        onPressEnter={doSearch}
        allowClear
      />
      <Select
        size="small"
        style={{ width: 180 }}
        allowClear
        placeholder="Trạng thái"
        value={status}
        onChange={(v) => setStatus(v)}
        options={[
          { value: "DRAFT", label: "Nháp" },
          { value: "PUBLISHED", label: "Phát hành" },
          { value: "VOID", label: "Hết hiệu lực" },
        ]}
      />

      <Button
        size="small"
        loading={loading}
        onClick={doSearch}
        icon={<SearchOutlined />}
      >
        Tìm kiếm
      </Button>

      <span style={{ flex: 1 }} />

      <Button size="small" icon={<DownloadOutlined />} loading={exporting} onClick={onExport}>
        Xuất Excel
      </Button>

      {can(PERMS.PRICE_BULLETINS_UPDATE) && (
        <Button size="small" icon={<MailOutlined />} onClick={onMoitSetting}>
          Email Bộ Công Thương
        </Button>
      )}

      <Dropdown
        menu={{ items: actionMenuItems, onClick: handleActionClick }}
        trigger={["click"]}
      >
        <Button
          size="small"
          type="primary"
          icon={<PlusOutlined />}
        >
          Thêm mới
        </Button>
      </Dropdown>
    </div>
  );
};
