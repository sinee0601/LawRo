import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // 설정·앱 설명 화면의 버전 표시는 package.json 의 version 을 씁니다.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    host: '0.0.0.0', // 네트워크 접속 허용
    port: 5173,
    allowedHosts: ['lawro.duckdns.org'], // 사용자의 도메인 추가
  },
})
