import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/catalog";
import { analyzePair } from "@/lib/prediction";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  let input: {
    objectA?: string;
    objectB?: string;
    horizonHours?: number;
    screeningRadiusKm?: number;
  };

  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const { objectA, objectB } = input;
  const horizonHours = Number(input.horizonHours ?? 24);
  const screeningRadiusKm = Number(input.screeningRadiusKm ?? 10);

  if (!objectA || !objectB || objectA === objectB) {
    return NextResponse.json(
      { error: "Choose two different catalog objects." },
      { status: 400 },
    );
  }

  if (![24, 48, 72].includes(horizonHours)) {
    return NextResponse.json(
      { error: "Forecast horizon must be 24, 48, or 72 hours." },
      { status: 400 },
    );
  }

  if (!Number.isFinite(screeningRadiusKm) || screeningRadiusKm < 1 || screeningRadiusKm > 100) {
    return NextResponse.json(
      { error: "Screening radius must be between 1 and 100 km." },
      { status: 400 },
    );
  }

  try {
    const catalog = await getCatalog();
    const first = catalog.find((object) => object.catalogNumber === objectA);
    const second = catalog.find((object) => object.catalogNumber === objectB);
    if (!first || !second) {
      return NextResponse.json(
        { error: "One or both objects are not present in the supplied TLE catalog." },
        { status: 404 },
      );
    }

    return NextResponse.json(
      analyzePair(first, second, horizonHours, screeningRadiusKm),
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The orbital estimate could not be completed.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
