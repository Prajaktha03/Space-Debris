import { readFile } from "node:fs/promises";
import path from "node:path";

export type CatalogObject = {
  name: string;
  catalogNumber: string;
  line1: string;
  line2: string;
  epoch: string;
};

export function tleEpoch(line1: string): Date {
  const epochField = line1.slice(18, 32).trim();
  const yearPart = Number(epochField.slice(0, 2));
  const year = yearPart >= 57 ? 1900 + yearPart : 2000 + yearPart;
  const dayOfYear = Number(epochField.slice(2));
  return new Date(Date.UTC(year, 0, 1) + (dayOfYear - 1) * 86_400_000);
}

export function parseCatalog(raw: string): CatalogObject[] {
  const lines = raw.replace(/\r/g, "").split("\n");
  const objects: CatalogObject[] = [];

  for (let index = 0; index < lines.length - 1; index += 1) {
    const line1 = lines[index].trimEnd();
    const line2 = lines[index + 1].trimEnd();
    if (!line1.startsWith("1 ") || !line2.startsWith("2 ")) continue;

    const nameLine = lines[index - 1]?.trim();
    const catalogNumber = line1.slice(2, 7).trim();
    if (!catalogNumber) continue;

    objects.push({
      name:
        nameLine && !nameLine.startsWith("1 ") && !nameLine.startsWith("2 ")
          ? nameLine
          : `NORAD ${catalogNumber}`,
      catalogNumber,
      line1,
      line2,
      epoch: tleEpoch(line1).toISOString(),
    });
    index += 1;
  }

  return objects;
}

export async function getCatalog(): Promise<CatalogObject[]> {
  const filePath = path.join(process.cwd(), "public", "data", "calsphere-tle.txt");
  const raw = await readFile(filePath, "utf8");
  return parseCatalog(raw);
}
