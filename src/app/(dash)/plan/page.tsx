// Step 1 · Plan: the season simulator (FAO-56 crop water model on ten seasons of
// NASA POWER satellite weather + the live forecast, ISRIC SoilGrids soil).
// It runs as its own Cloud Run service and is shown here in place.
export const metadata = { title: "Plan the season · KisanSetu" };

const PLANNER_URL = process.env.NEXT_PUBLIC_PLANNER_URL ?? "https://kisansetu-planner-822987556610.us-central1.run.app";

export default function PlanPage() {
  return (
    <div className="overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-border">
      <iframe
        src={PLANNER_URL}
        title="KisanSetu season simulator"
        className="block h-[calc(100dvh-11.5rem)] min-h-[560px] w-full border-0"
        allow="geolocation; clipboard-write"
      />
    </div>
  );
}
