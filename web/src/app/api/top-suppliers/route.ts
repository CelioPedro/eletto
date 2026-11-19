import { NextResponse } from "next/server";
import { getTopSuppliers } from "@/lib/queries";

export const revalidate = 3600;

export async function GET(request: Request) {
  const yearParam = new URL(request.url).searchParams.get("year");
  const year = yearParam && yearParam !== "all" ? Number(yearParam) : null;
  const suppliers = await getTopSuppliers(year, 10);
  return NextResponse.json(
    { suppliers },
    {
      headers: {
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    }
  );
}
