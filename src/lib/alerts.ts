// Weather warnings for the FPO's villages: Open-Meteo 7-day forecast →
// rule check per village → Gemini drafts the SMS → fan-out to member inboxes.
import "server-only";
import { DATA } from "@/lib/malihabad";

export type Hazard = "heavy-rain" | "rain" | "frost" | "cold" | "heat" | "wind" | "fog";

export interface DayForecast {
  date: string;
  tmax: number;
  tmin: number;
  rainMm: number;
  rainProb: number;
  windKmh: number;
  code: number;
}
export interface VillageForecast {
  village: string;
  block: string;
  members: number;
  topCrops: string;
  days: DayForecast[];
}
export interface AlertHit {
  hazard: Hazard;
  label: string;
  severity: "warning" | "watch";
  date: string;
  value: string;
  villages: string[];
}

const RULES: { hazard: Hazard; label: string; severity: AlertHit["severity"]; test: (d: DayForecast) => string | null }[] = [
  { hazard: "heavy-rain", label: "Heavy rain", severity: "warning", test: (d) => (d.rainMm >= 35 ? `${d.rainMm} mm` : null) },
  { hazard: "frost", label: "Ground frost risk", severity: "warning", test: (d) => (d.tmin <= 4 ? `min ${d.tmin}°C` : null) },
  { hazard: "heat", label: "Heat stress", severity: "warning", test: (d) => (d.tmax >= 40 ? `max ${d.tmax}°C` : null) },
  { hazard: "wind", label: "Strong wind", severity: "warning", test: (d) => (d.windKmh >= 40 ? `${d.windKmh} km/h` : null) },
  { hazard: "rain", label: "Rain likely", severity: "watch", test: (d) => (d.rainProb >= 60 && d.rainMm >= 5 ? `${d.rainMm} mm, ${d.rainProb}%` : null) },
  { hazard: "cold", label: "Cold nights", severity: "watch", test: (d) => (d.tmin <= 8 ? `min ${d.tmin}°C` : null) },
  { hazard: "fog", label: "Dense fog", severity: "watch", test: (d) => ([45, 48].includes(d.code) ? "fog forecast" : null) },
];

let cache: { at: number; data: VillageForecast[] } | null = null;

export async function villageForecasts(): Promise<VillageForecast[]> {
  if (cache && Date.now() - cache.at < 15 * 60_000) return cache.data;
  const vs = DATA.villages;
  const url =
    "https://api.open-meteo.com/v1/forecast?" +
    new URLSearchParams({
      latitude: vs.map((v) => v.lat.toFixed(4)).join(","),
      longitude: vs.map((v) => v.lon.toFixed(4)).join(","),
      daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,weather_code",
      timezone: "Asia/Kolkata",
      forecast_days: "7",
    });
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`forecast service returned ${res.status}`);
  const json = (await res.json()) as unknown;
  const arr = (Array.isArray(json) ? json : [json]) as {
    daily: {
      time: string[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_sum: number[];
      precipitation_probability_max: (number | null)[];
      wind_speed_10m_max: number[];
      weather_code: number[];
    };
  }[];
  const data = vs.map((v, i) => {
    const d = arr[i].daily;
    return {
      village: v.village,
      block: v.block,
      members: DATA.members.filter((m) => m.village === v.village && m.status === "Active").length,
      topCrops: v.topCrops,
      days: d.time.map((date, k) => ({
        date,
        tmax: Math.round(d.temperature_2m_max[k] * 10) / 10,
        tmin: Math.round(d.temperature_2m_min[k] * 10) / 10,
        rainMm: Math.round((d.precipitation_sum[k] ?? 0) * 10) / 10,
        rainProb: d.precipitation_probability_max[k] ?? 0,
        windKmh: Math.round(d.wind_speed_10m_max[k]),
        code: d.weather_code[k],
      })),
    };
  });
  cache = { at: Date.now(), data };
  return data;
}

/** One alert per hazard: the first day it occurs and every village it hits. */
export function evaluate(forecasts: VillageForecast[]): AlertHit[] {
  const out: AlertHit[] = [];
  for (const rule of RULES) {
    let first: { date: string; value: string } | null = null;
    const villages: string[] = [];
    for (const v of forecasts) {
      const hit = v.days.map((d) => ({ d, val: rule.test(d) })).find((x) => x.val);
      if (!hit) continue;
      villages.push(v.village);
      if (!first || hit.d.date < first.date) first = { date: hit.d.date, value: hit.val! };
    }
    if (first) out.push({ hazard: rule.hazard, label: rule.label, severity: rule.severity, date: first.date, value: first.value, villages });
  }
  return out;
}

export function recipients(villages: string[]) {
  const set = new Set(villages);
  return DATA.members.filter((m) => set.has(m.village) && m.status === "Active");
}
