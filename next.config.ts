import type { NextConfig } from "next";

const root = process.cwd();
const config: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  outputFileTracingRoot: root,
  turbopack: { root },
};

export default config;
