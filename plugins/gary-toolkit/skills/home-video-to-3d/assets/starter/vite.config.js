import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 打包成單一 HTML，雙擊就能開，不需要伺服器也不需要網路
export default defineConfig({ plugins: [viteSingleFile()], build: { target: 'es2022', chunkSizeWarningLimit: 2000 } });
