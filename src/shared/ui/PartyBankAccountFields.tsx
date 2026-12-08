import { useEffect, useMemo } from "react";
import { Button, Form, Input, Select } from "antd";
import { useQuery } from "@tanstack/react-query";
import { apiCall } from "../lib/api";
import type { ApiResponse } from "../lib/types";

type BankAccount = {
  id: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  isDefault?: boolean;
  isActive?: boolean;
};

type Props = {
  partyId: string;
  selectAccount?: boolean;
};

/** Chọn tài khoản đã lưu, đồng thời gửi cả ID và số tài khoản của cùng một bản ghi. */
export function PartyBankAccountFields({ partyId, selectAccount = true }: Props) {
  const form = Form.useFormInstance();
  const query = useQuery({
    queryKey: ["customers", partyId, "bank-accounts"],
    queryFn: async () => {
      const response = await apiCall<ApiResponse<BankAccount[]>>("partyBankAccounts.list", {
        params: { customerId: partyId },
      });
      return response.data.data ?? [];
    },
    enabled: selectAccount && Boolean(partyId),
    meta: { silentError: true },
  });
  const accounts = useMemo(
    () => (query.data ?? []).filter((account) => account.isActive !== false),
    [query.data],
  );

  useEffect(() => {
    if (!selectAccount || !query.isSuccess || query.isFetching) return;
    const currentId = form.getFieldValue("beneficiaryBankAccountId");
    if (accounts.some((account) => account.id === currentId)) return;
    // Không ghi đè lựa chọn mà người dùng đang sửa khi danh mục được tải lại.
    if (form.isFieldTouched("beneficiaryBankAccountId")) return;
    const currentNo = form.getFieldValue("beneficiaryAccountNo");
    const account = accounts.find((item) => item.accountNo === currentNo)
      ?? accounts.find((item) => item.isDefault)
      ?? (accounts.length === 1 ? accounts[0] : undefined);
    form.setFieldValue("beneficiaryBankAccountId", account?.id);
    if (account) form.setFieldValue("beneficiaryAccountNo", account.accountNo);
  }, [accounts, form, selectAccount, query.isSuccess, query.isFetching]);

  return (
    <>
      {selectAccount ? (
        <Form.Item
          name="beneficiaryBankAccountId"
          label="Chọn tài khoản nhà cung cấp"
          extra={query.isError ? (
            <span role="alert">
              Chưa tải được tài khoản NCC. <Button type="link" size="small" onClick={() => query.refetch()}>Thử lại</Button>
            </span>
          ) : query.isSuccess && accounts.length === 0 ? "NCC chưa có tài khoản đang sử dụng. Nhập số tài khoản bên dưới." : undefined}
          rules={[{
            validator: async (_, value) => {
              if (query.isFetching) throw new Error("Đang tải tài khoản nhà cung cấp");
              if (query.isError) throw new Error("Vui lòng tải lại tài khoản nhà cung cấp");
              if (accounts.length > 0 && !accounts.some((account) => account.id === value)) {
                throw new Error("Chọn tài khoản nhận thanh toán");
              }
            },
          }]}
        >
          <Select
            size="small"
            showSearch
            optionFilterProp="label"
            placeholder="Chọn ngân hàng và số tài khoản"
            loading={query.isFetching}
            disabled={query.isFetching || query.isError || accounts.length === 0}
            options={accounts.map((account) => ({
              value: account.id,
              label: [account.bankName, account.accountNo, account.accountName, account.isDefault ? "Mặc định" : null].filter(Boolean).join(" · "),
            }))}
            onChange={(accountId) => {
              const account = accounts.find((item) => item.id === accountId);
              form.setFieldValue("beneficiaryAccountNo", account?.accountNo ?? "");
            }}
            optionRender={(option) => <div style={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>{option.label}</div>}
          />
        </Form.Item>
      ) : null}
      <Form.Item
        name="beneficiaryAccountNo"
        label="Tài khoản nhận của nhà cung cấp"
        rules={[{ required: true, whitespace: true, message: "Nhập tài khoản nhận thanh toán" }]}
      >
        <Input
          size="small"
          readOnly={selectAccount && accounts.length > 0}
          placeholder="Tự lấy từ danh mục nhà cung cấp"
        />
      </Form.Item>
    </>
  );
}
