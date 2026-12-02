import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'

export default defineConfig({
  plugins: [react()],
  server: {
    watch: {
      ignored: ['**/.riot-cache.local/**', '**/New folder/**'],
    },
  },
})
