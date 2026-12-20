import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const nextConfig: NextConfig = {
  allowedDevOrigins: ['10.236.25.246'],
  turbopack: { root: __dirname },
};

const withNextIntl = createNextIntlPlugin();
export default withNextIntl(nextConfig);