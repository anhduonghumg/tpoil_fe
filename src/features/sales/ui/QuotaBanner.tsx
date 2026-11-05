import { Alert, Space, Tag, Tooltip } from "antd";
import { Link } from "react-router-dom";
import { QUOTA_PERIOD_LABEL, useActiveSalesQuotas } from "../salesQuota";
import { formatQty } from "./labels";

/**
 * Dòng báo lúc khan hàng trên màn nhập đơn: mặt hàng nào đang bị giới hạn và còn được bán bao
 * nhiêu. Mặt hàng có trong đơn đang nhập được tô đậm để Sale thấy ngay trước khi gửi duyệt.
 */
export function QuotaBanner({ productIds }: { productIds: string[] }) {
  const query = useActiveSalesQuotas();
  const quotas = query.data?.items ?? [];
  if (!quotas.length) return null;
  const inDraft = new Set(productIds);
  return (
    <Alert
      type="warning"
      showIcon
      style={{ marginBottom: 8, paddingBlock: 4 }}
      message={
        <Space size={[6, 4]} wrap>
          <span>Đang giới hạn bán:</span>
          {quotas.map((quota) => {
            const remaining = Number(quota.remainingQty);
            return (
              <Tooltip
                key={quota.id}
                title={`${QUOTA_PERIOD_LABEL[quota.period]}: hạn mức ${formatQty(quota.quotaQty)}, đã bán ${formatQty(quota.usedQty)}. Đơn vượt phải xin quản lý Sale.`}
              >
                <Tag
                  color={remaining <= 0 ? "red" : inDraft.has(quota.productId) ? "orange" : "default"}
                  style={{ marginInlineEnd: 0, fontWeight: inDraft.has(quota.productId) ? 600 : undefined }}
                >
                  {quota.product.code ?? quota.product.name}: còn {formatQty(quota.remainingQty)}
                  {quota.period === "DAILY" ? " hôm nay" : ""}
                </Tag>
              </Tooltip>
            );
          })}
          <Link to="/sales/quotas">Xem hạn mức</Link>
        </Space>
      }
    />
  );
}
