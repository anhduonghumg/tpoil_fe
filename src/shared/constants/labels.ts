// shared/constants/labels.ts
export const STATUS_LABELS: Record<string, string> = {
  active: "Đang làm",
  probation: "Thử việc",
  inactive: "Ngưng kích hoạt",
  suspended: "Tạm đình chỉ",
  terminated: "Nghỉ việc",
};

/** Chức danh nhân viên: một nguồn duy nhất cho form chọn, bảng, chi tiết và file xuất. */
export const TITLE_LABELS: Record<string, string> = {
  intern: "Thực tập sinh",
  collaborator: "Cộng tác viên",
  junior: "Nhân viên",
  senior: "Chuyên viên",
  lead: "Trưởng nhóm",
  manager: "Quản lý",
  director: "Giám đốc",
  vp: "Phó giám đốc",
  "c-level": "Cấp cao",
};
export const TITLE_OPTIONS = Object.entries(TITLE_LABELS).map(([value, label]) => ({ value, label }));
export const titleLabel = (value?: string | null) => (value ? TITLE_LABELS[value] ?? value : "—");
