// Wire format follows VNPT's published plugin sample:
// https://kyso.vnpt-ca.vn/Scripts/Plugin/vnpt-plugin_v692020.js
// The demo site's domain license is deliberately not reused.
const PORTS = [4433, 4434, 4435, 9201, 9202];

function connect(port: number): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`wss://localhost:${port}/plugin`);
    const timer = window.setTimeout(() => { socket.close(); reject(new Error("PLUGIN_CONNECT_TIMEOUT")); }, 1800);
    socket.onopen = () => { window.clearTimeout(timer); resolve(socket); };
    socket.onerror = () => { window.clearTimeout(timer); socket.close(); reject(new Error("PLUGIN_CONNECT_FAILED")); };
  });
}

function request(socket: WebSocket, functionID: number, args: string[], timeout = 15_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const clean = () => { window.clearTimeout(timer); socket.onmessage = null; socket.onclose = null; socket.onerror = null; };
    const timer = window.setTimeout(() => { clean(); socket.close(); reject(new Error("Công cụ ký chưa trả kết quả. Hãy kiểm tra cửa sổ VNPT và thử lại.")); }, timeout);
    socket.onclose = socket.onerror = () => { clean(); reject(new Error("Mất kết nối với VNPT-CA Plugin.")); };
    socket.onmessage = event => {
      clean();
      if (typeof event.data !== "string") { reject(new Error("Kết quả plugin không hợp lệ.")); return; }
      const suffix = "*callbackDefault";
      resolve(event.data.endsWith(suffix) ? event.data.slice(0, -suffix.length) : event.data);
    };
    try { socket.send(JSON.stringify({ functionID, funcCallback: "callbackDefault", args, domain: window.location.hostname })); }
    catch { clean(); reject(new Error("Không gửi được yêu cầu tới VNPT-CA Plugin.")); }
  });
}

export function parsePluginResponse(raw: string): { code?: number | string; data?: string; error?: string } {
  let value: unknown = raw;
  for (let depth = 0; depth < 5; depth++) {
    if (Array.isArray(value)) { if (value.length !== 1) throw new Error("Plugin trả nhiều kết quả ký ngoài dự kiến."); value = value[0]; }
    else if (typeof value === "string") {
      try { value = JSON.parse(value); } catch { throw new Error("Không đọc được kết quả từ VNPT-CA Plugin."); }
    } else break;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Kết quả VNPT-CA Plugin không hợp lệ.");
  return value as { code?: number | string; data?: string; error?: string };
}

export async function signWithVnpt(dataToSign: string, licenseKey: string): Promise<Blob> {
  if (!licenseKey) throw new Error("Chưa cấu hình license VNPT cho tên miền hệ thống.");
  let socket: WebSocket | undefined;
  for (const port of PORTS) {
    try { socket = await connect(port); break; } catch { /* Try the next official plugin port. */ }
  }
  if (!socket) throw new Error("Không kết nối được VNPT-CA Plugin. Hãy cài/mở plugin trên máy có cắm USB token và cho phép trình duyệt kết nối máy cục bộ.");
  try {
    const license = await request(socket, 6, [licenseKey]);
    if (!["0", "1", "true", ""].includes(license.trim())) {
      const result = parsePluginResponse(license);
      if (String(result.code) !== "0") throw new Error(result.error || "License VNPT chưa được chấp nhận cho tên miền này.");
    }
    // Restrict selection to USB Token certificates; PIN is entered in VNPT's native UI.
    const tokenResult = await request(socket, 35, ["1"]);
    if (!["0", "1", "true", ""].includes(tokenResult.trim())) {
      const result = parsePluginResponse(tokenResult);
      if (String(result.code) !== "0") throw new Error(result.error || "Không bật được chế độ USB token.");
    }
    // Function 4 signs CMS over the server-prepared PDF ByteRange, not an arbitrary uploaded PDF.
    const result = parsePluginResponse(await request(socket, 4, [dataToSign], 120_000));
    if (String(result.code) !== "0" || !result.data) throw new Error(result.error || "Chưa ký được tài liệu. Kiểm tra token, chứng thư và cửa sổ nhập PIN.");
    const binary = atob(result.data.replace(/\s/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: "application/pkcs7-signature" });
  } finally { socket.close(); }
}
