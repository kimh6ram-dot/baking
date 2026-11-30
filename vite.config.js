import { defineConfig } from 'vite';
// GitHub Pages 정적 배포: 상대 경로 base
export default defineConfig({ base: './', build: { target: 'es2019', chunkSizeWarningLimit: 900 } });
