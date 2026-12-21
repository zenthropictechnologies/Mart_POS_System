import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import masterLoginHandler from './api/master-login';
import signLicenseHandler from './api/sign-license';

function localApiPlugin(): Plugin {
  return {
    name: 'master-admin-local-api',
    configureServer(server) {
      server.middlewares.use('/api/master-login', (req, res) => {
        void masterLoginHandler(req, res);
      });
      server.middlewares.use('/api/sign-license', (req, res) => {
        void signLicenseHandler(req, res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
});
