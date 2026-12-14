import { OverviewExplorer } from "@/components/explore/OverviewExplorer";
import { PageHeader } from "@/components/PageHeader";
import { TotalsCard } from "@/components/TotalsCard";
import { coverage } from "@/lib/analytics";
import { loadDataset } from "@/lib/data";
import { toExploreData } from "@/lib/explore";

export default function OverviewPage() {
  const d = loadDataset();
  const data = toExploreData(d);
  const cov = coverage(d);
  return (
    <>
      <PageHeader title="Overview">
        What customers tell {d.company.name}, by product area. Pick an area to dig in.
      </PageHeader>
      <TotalsCard
        title="All-time totals"
        tour="stats"
        totals={[
          { value: data.totals.conversations, label: "conversations analyzed" },
          { value: data.totals.insights, label: "insights extracted" },
          { value: data.totals.sources, label: "sources: sales calls, support tickets, team chat" },
          { value: cov.skippedNoise + cov.noInsights, label: "noise or no feedback, filtered out" },
        ]}
      />
      <OverviewExplorer data={data} />
    </>
  );
}
