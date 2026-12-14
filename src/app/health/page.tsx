import type { Metadata } from "next";
import { HealthExplorer } from "@/components/explore/HealthExplorer";
import { loadDataset } from "@/lib/data";
import { toExploreData } from "@/lib/explore";

export const metadata: Metadata = { title: "CX health" };

export default function HealthPage() {
  return <HealthExplorer data={toExploreData(loadDataset())} />;
}
