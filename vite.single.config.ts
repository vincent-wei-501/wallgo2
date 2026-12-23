// 產生單一 HTML 檔（單機模式可直接開啟，不需伺服器）
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  root: 'client',
  base: './',
  plugins: [react(), viteSingleFile()],
  build: { outDir: '../single', emptyOutDir: true },
});
