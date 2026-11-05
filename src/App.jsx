import { ConfigProvider, theme } from "antd";
import { QueryClientProvider } from "@tanstack/react-query";
import { createAppQueryClient, installUnhandledApiErrorReporter } from "./shared/lib/queryClient";
import "./App.css";
import AppInit from "./app/AppInit";
import { AuthzProvider } from "./shared/authz/AuthzProvider";

const themeTokens = {
  token: {
    colorPrimary: "#1677ff",
    borderRadius: 10,
  },
  algorithm: theme.defaultAlgorithm,
  components: {
    Notification: {
      padding: 16,
      borderRadiusLG: 12,
    },
    Message: {
      contentBg: "#ffffff",
      colorText: "#1f2937",
    },
  },
};

// Có bắt lỗi chung: lỗi API luôn hiện cho người dùng, không chỉ nằm trong console.
const queryClient = createAppQueryClient();
installUnhandledApiErrorReporter();

function App() {
  return (
    <QueryClientProvider client={queryClient}>
        <ConfigProvider theme={themeTokens}>
          <AppInit />
        </ConfigProvider>
    </QueryClientProvider>
  );
}

export default App;
