import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/static': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        // Thư viện nền ít đổi để riêng: cập nhật bản mới thì trình duyệt không phải tải lại phần này.
        // Giữ chung MỘT file: tách React khỏi Ant Design làm hai file import vòng nhau, trang trắng khi chạy.
        manualChunks(id) {
          if (id.includes('commonjsHelpers')) return 'vendor'
          if (!id.includes('node_modules')) return undefined
          if (/node_modules\/(exceljs|xlsx|pica|file-saver|react-easy-crop|zod)\//.test(id)) return undefined
          return 'vendor'
        },
      },
    },
  },
})
