import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const objects = await getCatalog();
  const latestEpoch = objects.reduce(
    (latest, object) => Math.max(latest, Date.parse(object.epoch)),
    0,
  );

  return NextResponse.json({
    objects: objects.map(({ name, catalogNumber, epoch, line1, line2 }) => ({
      name,
      catalogNumber,
      epoch,
      line1,
      line2,
    })),
    count: objects.length,
    latestEpoch: new Date(latestEpoch).toISOString(),
  });
}
