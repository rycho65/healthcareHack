import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Send API calls to the Express server, which runs separately (npm start).
  server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
});
