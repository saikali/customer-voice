/** Small helpers for showing data: names, labels, formats. */
import type { Dataset } from "./data";
import type { Insight } from "./schemas";

export const areaName = (d: Dataset, id: string) => d.areas.find((a) => a.id === id)?.name ?? id;
export const areaDescription = (d: Dataset, id: string) => d.areas.find((a) => a.id === id)?.description ?? "";
export const topicName = (d: Dataset, id: string) => d.topics.find((t) => t.id === id)?.name ?? id;
export const topicDescription = (d: Dataset, id: string) => d.topics.find((t) => t.id === id)?.description ?? "";

export const SOURCE_LABEL: Record<Insight["source"], string> = {
  support_ticket: "Support ticket",
  sales_call: "Sales call",
  internal_discussion: "Team chat",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09" to "Sep". */
export const monthLabel = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1] ?? key;

/** "2026-09-14T..." to "14 Sep 2026". */
export const formatDate = (iso: string) => {
  const [y, m, day] = iso.slice(0, 10).split("-");
  return `${Number(day)} ${MONTHS[Number(m) - 1]} ${y}`;
};

export const percent = (value: number) => `${Math.round(value * 100)}%`;

/** The in-page anchor for an insight on its conversation page ("tk_0042#2" to "insight-2"). */
export const insightAnchor = (insightId: string) => `insight-${insightId.split("#").at(-1) ?? insightId}`;

/** "1 conversation", "3 conversations". */
export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
