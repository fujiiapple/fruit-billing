import { existsSync } from 'node:fs';
const envFile = new URL('../../.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);
const origin = (process.env.API_ORIGIN || 'http://127.0.0.1:' + (process.env.API_PORT || '4000')).replace(/\/$/,'');
export default {
  transpilePackages: ['@fruit/billing'],
  async rewrites() {
    return process.env.VERCEL ? [] : [{ source:'/api/:path*', destination:origin + '/api/:path*' }];
  }
};
