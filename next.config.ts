import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Keep AGENTS.md hand-maintained; `next dev` would otherwise append its own block.
  agentRules: false,
};

export default nextConfig;
