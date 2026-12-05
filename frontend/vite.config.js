import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Requests to /api go to the backend (npm start in the project folder), so
    // the front end can call fetch('/api/...') without naming another port.
    // Set API_URL to point somewhere else, e.g. API_URL=http://localhost:3100.
    proxy: {
      '/api': process.env.API_URL || 'http://localhost:3000',
    },
  },
});
