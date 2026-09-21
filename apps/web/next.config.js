const path = require('path');

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@votewatch/shared'],
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname, '../../'),
};

module.exports = nextConfig;

