import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AreaExplorer } from "@/components/explore/AreaExplorer";
import { loadDataset } from "@/lib/data";
import { toExploreData } from "@/lib/explore";

type Params = { params: Promise<{ areaId: string }> };

export function generateStaticParams() {
  return loadDataset().areas.map((a) => ({ areaId: a.id }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { areaId } = await params;
  return { title: loadDataset().areas.find((a) => a.id === areaId)?.name ?? "Product area" };
}

export default async function AreaPage({ params }: Params) {
  const { areaId } = await params;
  const d = loadDataset();
  if (!d.areas.some((a) => a.id === areaId)) notFound();
  // The explorer filters in the browser, on the saved results. Nothing here calls an AI.
  return (
    <Suspense>
      <AreaExplorer data={toExploreData(d)} areaId={areaId} />
    </Suspense>
  );
}
