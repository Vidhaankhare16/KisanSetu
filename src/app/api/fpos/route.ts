import { NextResponse } from "next/server";
import { getFpos } from "@/lib/data";

export async function GET() {
  return NextResponse.json(
    { fpos: await getFpos() },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=600" } },
  );
}
