import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http } from "../../shared/lib/http";
import { extractApiError } from "../../shared/lib/httpError";
import { notify } from "../../shared/lib/notification";
import { openPdfInNewTab } from "../../shared/lib/pdfTab";

export type SigningEnvironment = "TEST" | "PRODUCTION";

export type SigningConnection = {
  environment: SigningEnvironment;
  configured: boolean;
  active: boolean;
  baseUrl: string;
  username: string;
  hasPassword: boolean;
  updatedAt: string | null;
};

export type SigningCertificate = {
  id: string;
  environment: SigningEnvironment;
  label: string;
  serial: string;
  subject: string;
  signerName: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  expired: boolean;
  templateId: number | null;
  templateName: string | null;
  active: boolean;
  userIds: string[];
  updatedAt: string;
};

export type SigningSettings = {
  provider: string;
  activeEnvironment: SigningEnvironment | null;
  environments: SigningConnection[];
  certificates: SigningCertificate[];
  users: { id: string; username: string; name: string | null }[];
};

export type TrustedRoot = { id: string; subject: string; fingerprintSha256: string; validFrom: string; validTo: string; createdAt: string };

export type SignatureTemplate = { id: number; name: string | null; width: number; height: number; thumbnail: string | null };

export type SaveConnectionPayload = { environment: SigningEnvironment; baseUrl: string; username?: string; password?: string };
export type CreateCertificatePayload = {
  environment: SigningEnvironment;
  label: string;
  serial: string;
  pin: string;
  templateId?: number | null;
  userIds: string[];
};
export type UpdateCertificatePayload = {
  label: string;
  pin?: string;
  templateId?: number | null;
  userIds: string[];
  active: boolean;
};

export const ENV_LABEL: Record<SigningEnvironment, string> = { TEST: "Thử nghiệm", PRODUCTION: "Thật" };

/** Tài khoản + chứng thư demo EasySign công bố trong tài liệu tích hợp (dùng chung, không phải dữ liệu thật). */
export const EASYSIGN_DEMO = {
  baseUrl: "http://demosign.easyca.vn:8080",
  productionUrl: "https://sign.easyca.vn",
  username: "demo_easysign",
  password: "demo_easysign",
  serial: "540110beffa622f3ca84bd2f93f0122c",
  pin: "12345678",
};

const KEY = ["signing", "settings"];
const unwrap = <T,>(res: { data: { data: T } }) => res.data.data;
const fail = (fallback: string) => (error: unknown) => notify.error(extractApiError(error).message || fallback);

export function useSigningSettings() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => unwrap(await http.get<{ data: SigningSettings }>("/signing/settings")),
    refetchOnWindowFocus: false,
  });
}

export function useSignatureTemplates(environment: SigningEnvironment, enabled: boolean) {
  return useQuery({
    queryKey: ["signing", "templates", environment],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () =>
      unwrap(await http.get<{ data: SignatureTemplate[] }>("/signing/settings/templates", { params: { environment } })),
  });
}

function useSettingsMutation<P>(call: (payload: P) => Promise<SigningSettings>, success: string, fallback: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: (data) => {
      qc.setQueryData(KEY, data);
      notify.success(success);
    },
    onError: fail(fallback),
  });
}

export const useSaveConnection = () =>
  useSettingsMutation(
    async (payload: SaveConnectionPayload) => unwrap(await http.put<{ data: SigningSettings }>("/signing/settings/connection", payload)),
    "Đã lưu kết nối EasySign",
    "Không lưu được kết nối",
  );

export const useActivateEnvironment = () =>
  useSettingsMutation(
    async (environment: SigningEnvironment) => unwrap(await http.put<{ data: SigningSettings }>("/signing/settings/active", { environment })),
    "Đã chuyển môi trường ký số",
    "Không chuyển được môi trường",
  );

export const useCreateCertificate = () =>
  useSettingsMutation(
    async (payload: CreateCertificatePayload) => unwrap(await http.post<{ data: SigningSettings }>("/signing/settings/certificates", payload)),
    "Đã thêm chứng thư — EasySign xác nhận đúng serial và PIN",
    "Không thêm được chứng thư",
  );

export const useUpdateCertificate = () =>
  useSettingsMutation(
    async ({ id, ...payload }: UpdateCertificatePayload & { id: string }) =>
      unwrap(await http.put<{ data: SigningSettings }>(`/signing/settings/certificates/${id}`, payload)),
    "Đã lưu chứng thư",
    "Không lưu được chứng thư",
  );

export function useTestConnection() {
  return useMutation({
    mutationFn: async (environment: SigningEnvironment) =>
      unwrap(await http.post<{ data: { ok: boolean; tokenExpiresAt: string } }>("/signing/settings/test-connection", { environment })),
    onSuccess: () => notify.success("Đăng nhập EasySign được"),
    onError: fail("Không kết nối được EasySign"),
  });
}

export function useTestSign() {
  return useMutation({
    mutationFn: (id: string) =>
      openPdfInNewTab(
        async () => (await http.post(`/signing/settings/certificates/${id}/test-sign`, null, { responseType: "blob" })).data as Blob,
        "bản ký thử",
      ),
    onError: fail("Ký thử không thành công"),
  });
}

const ROOTS_KEY = ["signing", "trusted-roots"];

export function useTrustedRoots() {
  return useQuery({
    queryKey: ROOTS_KEY,
    queryFn: async () => unwrap(await http.get<{ data: TrustedRoot[] }>("/signing/settings/trusted-roots")),
  });
}

export function useAddTrustedRoot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.append("file", file);
      return unwrap(await http.post<{ data: TrustedRoot[] }>("/signing/settings/trusted-roots", body));
    },
    onSuccess: (data) => {
      qc.setQueryData(ROOTS_KEY, data);
      notify.success("Đã thêm chứng thư gốc tin cậy");
    },
    onError: fail("Không thêm được chứng thư gốc"),
  });
}

export function useRemoveTrustedRoot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await http.delete<{ data: TrustedRoot[] }>(`/signing/settings/trusted-roots/${id}`)),
    onSuccess: (data) => {
      qc.setQueryData(ROOTS_KEY, data);
      notify.success("Đã bỏ chứng thư gốc");
    },
    onError: fail("Không bỏ được chứng thư gốc"),
  });
}
