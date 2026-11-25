import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Self-contained server bundle for the Docker image (`node server.js`).
  output: "standalone",
  // Keep AGENTS.md hand-maintained; `next dev` would otherwise append its own block.
  agentRules: false,
};

export default nextConfig;
