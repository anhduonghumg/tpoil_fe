import type { ReactNode } from "react";
import { Tabs, Typography } from "antd";
import { useSearchParams } from "react-router-dom";
import { BankCashPositionPanel } from "../ui/BankCashPositionPanel";
import { BankingReportPanel } from "../ui/BankingReportPanel";
import "../banking.css";

/**
 * Trang đầu của ngân hàng: "tiền đang ở đâu, có đủ chi các đợt sắp tới không". Bố cục gọn như các màn
 * bán hàng: tiêu đề, dải tab có bộ lọc bên phải, một dòng chú thích, rồi bảng. Việc đang chờ xem ở
 * Việc của tôi / tab Chi tiền nên không nhắc lại ở đây.
 */
export default function BankingReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "flow" ? "flow" : "cash";

  const renderTabs = (extra?: ReactNode) => (
    <div className="bank-tabs">
      <Tabs
        activeKey={tab}
        onChange={(key) => setSearchParams(key === "flow" ? { tab: "flow" } : {}, { replace: true })}
        items={[
          { key: "cash", label: "Số dư" },
          { key: "flow", label: "Dòng tiền theo kỳ" },
        ]}
        tabBarExtraContent={extra ? { right: extra } : undefined}
      />
    </div>
  );
 
  return (
    <div className="bank-page">
      <div className="bank-page-header">
        <Typography.Title level={4}>
          Ngân hàng <span className="bank-page-separator">/</span> Số dư & dòng tiền
        </Typography.Title>
      </div>
      {tab === "cash" ? <BankCashPositionPanel renderTabs={renderTabs} /> : <BankingReportPanel renderTabs={renderTabs} />}
    </div>
  );
}
