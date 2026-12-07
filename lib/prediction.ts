import * as satellite from "satellite.js";
import type { CatalogObject } from "@/lib/catalog";

export type RiskLevel = "High" | "Elevated" | "Watch" | "Low";

export type DistanceSample = {
  minutes: number;
  distanceKm: number;
};

export type TrackSample = {
  minutes: number;
  x: number;
  y: number;
  z: number;
};

export type PairPrediction = {
  objectA: Pick<CatalogObject, "name" | "catalogNumber" | "epoch">;
  objectB: Pick<CatalogObject, "name" | "catalogNumber" | "epoch">;
  startTime: string;
  horizonHours: number;
  screeningRadiusKm: number;
  closestApproachTime: string;
  minutesToClosestApproach: number;
  missDistanceKm: number;
  relativeSpeedKmS: number;
  riskLevel: RiskLevel;
  samples: DistanceSample[];
  trackA: TrackSample[];
  trackB: TrackSample[];
};

type Vector = { x: number; y: number; z: number };
type State = { position: Vector; velocity: Vector };

function propagatedState(
  satrec: satellite.SatRec,
  date: Date,
): State {
  const result = satellite.propagate(satrec, date);
  if (!result) {
    throw new Error("The TLE could not be propagated at the requested time.");
  }
  const { position, velocity } = result;

  if (
    !position ||
    !velocity ||
    !Number.isFinite(position.x) ||
    !Number.isFinite(position.y) ||
    !Number.isFinite(position.z) ||
    !Number.isFinite(velocity.x) ||
    !Number.isFinite(velocity.y) ||
    !Number.isFinite(velocity.z)
  ) {
    throw new Error("The TLE could not be propagated at the requested time.");
  }

  return { position, velocity };
}

function distanceBetween(a: Vector, b: Vector): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function simplifyObject(object: CatalogObject) {
  return {
    name: object.name,
    catalogNumber: object.catalogNumber,
    epoch: object.epoch,
  };
}

export function analyzePair(
  objectA: CatalogObject,
  objectB: CatalogObject,
  horizonHours: number,
  screeningRadiusKm: number,
): PairPrediction {
  const satrecA = satellite.twoline2satrec(objectA.line1, objectA.line2);
  const satrecB = satellite.twoline2satrec(objectB.line1, objectB.line2);
  const startTime = new Date(
    Math.max(Date.parse(objectA.epoch), Date.parse(objectB.epoch)),
  );
  const durationMinutes = horizonHours * 60;
  const sampleEveryMinutes = 1;
  const distanceSamples: DistanceSample[] = [];
  const trackA: TrackSample[] = [];
  const trackB: TrackSample[] = [];
  let minimumIndex = 0;
  let minimumDistance = Number.POSITIVE_INFINITY;
  let minimumA: State | undefined;
  let minimumB: State | undefined;

  for (
    let minutes = 0;
    minutes <= durationMinutes;
    minutes += sampleEveryMinutes
  ) {
    const time = new Date(startTime.getTime() + minutes * 60_000);
    const stateA = propagatedState(satrecA, time);
    const stateB = propagatedState(satrecB, time);
    const distanceKm = distanceBetween(stateA.position, stateB.position);
    distanceSamples.push({ minutes, distanceKm });
    trackA.push({
      minutes,
      x: stateA.position.x,
      y: stateA.position.y,
      z: stateA.position.z,
    });
    trackB.push({
      minutes,
      x: stateB.position.x,
      y: stateB.position.y,
      z: stateB.position.z,
    });

    if (distanceKm < minimumDistance) {
      minimumDistance = distanceKm;
      minimumIndex = minutes;
      minimumA = stateA;
      minimumB = stateB;
    }
  }

  if (!minimumA || !minimumB) {
    throw new Error("No valid orbital positions were found for this pair.");
  }

  const relativeSpeedKmS = distanceBetween(minimumA.velocity, minimumB.velocity);

  const riskLevel: RiskLevel =
    minimumDistance <= 1
      ? "High"
      : minimumDistance <= screeningRadiusKm
        ? "Elevated"
        : minimumDistance <= screeningRadiusKm * 10
          ? "Watch"
          : "Low";

  const chartSamples = distanceSamples.filter(
    (_, index) => index % 5 === 0 || index === distanceSamples.length - 1,
  );
  const closestApproachTime = new Date(
    startTime.getTime() + minimumIndex * 60_000,
  );

  return {
    objectA: simplifyObject(objectA),
    objectB: simplifyObject(objectB),
    startTime: startTime.toISOString(),
    horizonHours,
    screeningRadiusKm,
    closestApproachTime: closestApproachTime.toISOString(),
    minutesToClosestApproach: minimumIndex,
    missDistanceKm: minimumDistance,
    relativeSpeedKmS,
    riskLevel,
    samples: chartSamples,
    trackA,
    trackB,
  };
}
