import React from "react";
import { Alert, Button, Select, Space } from "antd";
import { EditOutlined } from "@ant-design/icons";
import { useCan } from "../../../shared/authz/useCan";
import { PERMS } from "../../../shared/authz/perms";
import { useSalesPrintTemplateOptions } from "../api";
import { SYSTEM_TEMPLATE_ID, type SalesPrintKind, type SalesPrintTemplate, type SalesPrintTemplateOption } from "../types";
import { SalesPrintTemplateEditor } from "./SalesPrintTemplateEditor";

/** Tên mẫu kèm phạm vi; không lặp lại khi tên mẫu đã nói rõ ("Mẫu chung"). */
function optionLabel(option: SalesPrintTemplateOption) {
  const scope = option.customerParty ? "riêng của khách" : option.id === SYSTEM_TEMPLATE_ID ? "" : "mẫu chung";
  const named = scope && option.name.toLowerCase().includes(scope);
  return `${option.name}${scope && !named ? ` · ${scope}` : ""}${option.isDefault ? " (mặc định)" : ""}`;
}

/**
 * Chọn mẫu in của một loại chứng từ cho khách, mẫu sẽ dùng được chọn sẵn; kèm lối tắt sửa mẫu riêng
 * hoặc tạo mẫu riêng chép từ mẫu đang chọn. Dùng được trong Form.Item (value / onChange).
 */
export function PrintTemplatePicker({
  kind,
  customer,
  value,
  onChange,
}: {
  kind: SalesPrintKind;
  customer: { id: string; code?: string | null; name: string };
  value?: string;
  onChange?: (templateId: string | undefined) => void;
}) {
  const { can } = useCan();
  const options = useSalesPrintTemplateOptions(kind, customer.id);
  const [editor, setEditor] = React.useState<{ template: SalesPrintTemplate | null } | null>(null);
  const selected = options.data?.find((option) => option.id === value);
  const change = React.useRef(onChange);
  change.current = onChange;

  // Mẫu sẽ dùng (đứng đầu danh sách) được chọn sẵn; đổi loại chứng từ thì mẫu cũ không còn trong danh sách.
  React.useEffect(() => {
    if (options.data?.length && !options.data.some((option) => option.id === value)) change.current?.(options.data[0].id);
  }, [options.data, value]);

  return (
    <>
      <Space.Compact style={{ width: "100%" }}>
        <Select
          size="small"
          aria-label="Mẫu in"
          style={{ width: "100%" }}
          loading={options.isLoading}
          value={selected ? value : undefined}
          onChange={(next) => onChange?.(next)}
          options={(options.data ?? []).map((option) => ({ value: option.id, label: optionLabel(option) }))}
        />
        {can(PERMS.SALES_UPDATE) && (
          <Button
            size="small"
            icon={<EditOutlined />}
            // Mẫu riêng của khách thì sửa thẳng; mẫu chung / hệ thống thì tạo mẫu riêng chép từ đó.
            onClick={() => setEditor({ template: selected?.customerParty ? (selected as unknown as SalesPrintTemplate) : null })}
          >
            {selected?.customerParty ? "Sửa mẫu" : "Tạo mẫu riêng"}
          </Button>
        )}
      </Space.Compact>
      {options.isError && <Alert type="warning" showIcon style={{ marginTop: 8 }} message="Chưa tải được danh sách mẫu in." />}
      {editor && (
        <SalesPrintTemplateEditor
          open
          kind={kind}
          template={editor.template}
          copyFrom={editor.template ? null : selected ?? null}
          customer={customer}
          onClose={() => {
            setEditor(null);
            // Vừa tạo mẫu riêng thì chuyển sang mẫu đó; chỉ đóng lại thì giữ mẫu đang chọn.
            const known = new Set((options.data ?? []).map((option) => option.id));
            void options.refetch().then(({ data }) => {
              const created = data?.find((option) => !known.has(option.id));
              if (created) onChange?.(created.id);
            });
          }}
        />
      )}
    </>
  );
}
