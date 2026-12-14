/** Links and labels shown on every page. Set the URLs at build time with environment variables. */
export const SITE = {
  /** The product name, shown in the sidebar and the browser tab. */
  name: "Customer voice",
  icon: "🎙️",
  title: "Customer voice prototype",
  caseUrl: process.env.NEXT_PUBLIC_CASE_URL ?? "",
  repoUrl: process.env.NEXT_PUBLIC_REPO_URL ?? "",
  banner: "Prototype with fictional data. A rebuild of an internal system I designed at Sortlist.",
} as const;
