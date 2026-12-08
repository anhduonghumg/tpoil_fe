/** Máy chủ trả lỗi dạng JSON nhưng yêu cầu đặt responseType blob: đọc lại JSON để hiện đúng câu báo lỗi. */
async function unwrapBlobError(error: unknown) {
  const response = (error as { response?: { data?: unknown } } | null)?.response;
  if (response && response.data instanceof Blob) {
    try {
      response.data = JSON.parse(await response.data.text());
    } catch {
      /* Không phải JSON thì giữ nguyên lỗi gốc. */
    }
  }
  return error;
}

/**
 * Mở tab NGAY trong cú bấm rồi mới tạo PDF: gọi xong mới mở thì trình duyệt thường chặn pop-up.
 * Tab hiện "Đang tạo bản in" trong lúc chờ; lỗi thì tự đóng và ném lỗi cho nơi gọi báo.
 */
export async function openPdfInNewTab(load: () => Promise<Blob>, title = "bản in") {
  const tab = window.open("about:blank", "_blank");
  if (!tab) throw new Error("Trình duyệt đang chặn cửa sổ bật lên. Cho phép mở cửa sổ cho trang này rồi in lại.");
  tab.document.title = `Đang tạo ${title}`;
  tab.document.body.style.cssText = "margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;color:#475569;background:#f6f8fb";
  tab.document.body.textContent = `Đang tạo ${title}, vui lòng chờ…`;
  try {
    const blob = await load();
    // Người dùng đã đóng tab trong lúc chờ: coi như hủy.
    if (tab.closed) return;
    const url = URL.createObjectURL(blob);
    tab.location.replace(url);
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
  } catch (error) {
    tab.close();
    throw await unwrapBlobError(error);
  }
}
