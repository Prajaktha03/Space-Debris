# Space-Debris — OrbitGuard

A Next.js and Node.js space-object screening prototype based on the supplied CALSPHERE TLE catalog. The dashboard includes catalog browsing, pairwise orbital propagation, an interactive 3D orbital view with a time scrubber and position inspector, closest-approach plots, browser-local analysis history with run comparison, CSV export, print-to-PDF, and screening alerts.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3002](http://localhost:3002). No environment variables or external database are required.

## Deploy to Vercel

Import this project directory into Vercel as a Next.js project. Vercel detects the framework and uses the existing `build` script (`npm run build`). The Node.js route handlers read the catalog from `public/data/calsphere-tle.txt`, which is included with the deployment.

## API

- `GET /api/objects` returns the parsed TLE catalog and its latest epoch.
- `POST /api/analyze` accepts `{ "objectA": "00900", "objectB": "00902", "horizonHours": 24, "screeningRadiusKm": 10 }` and returns the sampled minimum separation, relative speed, chart samples, and one-minute orbital tracks.

The supplied text file uses three-line TLE records: object name, line 1, and line 2. Incomplete trailing records are ignored.

Analysis history is stored in the user's browser local storage (up to 20 runs) and does not sync across devices. CSV exports contain the pair summary and sampled separation profile. The PDF action opens the browser print dialog; select "Save as PDF".

## Interpretation and limitations

The server propagates TLEs with SGP4 and evaluates separation at one-minute intervals from the later TLE epoch. The 3D position inspector shows TEME coordinates at the selected minute. Screening labels are distance thresholds, not collision probabilities. No machine-learning model is enabled: the supplied catalog has no labeled collision outcomes. Probability-of-collision estimates are also unavailable until compatible state-covariance and object-size data are supplied. This catalog is a static historical snapshot; results are for education and demonstration only, not operational collision avoidance.
