# SceneSet — Group Outing Budget, Places & Expense Intelligence

**SceneSet** is a group outing planning, live venue discovery, democratic voting, and post-outing adaptive expense intelligence platform. This repository contains both:

1. **Web Application (`/src`, `/server.ts`)** — React + TypeScript + Vite frontend paired with an Express backend proxy for Google Places API (New), Geocoding, Place Photos, and Routes API v2.
2. **Native Desktop Application (`/java-swing-sceneset/`)** — Complete Java 17 + **Java Swing** + **SQLite** + **Maven** migration for Advanced Programming (zero HTML/JS/JavaFX/WebView).

---

## Key Capabilities Across Both Editions

- **Mandatory Location & Radius Verification**: Explicit city, sector, or landmark confirmation via Google Places Autocomplete or coordinate entry before searching (`2 km` – `50 km`), preventing cross-city leakage (e.g., strict Haversine radius rejection).
- **Complete 8-Category Place Catalogue**: Dynamically searchable explorer across 8 categories / 45 subcategories with strict anti-irrelevant blacklisting (filtering out police stations, courts, hospitals, ATMs, and administrative offices).
- **Smart Plan Matcher & Conflict Diagnostics**:
  - Enforces hard individual/shared budget ceilings, travel duration caps, total schedule time, and route availability.
  - Ranks feasible plans (`0–100`) and tags Top-3 options (*Best overall match*, *Lowest-cost option*, *Best activity match*).
  - Distinguishes `EMPTY_SEARCH`, `OUTSIDE_RADIUS`, `BUDGET`, `TRAVEL_TIME`, `TRANSPORT_MODE`, and `MIXED` conflicts with diagnostic filter counts and **Plan B** dropout/budget/schedule recalculations.
- **Democratic Compare & Vote**: Side-by-side plan matrix, one-vote-per-member tracking, tie detection, and **Lock In Winner**.
- **Rupee-Exact Expense Calculator**: Mode-aware travel estimation (`Cab / Auto`, `Personal Vehicle`, `Metro / Train`, `Walking`), `ceil(groupSize / 4)` vehicle scaling, 5% GST on food + entry admissions, contingency buffer, and balanced exact-rupee remainder allocation.
- **Adaptive Cost Intelligence & Analytics**: Audits post-outing actual spend, flags provisional drafts so they never pollute historical training, computes recency- and group-size-weighted category multipliers, and tracks Mean Absolute % Error (MAPE).
- **Reliable Archive Management**: Strict unique-ID outing deletion (safe when outings share duplicate names) and clean duplication with votes/actuals reset.

---

## 1. Native Java Swing Desktop App (`/java-swing-sceneset/`)

- **GUI & Themes**: Pure Java Swing (`CardLayout` across **12 screens** including a dedicated **Welcome screen** and **Mall Explorer**), persistent **Light Mode** (warm ivory, cream, sage green, charcoal) and **Dark Mode** (deep navy, muted green, soft white), custom `Graphics2D` `CustomChartPanel`, rounded photo cards, collapsible diagnostics, and modal cost breakdowns.
- **Visual Mall Exploration**: Discovers shopping malls near the confirmed outing origin, groups internal tenants into **5 categories** / **22 sub-categories** (*Shopping & Brands*, *Food & Dining*, *Games & Activities*, *Entertainment*, *Other Experiences*), displays real Google Place Photos with attribution, enforces evidence-based inside-mall verification, supports manual outlet additions, and connects itemized `MallCostCalculator` itineraries to Smart Plan Matcher, Compare & Vote, and Expense Breakdown.
- **Location & Routing Accuracy**: Synced origin/radius across outing creation, Catalogue, and Smart Plan Matcher; Google Places API (New) circular restriction + Haversine filtering; race-safe async request guards; Google Routes API v2 `waypoint` matrix with strict mode isolation (never reuses driving times for Metro/Transit or fabricates fallback durations).
- **Compare & Vote**: Strict parent `outingId` plan association, **Change Outing** selector, 2–3 clean plan cards with destination photos & **View Cost Breakdown**, one-vote-per-member ballots, and clean empty states without fake plans.
- **Persistence**: SQLite (`org.xerial:sqlite-jdbc`) with `PRAGMA foreign_keys = ON`, composite primary keys `(outing_id, id)` on `participants`, `outing_plans`, and `outing_mall_outlets`, plus `outing_malls`, `expense_entries`, and `app_settings`.
- **Networking**: Java 17 `java.net.http.HttpClient` supporting either `GOOGLE_MAPS_API_KEY` directly or `SCENESET_PROXY_URL` pointing to the local Express server, plus in-app **API & Settings** configuration.

### Build, Test & Run (Java Swing)
```bash
cd java-swing-sceneset

# Run full JUnit 5 test suite (use xvfb-run -a on headless Linux)
mvn clean test
# Headless Linux CI:
xvfb-run -a mvn clean test

# Launch native Swing desktop GUI
./run.sh          # Linux / macOS
# or: run.bat     # Windows
# or: mvn exec:java

# Package standalone runnable shaded JAR
mvn clean package
java -jar target/sceneset-desktop.jar
```

See [`java-swing-sceneset/README.md`](java-swing-sceneset/README.md) for the complete module map, SQLite schema overview, and TypeScript → Java migration table.

---

## 2. React / TypeScript Web App (`/`)

### Setup & Run (Web)
```bash
npm install
cp .env.example .env   # Add GOOGLE_MAPS_API_KEY
npm run dev            # Runs Express + Vite on port 3000
npm run lint           # TypeScript type-check (tsc --noEmit)
npm run build          # Production build
```

---

## Latest Verified Build & Test Status

- **Java Swing JUnit 5 Suite (`xvfb-run -a mvn -B clean package`)**: **26/26 tests passing** (`0` failures, `0` errors, `0` skipped)
  - `ExpenseCalculatorTest` (4/4): Vehicle scaling, GST on food+entry, contingency math, rupee-exact allocation invariant, plus `MallCostCalculator` category/outlet estimation and honest unpriced handling.
  - `RecommendationEngineTest` (6/6): Cross-city Hisar/Delhi Haversine rejection, conflict classification, refusal to reuse driving durations for Metro/Transit or invent durations, missing optional metadata tolerance, Top-3 labels, Plan B dropout redistribution.
  - `AdaptiveCostEngineTest` (2/2): Provisional report exclusion from historical training, bounded multipliers, empty-history baseline behavior.
  - `PlaceCategoryCatalogTest` (3/3): 8 categories / 45 subcategories, strict police/hospital/court/ATM blacklisting, subcategory matching.
  - `DataManagerSqliteTest` (5/5): Full SQLite + `ThemeMode` persistence across restarts, coordinate-drift discovery cache invalidation & plan-removal vote pruning, strict ID-targeted deletion, outing-scoped `expense_entries` CRUD, and outing-isolated `outing_malls` / `outing_mall_outlets` persistence.
  - `GoogleMapsServiceTest` (5/5): Independent Hisar & Delhi Places search parsing, Haversine distance validation, Routes v2 `waypoint` matrix payload & mode isolation, Autocomplete/Geocode parsing, plus Mall/Photo attribution & inside-mall tenant verification.
  - `SwingUiSmokeTest` (1/1): Swing EDT verification under Xvfb of `WelcomePanel`, `MallExplorerPanel` (5 categories, mall hero, outlet cards, unpriced honesty), Compare & Vote empty vs populated states, Travel-Journal `ExpenseBreakdownPanel` categories/empty state/entry cards, and cycling all 12 screens across Light and Dark modes.
- **Java Packaging (`mvn clean package`)**: `target/sceneset-desktop.jar` built with `BUILD SUCCESS`.
- **Web App (`tsc --noEmit` & `npm run build`)**: Compiled and linted with zero errors.
