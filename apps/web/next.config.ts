import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

interface MutableWebpackConfig {
  resolve: {
    extensionAlias?: Record<string, string[]>;
  };
}

/**
 * @fincore/shared publishes TypeScript source directly, so Next must compile it
 * as part of the web build instead of expecting a prebuilt JavaScript package.
 * Its internal imports use `.js` specifiers (NodeNext convention); webpack is
 * told to try the TypeScript source first.
 */
const nextConfig: NextConfig = {
  // The launcher prints 127.0.0.1 while Next advertises localhost. Allow both
  // loopback names so dev assets load without a cross-origin warning.
  allowedDevOrigins: ['localhost', '127.0.0.1'],
  transpilePackages: ['@fincore/shared'],
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  webpack: aliasTypeScriptExtensions,
};

function aliasTypeScriptExtensions(config: unknown): unknown {
  const webpackConfig = config as MutableWebpackConfig;
  webpackConfig.resolve.extensionAlias = {
    ...webpackConfig.resolve.extensionAlias,
    '.js': ['.ts', '.tsx', '.js'],
  };
  return config;
}

export default nextConfig;
