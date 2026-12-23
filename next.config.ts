import type { NextConfig } from "next";

const config: NextConfig = {
  // Both off: they make `next dev` write an AGENTS.md into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
};

export default config;
