"use client";

import { Crosshair } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { useEffect, useRef, useState } from "react";
import type { PairPrediction, TrackSample } from "@/lib/prediction";

const EARTH_RADIUS_KM = 6371;

function stateAt(track: TrackSample[], minute: number): TrackSample {
  const index = Math.min(track.length - 1, Math.max(0, Math.round(minute)));
  return track[index];
}

function formatCoordinate(value: number): string {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export default function Orbit3DView({
  prediction,
}: {
  prediction: PairPrediction | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const markerRefs = useRef<[THREE.Mesh, THREE.Mesh] | null>(null);
  const [minute, setMinute] = useState(0);

  useEffect(() => {
    setMinute(prediction?.minutesToClosestApproach ?? 0);
  }, [prediction]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !prediction) return;

    const maxOrbitRadius = Math.max(
      1.5,
      ...prediction.trackA.map((point) => Math.hypot(point.x, point.y, point.z) / EARTH_RADIUS_KM),
      ...prediction.trackB.map((point) => Math.hypot(point.x, point.y, point.z) / EARTH_RADIUS_KM),
    );
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b1520");
    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / container.clientHeight,
      0.1,
      maxOrbitRadius * 20,
    );
    camera.position.set(maxOrbitRadius * 1.3, maxOrbitRadius * 1.1, maxOrbitRadius * 2.4);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.replaceChildren(renderer.domElement);

    scene.add(new THREE.AmbientLight("#a8c7e3", 1.15));
    const sun = new THREE.DirectionalLight("#cce8ff", 2);
    sun.position.set(4, 5, 6);
    scene.add(sun);

    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 48),
      new THREE.MeshStandardMaterial({
        color: "#174366",
        roughness: 0.8,
        metalness: 0.05,
      }),
    );
    scene.add(earth);
    const earthGrid = new THREE.Mesh(
      new THREE.SphereGeometry(1.008, 24, 16),
      new THREE.MeshBasicMaterial({
        color: "#4b8dab",
        wireframe: true,
        transparent: true,
        opacity: 0.28,
      }),
    );
    scene.add(earthGrid);

    const makeTrack = (track: TrackSample[], color: string) => {
      const points = track.map(
        (point) =>
          new THREE.Vector3(
            point.x / EARTH_RADIUS_KM,
            point.z / EARTH_RADIUS_KM,
            point.y / EARTH_RADIUS_KM,
          ),
      );
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const line = new THREE.Line(
        geometry,
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 }),
      );
      scene.add(line);
    };
    makeTrack(prediction.trackA, "#50d6d3");
    makeTrack(prediction.trackB, "#ac91ff");

    const markerGeometry = new THREE.SphereGeometry(0.035, 16, 16);
    const markerA = new THREE.Mesh(
      markerGeometry,
      new THREE.MeshBasicMaterial({ color: "#7ffff1" }),
    );
    const markerB = new THREE.Mesh(
      markerGeometry,
      new THREE.MeshBasicMaterial({ color: "#c5afff" }),
    );
    scene.add(markerA, markerB);
    markerRefs.current = [markerA, markerB];

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.minDistance = 1.15;
    controls.maxDistance = maxOrbitRadius * 8;
    controls.target.set(0, 0, 0);
    controls.update();

    let frame = 0;
    const render = () => {
      controls.update();
      renderer.render(scene, camera);
      frame = window.requestAnimationFrame(render);
    };
    render();

    const resizeObserver = new ResizeObserver(() => {
      if (!container.clientWidth || !container.clientHeight) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    });
    resizeObserver.observe(container);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      controls.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      markerRefs.current = null;
      container.replaceChildren();
    };
  }, [prediction]);

  const stateA = prediction ? stateAt(prediction.trackA, minute) : null;
  const stateB = prediction ? stateAt(prediction.trackB, minute) : null;
  const separationKm =
    stateA && stateB
      ? Math.hypot(stateA.x - stateB.x, stateA.y - stateB.y, stateA.z - stateB.z)
      : null;
  const selectedTime = prediction
    ? new Date(Date.parse(prediction.startTime) + minute * 60_000).toISOString()
    : "";

  useEffect(() => {
    if (!prediction || !stateA || !stateB || !markerRefs.current) return;
    const [markerA, markerB] = markerRefs.current;
    markerA.position.set(
      stateA.x / EARTH_RADIUS_KM,
      stateA.z / EARTH_RADIUS_KM,
      stateA.y / EARTH_RADIUS_KM,
    );
    markerB.position.set(
      stateB.x / EARTH_RADIUS_KM,
      stateB.z / EARTH_RADIUS_KM,
      stateB.y / EARTH_RADIUS_KM,
    );
  }, [minute, prediction, stateA, stateB]);

  if (!prediction) {
    return <div className="orbit3d-empty">Run a pair analysis to render both 3D orbital paths.</div>;
  }

  const closestMinutes = prediction.minutesToClosestApproach;

  return (
    <div className="orbit3d">
      <div className="orbit3d-legend">
        <span><i className="legend-dot cyan" />{prediction.objectA.name}</span>
        <span><i className="legend-dot violet" />{prediction.objectB.name}</span>
        <span className="orbit3d-hint">Drag to rotate · scroll to zoom</span>
      </div>
      <div className="orbit3d-canvas" ref={containerRef} aria-label="Interactive three-dimensional orbital paths" />
      <div className="orbit3d-time">
        <div className="orbit3d-time-heading">
          <label htmlFor="orbit-time">TIME OFFSET</label>
          <span>{selectedTime.replace("T", " ").slice(0, 16)} UTC</span>
          <button className="text-button" onClick={() => setMinute(closestMinutes)}>
            <Crosshair size={12} /> Closest approach
          </button>
        </div>
        <input
          id="orbit-time"
          type="range"
          min="0"
          max={prediction.horizonHours * 60}
          step="1"
          value={minute}
          onChange={(event) => setMinute(Number(event.target.value))}
        />
        <div className="range-ends"><span>T + 0 min</span><span>T + {prediction.horizonHours} hr</span></div>
      </div>
      {stateA && stateB && separationKm !== null && (
        <div className="position-inspector">
          <div className="position-title"><Crosshair size={13} /> POSITION INSPECTOR <span>· TEME · km</span></div>
          <div className="position-columns">
            <PositionReadout name={prediction.objectA.name} state={stateA} color="cyan" />
            <div className="position-separation"><span>SEPARATION</span><b>{formatCoordinate(separationKm)} km</b></div>
            <PositionReadout name={prediction.objectB.name} state={stateB} color="violet" />
          </div>
        </div>
      )}
    </div>
  );
}

function PositionReadout({
  name,
  state,
  color,
}: {
  name: string;
  state: TrackSample;
  color: "cyan" | "violet";
}) {
  return (
    <div className="position-readout">
      <b><i className={`legend-dot ${color}`} />{name}</b>
      <span>X <strong>{formatCoordinate(state.x)}</strong></span>
      <span>Y <strong>{formatCoordinate(state.y)}</strong></span>
      <span>Z <strong>{formatCoordinate(state.z)}</strong></span>
    </div>
  );
}
