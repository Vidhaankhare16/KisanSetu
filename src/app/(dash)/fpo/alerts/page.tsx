// Weather alerts: live forecast per member village → warning rules →
// Gemini-drafted bilingual SMS → delivered to every active member's inbox.
import { DATA } from "@/lib/malihabad";
import { Card } from "@/components/ui";
import { FpoTabs } from "@/components/FpoTabs";
import { AlertConsole } from "@/components/AlertConsole";

export const metadata = { title: "Weather alerts · KisanSetu" };

export default function FpoAlertsPage() {
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-wrap items-center gap-4 p-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-info-soft text-2xl">🌦️</span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium uppercase tracking-wide text-muted">Weather alerts</div>
          <div className="text-lg font-bold">{DATA.fpo.shortName}</div>
          <div className="text-xs text-muted">Forecast → warning rules → SMS in Hindi and English to every member in the affected villages.</div>
        </div>
        <FpoTabs />
      </Card>
      <AlertConsole />
    </div>
  );
}
