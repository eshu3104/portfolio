import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Both stop `next dev` from adding AGENTS.md
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
