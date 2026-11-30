import { defineConfig } from 'vite';

// 服务端打包：server/ 和它用到的 src/engine、src/content 打成一个 dist-server/server.mjs（family-design 1.2）
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'server/main.mjs',
    outDir: 'dist-server',
    target: 'node24',
    sourcemap: true,
    emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: 'server.mjs' } },
  },
  ssr: { noExternal: true },
});
