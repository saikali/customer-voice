import type { NextConfig } from "next";

/** Static export: the whole app is plain HTML, CSS and a little JS. No server, no live LLM calls. */
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
};

export default config;
