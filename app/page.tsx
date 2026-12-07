"use client";

import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  ChevronDown,
  CircleHelp,
  Crosshair,
  Database,
  Download,
  Gauge,
  Globe2,
  History,
  Layers3,
  Orbit,
  Radar,
  RefreshCw,
  Satellite,
  Search,
  Settings2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Target,
  Timer,
  Waypoints,
  FileText,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Orbit3DView from "@/app/components/orbit-3d-view";
import type { DistanceSample, PairPrediction } from "@/lib/prediction";

type CatalogItem = {
  name: string;
  catalogNumber: string;
  epoch: string;
  line1: string;
  line2: string;
};

type CatalogResponse = {
  objects: CatalogItem[];
  count: number;
  latestEpoch: string;
};

type ViewName = "Dashboard" | "Satellites" | "Tracking" | "Alerts" | "History" | "Model & XAI" | "Settings";

const navigation: { name: ViewName; icon: typeof Activity; section: string }[] = [
  { name: "Dashboard", icon: Gauge, section: "MISSION CONTROL" },
  { name: "Satellites", icon: Satellite, section: "MISSION CONTROL" },
  { name: "Tracking", icon: Crosshair, section: "MISSION CONTROL" },
  { name: "Alerts", icon: Bell, section: "MISSION CONTROL" },
  { name: "History", icon: History, section: "MISSION CONTROL" },
  { name: "Model & XAI", icon: Sparkles, section: "ANALYSIS" },
  { name: "Settings", icon: Settings2, section: "ANALYSIS" },
];

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const HISTORY_STORAGE_KEY = "orbitguard.analysis-history.v1";
const MAX_HISTORY_RUNS = 20;

type HistoryRun = Omit<PairPrediction, "trackA" | "trackB"> & {
  id: string;
  createdAt: string;
};

function formatDistance(distance: number): string {
  if (distance < 1) return `${numberFormat.format(distance * 1000)} m`;
  return `${numberFormat.format(distance)} km`;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
}

function objectKind(name: string): string {
  return /DEB|DEBRIS|FRAGMENT|R\/B|ROCKET BODY/i.test(name)
    ? "Debris-like name"
    : "Catalog object";
}

function riskClass(level: string): string {
  return `risk-${level.toLowerCase()}`;
}

function DistanceChart({
  prediction,
}: {
  prediction: PairPrediction | null;
}) {
  if (!prediction) {
    return <div className="chart-empty">Run a pair analysis to plot predicted separation.</div>;
  }

  const chartData = prediction.samples.map((sample) => ({
    hour: Number((sample.minutes / 60).toFixed(1)),
    distance: Number(sample.distanceKm.toFixed(2)),
  }));
  const closestHour = prediction.minutesToClosestApproach / 60;

  return (
    <div className="distance-chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={chartData} margin={{ top: 14, right: 12, bottom: 4, left: 2 }}>
          <CartesianGrid stroke="#1b2b3c" strokeDasharray="3 5" vertical={false} />
          <XAxis
            dataKey="hour"
            tick={{ fill: "#8294a8", fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: "#2b3b4c" }}
            tickFormatter={(value: number) => `${value}h`}
          />
          <YAxis
            width={53}
            tick={{ fill: "#8294a8", fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value: number) => `${value} km`}
          />
          <Tooltip
            contentStyle={{ background: "#111e2c", border: "1px solid #29394b", borderRadius: 10 }}
            labelStyle={{ color: "#b8c5d3" }}
            formatter={(value) => [`${numberFormat.format(Number(value))} km`, "Separation"]}
            labelFormatter={(value) => `T + ${value} hours`}
          />
          <ReferenceLine x={closestHour} stroke="#f59e0b" strokeDasharray="4 4" />
          <Line
            type="monotone"
            dataKey="distance"
            stroke="#3ed2d3"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: "#3ed2d3", stroke: "#0d1824", strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function makeHistoryRun(prediction: PairPrediction): HistoryRun {
  const { trackA, trackB, ...summary } = prediction;
  return {
    ...summary,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
}

function isHistoryRun(value: unknown): value is HistoryRun {
  if (!value || typeof value !== "object") return false;
  const run = value as Record<string, unknown>;
  const isObjectIdentity = (candidate: unknown) =>
    !!candidate &&
    typeof candidate === "object" &&
    typeof (candidate as Record<string, unknown>).name === "string" &&
    typeof (candidate as Record<string, unknown>).catalogNumber === "string" &&
    typeof (candidate as Record<string, unknown>).epoch === "string";

  return (
    typeof run.id === "string" &&
    typeof run.createdAt === "string" &&
    isObjectIdentity(run.objectA) &&
    isObjectIdentity(run.objectB) &&
    typeof run.startTime === "string" &&
    typeof run.horizonHours === "number" &&
    typeof run.screeningRadiusKm === "number" &&
    typeof run.closestApproachTime === "string" &&
    typeof run.minutesToClosestApproach === "number" &&
    typeof run.missDistanceKm === "number" &&
    typeof run.relativeSpeedKmS === "number" &&
    Array.isArray(run.samples) &&
    run.samples.every(
      (sample: unknown) =>
        !!sample &&
        typeof sample === "object" &&
        typeof (sample as Record<string, unknown>).minutes === "number" &&
        typeof (sample as Record<string, unknown>).distanceKm === "number",
    )
  );
}

function downloadRunCsv(run: HistoryRun) {
  const escape = (value: string | number) =>
    `"${String(value).replace(/"/g, '""')}"`;
  const rows = [
    [
      "run_id",
      "analysis_utc",
      "object_a",
      "object_a_norad",
      "object_b",
      "object_b_norad",
      "horizon_hours",
      "screening_radius_km",
      "closest_approach_utc",
      "minimum_separation_km",
      "relative_speed_km_s",
      "screening_status",
      "sample_offset_minutes",
      "sample_time_utc",
      "sample_separation_km",
    ].map(escape).join(","),
    ...run.samples.map((sample: DistanceSample) =>
      [
        run.id,
        run.createdAt,
        run.objectA.name,
        run.objectA.catalogNumber,
        run.objectB.name,
        run.objectB.catalogNumber,
        run.horizonHours,
        run.screeningRadiusKm,
        run.closestApproachTime,
        run.missDistanceKm,
        run.relativeSpeedKmS,
        run.riskLevel,
        sample.minutes,
        new Date(Date.parse(run.startTime) + sample.minutes * 60_000).toISOString(),
        sample.distanceKm,
      ]
        .map(escape)
        .join(","),
    ),
  ];
  const blob = new Blob([rows.join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `orbitguard-${run.objectA.catalogNumber}-${run.objectB.catalogNumber}-${run.createdAt.slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function HistoryComparisonChart({ runs }: { runs: HistoryRun[] }) {
  if (runs.length !== 2) {
    return (
      <div className="chart-empty">
        Select two saved runs below to compare their separation profiles.
      </div>
    );
  }

  const [first, second] = runs;
  const firstByMinute = new Map(first.samples.map((sample) => [sample.minutes, sample.distanceKm]));
  const secondByMinute = new Map(second.samples.map((sample) => [sample.minutes, sample.distanceKm]));
  const minutes = Array.from(
    new Set([...firstByMinute.keys(), ...secondByMinute.keys()]),
  ).sort((a, b) => a - b);
  const data = minutes.map((minute) => ({
    hour: Number((minute / 60).toFixed(1)),
    firstDistance: firstByMinute.get(minute),
    secondDistance: secondByMinute.get(minute),
  }));

  return (
    <div className="distance-chart history-chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 14, right: 12, bottom: 4, left: 2 }}>
          <CartesianGrid stroke="#1b2b3c" strokeDasharray="3 5" vertical={false} />
          <XAxis
            dataKey="hour"
            tick={{ fill: "#8294a8", fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: "#2b3b4c" }}
            tickFormatter={(value: number) => `${value}h`}
          />
          <YAxis
            width={53}
            tick={{ fill: "#8294a8", fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(value: number) => `${value} km`}
          />
          <Tooltip
            contentStyle={{ background: "#111e2c", border: "1px solid #29394b", borderRadius: 10 }}
            labelStyle={{ color: "#b8c5d3" }}
            formatter={(value) => [`${numberFormat.format(Number(value))} km`, "Separation"]}
            labelFormatter={(value) => `T + ${value} hours`}
          />
          <Line type="monotone" dataKey="firstDistance" name={`${first.objectA.name} / ${first.objectB.name}`} stroke="#45d0d2" strokeWidth={2} dot={false} connectNulls />
          <Line type="monotone" dataKey="secondDistance" name={`${second.objectA.name} / ${second.objectB.name}`} stroke="#a68aff" strokeWidth={2} dot={false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function PairControls({
  objects,
  selectedA,
  selectedB,
  horizon,
  radius,
  loading,
  onSelectA,
  onSelectB,
  onHorizon,
  onRadius,
  onAnalyze,
}: {
  objects: CatalogItem[];
  selectedA: string;
  selectedB: string;
  horizon: number;
  radius: number;
  loading: boolean;
  onSelectA: (value: string) => void;
  onSelectB: (value: string) => void;
  onHorizon: (value: number) => void;
  onRadius: (value: number) => void;
  onAnalyze: () => void;
}) {
  return (
    <div className="pair-controls">
      <label className="field-label" htmlFor="object-a">OBJECT A</label>
      <div className="select-wrap">
        <Satellite size={15} />
        <select id="object-a" value={selectedA} onChange={(event) => onSelectA(event.target.value)}>
          {objects.map((object) => (
            <option key={object.catalogNumber} value={object.catalogNumber}>
              {object.name} · {object.catalogNumber}
            </option>
          ))}
        </select>
        <ChevronDown size={15} />
      </div>
      <label className="field-label" htmlFor="object-b">OBJECT B</label>
      <div className="select-wrap">
        <Satellite size={15} />
        <select id="object-b" value={selectedB} onChange={(event) => onSelectB(event.target.value)}>
          {objects.map((object) => (
            <option key={object.catalogNumber} value={object.catalogNumber} disabled={object.catalogNumber === selectedA}>
              {object.name} · {object.catalogNumber}
            </option>
          ))}
        </select>
        <ChevronDown size={15} />
      </div>
      <div className="control-row">
        <label className="field-label" htmlFor="horizon">FORECAST WINDOW</label>
        <select id="horizon" className="compact-select" value={horizon} onChange={(event) => onHorizon(Number(event.target.value))}>
          {[24, 48, 72].map((hours) => <option key={hours} value={hours}>{hours} hours</option>)}
        </select>
      </div>
      <div className="control-row radius-row">
        <label className="field-label" htmlFor="radius">SCREENING RADIUS <b>{radius} km</b></label>
        <input
          id="radius"
          type="range"
          min="1"
          max="100"
          value={radius}
          onChange={(event) => onRadius(Number(event.target.value))}
        />
        <div className="range-ends"><span>1 km</span><span>100 km</span></div>
      </div>
      <button className="primary-button analyze-button" onClick={onAnalyze} disabled={loading || !objects.length || selectedA === selectedB}>
        {loading ? <RefreshCw size={16} className="spin" /> : <Radar size={16} />}
        {loading ? "PROPAGATING TLES…" : "RUN PAIR ANALYSIS"}
      </button>
      <p className="control-footnote"><CircleHelp size={13} /> Estimates begin at the later TLE epoch.</p>
    </div>
  );
}

export default function Home() {
  const [activeView, setActiveView] = useState<ViewName>("Dashboard");
  const [objects, setObjects] = useState<CatalogItem[]>([]);
  const [latestEpoch, setLatestEpoch] = useState("");
  const [selectedA, setSelectedA] = useState("");
  const [selectedB, setSelectedB] = useState("");
  const [horizon, setHorizon] = useState(24);
  const [radius, setRadius] = useState(10);
  const [prediction, setPrediction] = useState<PairPrediction | null>(null);
  const [history, setHistory] = useState<HistoryRun[]>([]);
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<string[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [loadingObjects, setLoadingObjects] = useState(true);
  const [apiOnline, setApiOnline] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [clock, setClock] = useState<Date | null>(null);
  const lastAutomaticRequest = useRef("");
  const historyRef = useRef(history);
  historyRef.current = history;
  const latestAnalysisParams = useRef({
    selectedA,
    selectedB,
    horizon,
    radius,
  });
  latestAnalysisParams.current = { selectedA, selectedB, horizon, radius };

  const runAnalysis = useCallback(async (a = selectedA, b = selectedB) => {
    if (!a || !b || a === b) return;
    const requestParams = { selectedA: a, selectedB: b, horizon, radius };
    lastAutomaticRequest.current = `${a}:${b}:${horizon}:${radius}`;
    setAnalyzing(true);
    setError("");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          objectA: a,
          objectB: b,
          horizonHours: horizon,
          screeningRadiusKm: radius,
        }),
      });
      setApiOnline(true);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Analysis request failed.");
      const current = latestAnalysisParams.current;
      if (
        current.selectedA === requestParams.selectedA &&
        current.selectedB === requestParams.selectedB &&
        current.horizon === requestParams.horizon &&
        current.radius === requestParams.radius
      ) {
        const completedPrediction = result as PairPrediction;
        setPrediction(completedPrediction);
        const historyRun = makeHistoryRun(completedPrediction);
        const updatedHistory = [historyRun, ...historyRef.current].slice(0, MAX_HISTORY_RUNS);
        historyRef.current = updatedHistory;
        setHistory(updatedHistory);
        try {
          window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updatedHistory));
          setHistoryError("");
        } catch {
          setHistoryError("This run is available for this session, but browser storage could not save it.");
        }
      }
    } catch (reason) {
      const current = latestAnalysisParams.current;
      if (
        current.selectedA === requestParams.selectedA &&
        current.selectedB === requestParams.selectedB &&
        current.horizon === requestParams.horizon &&
        current.radius === requestParams.radius
      ) {
        if (reason instanceof TypeError) setApiOnline(false);
        setError(reason instanceof Error ? reason.message : "The analysis could not be completed.");
        setPrediction(null);
      }
    } finally {
      setAnalyzing(false);
    }
  }, [horizon, radius, selectedA, selectedB]);

  useEffect(() => {
    let active = true;
    setClock(new Date());
    fetch("/api/objects")
      .then(async (response) => {
        if (!response.ok) throw new Error("The TLE catalog could not be loaded.");
        return (await response.json()) as CatalogResponse;
      })
      .then((catalog) => {
        if (!active) return;
        setApiOnline(true);
        setObjects(catalog.objects);
        setLatestEpoch(catalog.latestEpoch);
        if (catalog.objects.length > 1) {
          setSelectedA(catalog.objects[0].catalogNumber);
          setSelectedB(catalog.objects[1].catalogNumber);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setApiOnline(false);
          setError(reason instanceof Error ? reason.message : "Catalog load failed.");
        }
      })
      .finally(() => {
        if (active) setLoadingObjects(false);
      });
    const clockTimer = window.setInterval(() => setClock(new Date()), 30_000);
    return () => {
      active = false;
      window.clearInterval(clockTimer);
    };
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!saved) return;
      const parsed: unknown = JSON.parse(saved);
      if (!Array.isArray(parsed) || !parsed.every(isHistoryRun)) {
        throw new Error("Saved analysis history has an invalid format.");
      }
      const loaded = parsed.slice(0, MAX_HISTORY_RUNS);
      historyRef.current = loaded;
      setHistory(loaded);
    } catch (reason) {
      setHistoryError(
        reason instanceof Error
          ? reason.message
          : "Saved analysis history could not be loaded.",
      );
    }
  }, []);

  useEffect(() => {
    const requestKey = `${selectedA}:${selectedB}:${horizon}:${radius}`;
    if (
      (activeView === "Dashboard" || activeView === "Tracking") &&
      !loadingObjects &&
      selectedA &&
      selectedB &&
      !prediction &&
      !analyzing &&
      lastAutomaticRequest.current !== requestKey
    ) {
      lastAutomaticRequest.current = requestKey;
      void runAnalysis();
    }
  }, [activeView, analyzing, loadingObjects, prediction, runAnalysis, selectedA, selectedB]);

  const filteredObjects = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return objects;
    return objects.filter((object) =>
      object.name.toLowerCase().includes(query) || object.catalogNumber.includes(query),
    );
  }, [objects, search]);

  const snapshotAgeDays = latestEpoch && clock
    ? Math.max(0, Math.floor((clock.getTime() - Date.parse(latestEpoch)) / 86_400_000))
    : null;
  const activeAlerts = prediction && prediction.missDistanceKm <= radius ? 1 : 0;
  const activeObjectName = (catalogNumber: string) =>
    objects.find((object) => object.catalogNumber === catalogNumber)?.name ?? "—";

  const handleSelectA = (value: string) => {
    lastAutomaticRequest.current = "";
    setSelectedA(value);
    if (value === selectedB) {
      setSelectedB(objects.find((object) => object.catalogNumber !== value)?.catalogNumber ?? "");
    }
    setPrediction(null);
    setError("");
  };
  const handleSelectB = (value: string) => {
    lastAutomaticRequest.current = "";
    setSelectedB(value);
    setPrediction(null);
    setError("");
  };
  const handleHorizon = (value: number) => {
    lastAutomaticRequest.current = "";
    setHorizon(value);
    setPrediction(null);
    setError("");
  };
  const handleRadius = (value: number) => {
    lastAutomaticRequest.current = "";
    setRadius(value);
    setPrediction(null);
    setError("");
  };
  const openHistoryRun = (run: HistoryRun) => {
    lastAutomaticRequest.current = "";
    setSelectedA(run.objectA.catalogNumber);
    setSelectedB(run.objectB.catalogNumber);
    setHorizon(run.horizonHours);
    setRadius(run.screeningRadiusKm);
    setPrediction(null);
    setError("");
    setActiveView("Tracking");
  };
  const deleteHistoryRun = (id: string) => {
    const updated = historyRef.current.filter((run) => run.id !== id);
    historyRef.current = updated;
    setHistory(updated);
    setSelectedHistoryIds((ids) => ids.filter((selectedId) => selectedId !== id));
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
      setHistoryError("");
    } catch {
      setHistoryError("Browser storage could not update the saved history.");
    }
  };
  const clearHistory = () => {
    historyRef.current = [];
    setHistory([]);
    setSelectedHistoryIds([]);
    try {
      window.localStorage.removeItem(HISTORY_STORAGE_KEY);
      setHistoryError("");
    } catch {
      setHistoryError("Browser storage could not clear the saved history.");
    }
  };
  const toggleHistorySelection = (id: string) => {
    setSelectedHistoryIds((current) => {
      if (current.includes(id)) return current.filter((selectedId) => selectedId !== id);
      if (current.length < 2) return [...current, id];
      return [current[1], id];
    });
  };
  const exportCurrentRun = () => {
    if (prediction) downloadRunCsv(makeHistoryRun(prediction));
  };
  const selectedHistory = history.filter((run) => selectedHistoryIds.includes(run.id));

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Orbit size={22} strokeWidth={1.7} /></div>
          <div><strong>ORBIT<span>GUARD</span></strong><small>SPACE DEBRIS OPERATIONS</small></div>
        </div>
        <div className="sidebar-label">OPERATIONS</div>
        <nav className="nav-list" aria-label="Main navigation">
          {navigation.map((item, index) => {
            const Icon = item.icon;
            const showSection = index === 0 || item.section !== navigation[index - 1].section;
            return (
              <div key={item.name}>
                {showSection && <div className="nav-section">{item.section}</div>}
                <button className={`nav-item ${activeView === item.name ? "active" : ""}`} onClick={() => setActiveView(item.name)}>
                  <Icon size={17} strokeWidth={1.8} />
                  <span>{item.name}</span>
                  {item.name === "Alerts" && activeAlerts > 0 && <b className="nav-count">{activeAlerts}</b>}
                </button>
              </div>
            );
          })}
        </nav>

        <section className="side-config">
          <div className="section-title"><SlidersHorizontal size={13} /> LIVE SCAN CONFIG</div>
          <div className="side-setting"><span>Screening radius</span><strong>{radius} km</strong></div>
          <div className="side-setting"><span>Forecast horizon</span><strong>{horizon} hr</strong></div>
          <div className="sidebar-progress"><span style={{ width: `${radius}%` }} /></div>
        </section>

        <div className="sidebar-bottom">
          <div className="online-row"><span className={apiOnline ? "online-light" : "offline-light"} /> {loadingObjects ? "Connecting to API" : apiOnline ? "API & catalog ready" : "API offline"}</div>
          <p>Source: supplied TLE snapshot</p>
          <div className="sidebar-foot">ORBITGUARD · ACADEMIC PROTOTYPE</div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb"><span>MISSION CONTROL</span><b>/</b>{activeView.toUpperCase()}</div>
          <div className="topbar-right">
            <span className="snapshot-pill"><span /> SNAPSHOT MODE</span>
            <span className="utc-clock">{clock ? clock.toLocaleString(undefined, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }) : "--:--"} UTC</span>
            <div className="avatar">OG</div>
          </div>
        </header>

        <div className="content">
          <div className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> ORBITAL SAFETY · OPERATIONS CENTER</div>
              <h1>{activeView === "Dashboard" ? "Mission Dashboard" : activeView}</h1>
              <p className="page-subtitle">
                Track catalog objects, inspect orbital paths, and estimate pairwise close approaches.
              </p>
            </div>
            <div className="session-chip"><span className={apiOnline ? "online-light" : "offline-light"} /> {loadingObjects ? "CONNECTING…" : apiOnline ? "SYSTEM ONLINE" : "API OFFLINE"} <span className="chip-divider" /> {objects.length.toLocaleString()} OBJECTS</div>
          </div>

          {(snapshotAgeDays !== null && snapshotAgeDays > 14) && (
            <div className="notice-banner">
              <AlertTriangle size={17} />
              <p><strong>Historical dataset:</strong> latest TLE epoch is {snapshotAgeDays} days old ({formatDate(latestEpoch)}). Estimates are educational only and must not be used for real collision avoidance.</p>
              <span>DATA QUALITY NOTICE</span>
            </div>
          )}
          {error && <div className="error-banner" role="alert"><AlertTriangle size={16} />{error}</div>}
          {historyError && <div className="error-banner" role="status"><AlertTriangle size={16} />{historyError}</div>}
          {(activeView === "Dashboard" || activeView === "Tracking") && (
            <div className="export-toolbar">
              <span><History size={13} /> {history.length} saved runs · stored in this browser</span>
              <div>
                <button className="secondary-button" onClick={exportCurrentRun} disabled={!prediction}>
                  <Download size={14} /> Export CSV
                </button>
                <button className="secondary-button" onClick={() => window.print()} disabled={!prediction}>
                  <FileText size={14} /> Print / Save PDF
                </button>
              </div>
            </div>
          )}

          {activeView === "Dashboard" && (
            <>
              <div className="metric-grid">
                <MetricCard icon={<Activity size={17} />} label="SYSTEM STATUS" value={loadingObjects ? "CONNECTING" : apiOnline ? "ONLINE" : "OFFLINE"} detail="Orbital analysis API" variant={apiOnline ? "green" : "amber"} />
                <MetricCard icon={<Database size={17} />} label="CATALOG OBJECTS" value={objects.length.toLocaleString()} detail="Valid TLE records loaded" />
                <MetricCard icon={<AlertTriangle size={17} />} label="SCREENING ALERTS" value={String(activeAlerts).padStart(2, "0")} detail={activeAlerts ? "Pair inside screening radius" : "This analysis session"} variant={activeAlerts ? "amber" : ""} />
                <MetricCard icon={<Timer size={17} />} label="TLE SNAPSHOT AGE" value={snapshotAgeDays === null ? "—" : `${snapshotAgeDays} d`} detail={latestEpoch ? `Epoch ${new Date(latestEpoch).toISOString().slice(0, 10)}` : "Loading source epoch"} variant="cyan" />
              </div>
              <div className="dashboard-grid">
                <section className="panel orbital-panel">
                  <PanelHeading icon={<Globe2 size={17} />} title="Interactive 3D Orbit View" subtitle="SGP4 paths · drag to rotate, scroll to zoom" badge="TEME · km" />
                  <Orbit3DView prediction={prediction} />
                  <div className="panel-footnote"><span><Waypoints size={13} /> {prediction ? `${prediction.horizonHours}h pair propagation` : "Preparing selected pair"} </span><span>Not a live ephemeris feed</span></div>
                </section>
                <section className="panel monitor-panel">
                  <PanelHeading icon={<Radar size={17} />} title="Conjunction Monitor" subtitle="Analyze two objects from the supplied catalog" />
                  <PairControls
                    objects={objects}
                    selectedA={selectedA}
                    selectedB={selectedB}
                    horizon={horizon}
                    radius={radius}
                    loading={analyzing || loadingObjects}
                    onSelectA={handleSelectA}
                    onSelectB={handleSelectB}
                    onHorizon={handleHorizon}
                    onRadius={handleRadius}
                    onAnalyze={() => void runAnalysis()}
                  />
                </section>
              </div>
              <div className="dashboard-grid lower-grid">
                <section className="panel chart-panel">
                  <PanelHeading icon={<Activity size={17} />} title="Closest Approach Profile" subtitle="Predicted 3D separation through the selected forecast window" />
                  <DistanceChart prediction={prediction} />
                  <div className="chart-meta">
                    <span><i className="legend-line" /> Predicted separation</span>
                    <span>Threshold <b>{radius} km</b></span>
                    <span className={prediction ? riskClass(prediction.riskLevel) : ""}>{prediction ? `${prediction.riskLevel.toUpperCase()} SCREEN` : "NO ANALYSIS"}</span>
                  </div>
                </section>
                <section className="panel summary-panel">
                  <PanelHeading icon={<Target size={17} />} title="Pair Summary" subtitle="Minimum estimated separation in forecast window" />
                  {prediction ? (
                    <>
                      <div className="summary-distance">{formatDistance(prediction.missDistanceKm)}<span>minimum miss distance</span></div>
                      <div className="summary-pair">
                        <div><span className="pair-dot cyan" /><span><b>{prediction.objectA.name}</b><small>NORAD {prediction.objectA.catalogNumber}</small></span></div>
                        <span className="pair-separator">↔</span>
                        <div><span className="pair-dot violet" /><span><b>{prediction.objectB.name}</b><small>NORAD {prediction.objectB.catalogNumber}</small></span></div>
                      </div>
                      <div className="summary-row"><span>Closest approach</span><b>{formatDate(prediction.closestApproachTime)}</b></div>
                      <div className="summary-row"><span>Relative speed</span><b>{numberFormat.format(prediction.relativeSpeedKmS)} km/s</b></div>
                      <div className="summary-row"><span>Screening status</span><b className={riskClass(prediction.riskLevel)}>{prediction.riskLevel}</b></div>
                    </>
                  ) : <div className="chart-empty">{analyzing ? "Propagating selected TLEs…" : "Select two objects to generate a pair summary."}</div>}
                </section>
              </div>
            </>
          )}

          {activeView === "Satellites" && (
            <section className="panel catalog-panel">
              <div className="catalog-heading">
                <PanelHeading icon={<Layers3 size={17} />} title="TLE Object Catalog" subtitle={`${objects.length.toLocaleString()} usable records parsed from the supplied dataset`} />
                <label className="search-box"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or NORAD ID" /></label>
              </div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>OBJECT</th><th>NORAD ID</th><th>CLASSIFICATION</th><th>TLE EPOCH (UTC)</th><th>USE IN ANALYSIS</th></tr></thead>
                  <tbody>
                    {filteredObjects.slice(0, 250).map((object) => (
                      <tr key={object.catalogNumber}>
                        <td><span className="table-sat"><Satellite size={15} />{object.name}</span></td>
                        <td className="mono">{object.catalogNumber}</td>
                        <td><span className={`kind-chip ${objectKind(object.name).startsWith("Debris") ? "debris-kind" : ""}`}>{objectKind(object.name)}</span></td>
                        <td className="table-date">{new Date(object.epoch).toISOString().replace("T", " ").slice(0, 16)}</td>
                        <td><button className="table-select" onClick={() => { handleSelectA(object.catalogNumber); setActiveView("Tracking"); }}>SELECT PAIR <ArrowUpRight size={13} /></button></td>
                      </tr>
                    ))}
                    {!filteredObjects.length && <tr><td colSpan={5} className="no-results">No catalog objects match that search.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="table-footer">Showing {Math.min(filteredObjects.length, 250).toLocaleString()} of {filteredObjects.length.toLocaleString()} matching objects · debris label is name-based only</div>
            </section>
          )}

          {activeView === "Tracking" && (
            <>
              <div className="tracking-grid">
                <section className="panel monitor-panel">
                  <PanelHeading icon={<Crosshair size={17} />} title="Pairwise Tracking" subtitle="Choose a pair and forecast window" />
                  <PairControls
                    objects={objects}
                    selectedA={selectedA}
                    selectedB={selectedB}
                    horizon={horizon}
                    radius={radius}
                    loading={analyzing || loadingObjects}
                    onSelectA={handleSelectA}
                    onSelectB={handleSelectB}
                    onHorizon={handleHorizon}
                    onRadius={handleRadius}
                    onAnalyze={() => void runAnalysis()}
                  />
                </section>
                <section className="panel orbital-panel tracking-orbit">
                  <PanelHeading icon={<Globe2 size={17} />} title="Interactive 3D Orbit View" subtitle="Propagated positions · scrub the forecast time" badge="TEME · km" />
                  <Orbit3DView prediction={prediction} />
                </section>
              </div>
              <section className="panel chart-panel tracking-chart">
                <PanelHeading icon={<Activity size={17} />} title="Separation Over Time" subtitle="Distance between propagated object positions" />
                <DistanceChart prediction={prediction} />
                {prediction && <div className="tracking-result"><span className={`risk-tag ${riskClass(prediction.riskLevel)}`}>{prediction.riskLevel.toUpperCase()}</span><strong>{formatDistance(prediction.missDistanceKm)}</strong><span>minimum separation at {formatDate(prediction.closestApproachTime)}</span></div>}
              </section>
            </>
          )}

          {activeView === "Alerts" && (
            <section className="panel alerts-panel">
              <PanelHeading icon={<Bell size={17} />} title="Analysis Alerts" subtitle="Screening events created by your pair analyses" />
              {prediction && prediction.missDistanceKm <= radius ? (
                <div className="alert-event">
                  <div className={`alert-icon ${prediction.riskLevel === "High" ? "alert-high" : ""}`}><AlertTriangle size={19} /></div>
                  <div className="alert-event-body">
                    <div className="alert-event-top"><span className={`risk-tag ${riskClass(prediction.riskLevel)}`}>{prediction.riskLevel.toUpperCase()} SCREEN</span><span>{formatDate(prediction.closestApproachTime)}</span></div>
                    <h3>Close approach within the configured {radius} km screening radius</h3>
                    <p>{prediction.objectA.name} and {prediction.objectB.name} have an estimated miss distance of {formatDistance(prediction.missDistanceKm)} at the closest sampled minute.</p>
                    <button className="text-button" onClick={() => setActiveView("Tracking")}>Open pair tracking <ArrowUpRight size={14} /></button>
                  </div>
                </div>
              ) : (
                <div className="empty-alerts">
                  <div className="empty-icon"><Shield size={23} /></div>
                  <h3>No screening events</h3>
                  <p>{prediction ? `The selected pair's estimated minimum separation is ${formatDistance(prediction.missDistanceKm)}, outside the ${radius} km screening radius.` : "Run a pair analysis to generate a screening result."}</p>
                  <button className="secondary-button" onClick={() => setActiveView("Tracking")}>Open pair analysis <ArrowUpRight size={14} /></button>
                </div>
              )}
              <div className="notice-banner compact-notice"><AlertTriangle size={15} /><p>Screening events are geometric thresholds, not collision probabilities or validated warnings.</p></div>
            </section>
          )}

          {activeView === "History" && (
            <section className="panel history-panel">
              <div className="history-heading">
                <PanelHeading icon={<History size={17} />} title="Analysis History" subtitle={`${history.length} most recent runs saved in this browser`} />
                <button className="secondary-button" onClick={clearHistory} disabled={!history.length}>
                  Clear history
                </button>
              </div>
              <div className="history-compare">
                <div className="history-compare-heading">
                  <div><h3>Compare separation profiles</h3><p>Select two runs to overlay their distance curves.</p></div>
                  <span>{selectedHistory.length}/2 selected</span>
                </div>
                <HistoryComparisonChart runs={selectedHistory} />
                {selectedHistory.length === 2 && (
                  <div className="history-compare-legend">
                    {selectedHistory.map((run, index) => (
                      <span key={run.id}><i className={`legend-line ${index === 1 ? "violet-line" : ""}`} />{run.objectA.name} / {run.objectB.name}</span>
                    ))}
                  </div>
                )}
              </div>
              {history.length ? (
                <div className="history-table-wrap">
                  <table className="history-table">
                    <thead><tr><th>COMPARE</th><th>RUN (UTC)</th><th>OBJECT PAIR</th><th>WINDOW</th><th>CLOSEST APPROACH</th><th>MIN SEPARATION</th><th>SCREEN</th><th>ACTIONS</th></tr></thead>
                    <tbody>
                      {history.map((run) => (
                        <tr key={run.id}>
                          <td><input aria-label={`Select run ${run.id} to compare`} type="checkbox" checked={selectedHistoryIds.includes(run.id)} onChange={() => toggleHistorySelection(run.id)} /></td>
                          <td className="table-date">{formatDate(run.createdAt)}</td>
                          <td><b>{run.objectA.name}</b><span className="history-pair-divider"> ↔ </span><b>{run.objectB.name}</b><small className="history-norad">NORAD {run.objectA.catalogNumber} / {run.objectB.catalogNumber}</small></td>
                          <td>{run.horizonHours} h</td>
                          <td className="table-date">{formatDate(run.closestApproachTime)}</td>
                          <td className="mono">{formatDistance(run.missDistanceKm)}</td>
                          <td><span className={riskClass(run.riskLevel)}>{run.riskLevel}</span></td>
                          <td className="history-actions">
                            <button className="table-select" onClick={() => openHistoryRun(run)}>Re-run</button>
                            <button className="icon-button" aria-label="Export this run as CSV" onClick={() => downloadRunCsv(run)}><Download size={14} /></button>
                            <button className="icon-button danger-icon" aria-label="Delete saved run" onClick={() => deleteHistoryRun(run.id)}>×</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-alerts history-empty"><div className="empty-icon"><History size={23} /></div><h3>No saved analyses yet</h3><p>Run a pair analysis. Each completed run will be saved here in this browser.</p><button className="secondary-button" onClick={() => setActiveView("Dashboard")}>Go to dashboard <ArrowUpRight size={14} /></button></div>
              )}
              <div className="table-footer">History is browser-local and limited to the latest {MAX_HISTORY_RUNS} runs. It is not shared across browsers or devices.</div>
            </section>
          )}

          {activeView === "Model & XAI" && (
            <div className="model-layout">
              <section className="panel model-intro">
                <PanelHeading icon={<Sparkles size={17} />} title="Model & Explainability" subtitle="What this prototype computes—and what it does not" />
                <div className="model-callout"><div className="model-orbit-icon"><Orbit size={20} /></div><div><strong>Deterministic orbital propagation</strong><p>Each TLE is propagated with SGP4. The pair is compared at one-minute intervals from the later of the two TLE epochs through the selected horizon.</p></div></div>
                <div className="model-steps">
                  <ModelStep number="01" title="Two-line elements" text="The catalog supplies mean orbital elements and each object's reference epoch." />
                  <ModelStep number="02" title="SGP4 propagation" text="The server computes both objects' positions in the TEME inertial frame at each time sample." />
                  <ModelStep number="03" title="Closest sampled approach" text="The Euclidean distance between position vectors is evaluated; the minimum sampled separation is reported." />
                  <ModelStep number="04" title="Threshold screening" text="A configurable distance threshold produces High / Elevated / Watch / Low labels. This is not a probability-of-collision model." />
                </div>
              </section>
              <section className="panel explain-panel">
                <PanelHeading icon={<CircleHelp size={17} />} title="Interpretation" subtitle="Limitations to keep in mind" />
                <ul className="explain-list">
                  <li><b>Dataset age</b><span>Catalog records are a static snapshot. Uncertainty grows as TLEs age; this supplied snapshot is not a live feed.</span></li>
                  <li><b>Object identity</b><span>The input contains cataloged objects, not a verified debris-only catalog. Any debris-like label is inferred from its name.</span></li>
                  <li><b>No covariance or object dimensions</b><span>Probability-of-collision estimates are unavailable until compatible state covariance and object-size data are supplied.</span></li>
                  <li><b>Screening result</b><span>One-minute sampling can miss brief minima. Treat results as an educational screening aid only.</span></li>
                </ul>
                <div className="model-stat"><span>PROPAGATOR</span><strong>SGP4 · satellite.js</strong><span>POSITION FRAME</span><strong>TEME · km</strong><span>TIME STEP</span><strong>1 minute</strong><span>HORIZON</span><strong>24 / 48 / 72 hours</strong><span>MACHINE LEARNING</span><strong>Not enabled · no labels</strong></div>
              </section>
            </div>
          )}

          {activeView === "Settings" && (
            <section className="panel settings-panel">
              <PanelHeading icon={<Settings2 size={17} />} title="Analysis Settings" subtitle="Adjust the pairwise screening configuration" />
              <div className="settings-content">
                <div className="setting-card"><div className="setting-icon"><Crosshair size={18} /></div><div className="setting-copy"><h3>Screening radius</h3><p>Distance used to flag a pair for review. It is not a collision-probability threshold.</p><div className="setting-controls"><input type="range" min="1" max="100" value={radius} onChange={(event) => handleRadius(Number(event.target.value))} /><b>{radius} km</b></div></div></div>
                <div className="setting-card"><div className="setting-icon"><Timer size={18} /></div><div className="setting-copy"><h3>Forecast window</h3><p>Propagation duration starting at the later epoch of the selected TLE pair.</p><div className="horizon-pills">{[24, 48, 72].map((hours) => <button key={hours} className={horizon === hours ? "selected" : ""} onClick={() => handleHorizon(hours)}>{hours} hours</button>)}</div></div></div>
                <div className="settings-source"><Crosshair size={17} /><div><strong>Current pair</strong><span>{activeObjectName(selectedA)} · NORAD {selectedA || "—"} ↔ {activeObjectName(selectedB)} · NORAD {selectedB || "—"}</span></div></div>
                <div className="settings-source"><Database size={17} /><div><strong>Catalog source</strong><span>CALSPHERE 1 datasets.txt · {objects.length.toLocaleString()} valid TLE records · epoch {latestEpoch ? new Date(latestEpoch).toISOString().slice(0, 10) : "loading"}</span></div></div>
                <div className="settings-source caution"><AlertTriangle size={17} /><div><strong>Prototype safety notice</strong><span>Not for operational collision avoidance. Use authoritative, current ephemerides and validated conjunction assessment systems.</span></div></div>
                <button className="primary-button settings-run" onClick={() => { setActiveView("Tracking"); void runAnalysis(); }} disabled={analyzing || !selectedA || !selectedB}><RefreshCw size={15} className={analyzing ? "spin" : ""} /> Apply settings &amp; analyze pair</button>
                <p className="control-footnote settings-result-note">Results open in Pairwise Tracking.</p>
              </div>
            </section>
          )}

          <footer className="page-footer"><span>ORBITGUARD OPERATIONS CENTER</span><span>SPACE OBJECT SCREENING PROTOTYPE · NOT FOR AUTONOMOUS COLLISION AVOIDANCE</span><span>NODE.JS API · NEXT.JS</span></footer>
        </div>
      </main>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  detail,
  variant = "",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
  variant?: string;
}) {
  return (
    <div className={`metric-card ${variant}`}>
      <div className="metric-top"><span>{label}</span><i>{icon}</i></div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

function PanelHeading({
  icon,
  title,
  subtitle,
  badge,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  badge?: string;
}) {
  return (
    <div className="panel-heading">
      <div className="panel-icon">{icon}</div>
      <div className="panel-heading-copy"><h2>{title}</h2><p>{subtitle}</p></div>
      {badge && <span className="panel-badge"><span />{badge}</span>}
    </div>
  );
}

function ModelStep({ number, title, text }: { number: string; title: string; text: string }) {
  return <div className="model-step"><span>{number}</span><div><b>{title}</b><p>{text}</p></div><ArrowDownRight size={15} /></div>;
}
