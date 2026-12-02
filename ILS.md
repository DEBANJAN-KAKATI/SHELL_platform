# ILS — platform reference

"ILS" is the name for this application: the **ILS Dashboard** (README title "DHA Data Dashboard"), version
in `VERSION` (6.14.3). It is a local Flask web app for a pilot-plant test rig: it loads gas-chromatography DHA
(Detailed Hydrocarbon Analysis) results, online process/historian data and the Run Plan workbook, joins them by
timestamp and reactor, calculates yields, and offers plots, a printable summary dashboard and saved runs.
**Three processes (v6.9), chosen with the process tabs on the Run Plan page:** **Isomerization** (default),
**Reforming** (v6.4; any number of reactors, catalyst and inert, since 6.10.2; its UI was switched off in v6.6–6.8.3 and is active again) and **General_MB** (Isomerization
pages + Internal Standard mass balance on Online Analysis, below). The universal Run Plan template (v6.6) describes every
experiment for all three. The first Mass Balance (v6.5) was removed in v6.8; the Mass Balance is rebuilt step by step in
General_MB.

## Run / stack
- Python 3, Flask 3, pandas 2, olefile + xlrd (legacy `.XLS` read via the OLE `Workbook`/`Book` stream), openpyxl.
- Windows-first: `run_dashboard.bat` picks Python in order: working `.venv` / `.venv-local` → installed Python 3.9+
  (`py`, PATH, `%LOCALAPPDATA%\Programs\Python\Python3*`, `%LOCALAPPDATA%\Python\pythoncore-*`, Program Files) that already
  imports the app (used directly, no downloads) → new venv (`--system-site-packages`) from an installed Python, or that Python
  directly if venv fails → downloaded embeddable 3.12 in `.python-runtime` only when no Python is installed (its
  `python312._pth` includes `..` so `import app` works). pip runs only when packages are missing or `requirements.txt`
  differs from the stamp `ils-requirements.txt` next to python.exe; a `wheels` folder enables offline install; a failed pip
  is tolerated when the app still imports. Company networks may answer 403 for python.org / pypi.org. 6.9.11 launcher fixes
  (tested end to end under Wine): offline pip for the private Python = the pip wheel unpacked with zipfile (newer pip
  refuses `pip.whl/pip install pip.whl`; the old `for %%W` gave an empty path); pip gets the Windows proxy
  (`:system_proxy`, PowerShell GetSystemWebProxy) because pip ignores it while the PowerShell download uses it.
  Offline package `ILS_wheels_win.zip` (`scripts/make_wheels.sh`: cp312/313/314 + pip + colorama) → `wheels/` (git-ignored).
  `run_app.py` moves to the next free port when 5001 is busy/reserved and reuses an already running dashboard only
  when `/api/health` `root` is the same folder (another copy/version on the port → next free port). Nav shows `vX.Y.Z`.
  Keep `.bat` files CRLF (`.gitattributes`); test exit codes with `neq 0`; avoid set-and-use of a variable inside one
  `( )` block. The embeddable runtime has no tkinter, so Browse uses the PowerShell dialog fallback in `dialog_service.py`.
- pandas: 2.x on Python ≤3.14, 3.x on 3.15+ (requirements markers). Parse ISO timestamps with `format="ISO8601"` —
  pandas 3 applies `dayfirst=True` to ISO dates.
- `config/settings.json`: host, port, `open_browser`, default DHA folder, valve-opening (reactor map) folder,
  Run Plan file (paths point at `C:\Users\...\ILS_App\Data\...`).
- Env vars: `DASHBOARD_USER` + `DASHBOARD_PASS` (both set → login required, for sharing over a tunnel;
  `stop_sharing.bat`), `DASHBOARD_SECRET_KEY`, `DASHBOARD_DATA_INTEGRITY=0` hides Data Integrity.
- Tests: `python -m pytest -q tests` (81 tests: DOE from the operating data, isomerization yields vs all 66 Reactor-sheet columns, Run Plan reader / molecular weights, online units vs the MassBal workbook, R08
  conditions, mass balance, synced folder + Export Complete workbook, Reforming reactor per GC line, Reforming reactor sheet). Data files (`*.xls/xlsx/csv`, `DHA/`, `RunData/*`,
  `Historian/*.sqlite`, `backups/`) are git-ignored.
- Native file/folder pickers: `backend/services/dialog_service.py` (tkinter via `picker.py`, PowerShell fallback).

## Layout
- `app.py` — `create_app()`: registers blueprints `api`, `historian_api`, `run_data_api`, `reforming_api`,
  optional `data_integrity`; serves page routes and `/frontend/<path>`.
- `backend/loaders/xls_loader.py` — Isomerization DHA reader. HEADER!B2 = date, HEADER!B6 = metadata text with
  UID `<Run>_C<n>_S<n>_<n>` (regex `UID`). Sheets `CARBON_TABULAR(%WGT)`, `COMPONENT_LIST`, `OCTANE_NUMBERS`
  (B1:B4 = Lin-RON, Lin-MON, Cal-RON, Cal-MON).
- `backend/calculations/` — `constants.py` (components Paraffin, I-Paraffins, Aromatics, Naphthenes, Olefins,
  Unknown × C1–C15); `component_category.py` (COMPONENT_LIST → 15 reported components + carbon-range lumps
  "C3 & Below", "C3-C4" … "C8+" decided by elution position between n-paraffins, not RI);
  `yield_table.py` (Yield wof%, carbon balance, 6.13.0); `isomerization_reference.py` (6.13.0: MOLAR_VOLUME,
  CARBON_FRACTION, GAS_COMPONENTS, CONVERSIONS, SELECTIVITIES, SAMPLE_COLUMNS, `feed_from_run_plan`).
- `backend/services/` — `dashboard_service.py` (process DHA folder, cumulative TOS), `online_analysis_service.py`
  (online `.txt` → `ONLINE_COLUMNS`, reactor mapping by `Sampled_reactor`), `online_units.py` (GC mol% → g/h, Nl/h, g C/h), `reactor_map_service.py`
  (valve-opening R1–R8 states), `run_plan_service.py` (+ root `RunPlan.py`), `calculation_table_service.py`
  (Base table), `custom_table_service.py` (safe AST formula engine), `excel_export_service.py`, `run_data.py`,
  `doe_infer.py` (6.14.0: DOE conditions from the operating tags, `/api/doe/infer`), `sync_source.py` (sub-folder search)
  (RunData snapshots), `historian.py` (SQLite per run), `mass_balance.py` (General_MB mass balance, v6.9.6).
- `backend/reforming/` — self-contained Reforming package (does not import isomerization code): `dha_loader.py`,
  `unknowns.py`, `service.py`, `operating.py`, `sync_source.py`, `routes.py` (its own Run Plan parser was retired;
  the shared `run_plan_service.py` parses the Run Plan for both processes).
- `features/data_integrity/` — removable plug-in (own blueprint, HTML/JS/CSS, README).
- `frontend/` — static HTML pages + vanilla JS (Chart.js, Lucide icons, no build step). `navigation.js` builds the
  top nav, Run Number box, Process selector/badge (`window.ILSProcess`), reset button.
  `reactor_map.html` is a large self-contained page. General_MB: `online_liquid.js` (Liquid tab), `zmb.js` (ZMB page),
  `mb_core.js` (mass balance engine shared by `mass_balance.js` and `plots.js`). `guide.js` + `css/guide.css` (6.9.11; 6.10.0:
  round "?" fixed at the bottom right with a "Next →" workflow button, `workflow()` / `nextStep()`: Run Plan → Offline →
  Online [→ ZMB] → Calculation table [→ Mass Balance] → Plots) tour on every page (loaded by navigation.js; Runs page loads
  it directly); `TOURS[pageKey]` = [selector, title, text];
  `online_liquid` when the Liquid tab is open; hidden steps skipped; first-visit prompt (localStorage `ils_guide_seen:<page>`,
  `ils_guide_off`). The same texts feed the picture guide (`scripts/docs/`). Add steps there when a page gets new controls.
- `frontend/js/online_merge.js` (6.14.0, replaces `reforming_online_merge.js`): folder / ';' list on Online Analysis → `/api/merge-online`
  (Reforming `/api/reforming/merge-operating`) → the merged .txt is imported; key `ils_online_source` (Reforming
  `ils_reforming_operating_source`).
- `frontend/js/data_sync.js` (6.10.0, replaces `reforming_sync.js`): OneDrive sync bar on Run Plan, Offline, Online, ZMB
  for every process (Reforming → `/api/reforming/sync-source`, others → `/api/sync-source?process=`; backend
  `backend/services/sync_source.py`, folders in `config/sync_sources.json`, git-ignored). It fills the page's own path
  box and clicks its own button. `frontend/js/export_complete.js` (6.10.0): Export Complete workbook (Summary + one sheet
  per table, empty sheets say where to import, plot images) via `/api/export-xlsx` (sheets accept `title`, `notes`,
  `images` [{title, data_url}], `subheader` = second header row). Reforming: last tab **Final Raw_Data** (6.10.3) = the
  rows of Export Complete CSV, built by `ILSReformingReactors.completeTable` (also used by the CSV).
- `scripts/` — `ValveOpening.py`, `build_static_snapshot.py`, `run_plan_examples/` (template builders, `add_molecular_weights.py`).
- `documentation/` — `ILS_Developer_Guide.md/.docx/.pdf` (6.13.0, updated to 6.14.3: architecture, every formula with its workbook cell,
  every changeable value, recipes; `scripts/docs/make_developer_guide.py`, diagrams `scripts/docs/diagrams/` →
  `documentation/img/`), `ILS_Dashboard_Documentation.docx` (user + technical documentation with a formula reference of every
  calculation as equations, Section 10; no confidential data, v6.14.3; built by a docx-js script),
  `ILS_Dashboard_Picture_Guide.docx` (screenshots with numbered markers per process, data blurred, v6.14.3; DOE editor step),
  `MassBal_Workbook_Reference.md` (the MassBal Ver2.2 workbook cell by cell), older v3.4 technical notes. Build scripts in
  `scripts/docs/`.
- Docker: `Dockerfile` + `docker-compose.yml` (gunicorn `app:app` on 0.0.0.0:5001, `data/` mounted at `/app/data`,
  RunData in volume `dashboard-rundata`); env overrides `DASHBOARD_HOST/PORT/OPEN_BROWSER`,
  `DASHBOARD_SOURCE_DIRECTORY`, `DASHBOARD_REACTOR_SOURCE_DIRECTORY`, `DASHBOARD_RUN_PLAN_FILE`.

## Pages (nav order)
Runs `/` (`run_data_home.html`) → Run Plan (`run_plan.html`, shared by all processes) → Analysis: Offline
(`index.html`), Online (`online_analysis.html`), ZMB (`zmb.html`, General_MB only, v6.9.2) → Calculation: Calculation table, Custom table,
Mass Balance (`mass_balance.html`, General_MB only, v6.9.6) → Plots → Data Integrity (`/data-integrity`; after Plots since
6.10.0) → Summary Dashboard (`plot_dashboard.html`) → History (`history.html`).
Process tabs (Isomerization / Reforming / General_MB) after the Run Number on the Run Plan page (locked until a Run Number
is entered); a read-only Process badge on the other pages.

## API
- `/api`: `health`, `settings`, `run-number` (GET/POST), `browse-folder`, `process` (DHA folder),
  `browse-reactor-folder`, `process-reactor-map`, `browse-online-file`, `process-online`, `online-units`,
  `browse-zmb-file`, `process-zmb` (ZMB export, same loader as Online), `mass-balance` (v6.9.6), `sync-source` (GET/POST, 6.10.0),
  `apply-online-reactor-map`, `browse-run-plan-file`, `process-run-plan`, `feed-properties`,
  `process-calculation-base`, `calculate-yield-table`, `custom-table/{validate-formula,calculate,inspect-cell}`,
  `export-xlsx`.
- `/api/reforming`: `process`, `settings`, `sync-source` (GET/POST), `process-run-plan`, `operating-data`, `operating-table`,
  `reactor-calc`, `merge-operating` (6.12.0), `browse-operating-folder` (6.12.0).
- `/api` (6.14.0): `merge-online`, `browse-online-folder`, `doe/infer`.
- `/api/run-data/runs` (GET list, POST save), `/api/run-data/runs/<run_id>` (GET).
- `/api/historian`: `runs`, `runs/<n>/exists`, `runs/<n>`, `save`, `compare`.
- `/api/data-integrity/{config,analyze}`.

## State model
All working data lives in the browser tab's **sessionStorage** (use one tab across pages). Keys:
`ils_run_number`, `ils_process`, `runPlanDashboardState`, `ils_feed_properties`, `dhaDashboardState` (offline),
`dhaOnlineState`, `dhaDateTimeFilter`, `ils_base_table_state`, `ils_yield_table_state`, `ils_custom_table_state`,
`ils_custom_columns`, `ils_plot_preferences`, `ils_reforming_offline`, `ils_reforming_carbon_state`,
`ils_reforming_sync`, `ils_doe_editor` (6.14.0), `ils_online_source` (6.14.0), `ils_reforming_reactor_lines` (6.10.1), `ils_reforming_operating_source` (6.12.0: {source, merged, report}), `ils_reforming_calc` / `ils_reforming_calc_options` (6.11.0), `ils_zmb_state` (ZMB rows/columns, v6.9.2), `ils_zmb_pump` (pump-check reps {rows: {R1: {start, end, mass}}} + results, v6.9.3), `ils_liquid_state` (Online → Liquid: feedCarbon, samples [{name, twoPhase, rows: {R1: {start, end, tlp, hc, aq, c, h, o, n, s, density, mono, di, tri}}}], results, tab; v6.9.5), `ils_plot_extra` (Plots → Additional graphs {open, graph, sample, scale}, 6.10.0), `ils_data_sync` (signatures loaded from the synced folder per page; localStorage `ils_data_autosync`), `ils_mass_balance_state` (Mass Balance: options {is, basis, window_h}, comp {selected, refs, metrics, basis}, reactor filter,
`summary` = reactor-table rows, `components` = component-table rows; v6.9.6/6.9.10), `ils_plot_mb` (Plots mass balance choices); localStorage `ils_reforming_autosync`. `historian_save.js` (`STATE_KEYS`) and
`run_data.js` (`sourceKeys`) list what gets saved — add new keys there. **Save Run Details** writes a gzip JSON
snapshot to `RunData/` (max 25 MB, id = 32-hex); re-saving the same Run Number offers cancel / replace latest /
new version. History stores runs in `Historian/Run_<n>.sqlite` and compares tables between runs.
Static JS/CSS use `?v=N` cache-busters — bump them when changing a file.

## Run Plan (universal template, v6.6) — `backend/services/run_plan_template.py`
- Detected by the Plan row "Reactor role"; otherwise the older fixed ranges (Plan A2:B2, A4:J14; DOE header row 10;
  Feed A2:E25) in `RunPlan.py` / `run_plan_service.py` are used. Example: `tests/fixtures/run_plan/RunPlan_Template.xlsx`
  (empty) and `RunPlan_Template_Filled.xlsx` (recalculated with LibreOffice so formula values exist).
- Plan: B1 Run ID, H1 Start date, B2 Objective, B3 Lab notebook ref., B4 Feed; Catalyst Loading Plan rows after the
  "Reactor" row (7) until the blank row (8-22: Reactor role Catalyst/Inert/Not used, Catalyst, …, Loaded catalyst
  weight, remarks). Active reactors = role Catalyst or Inert. Flow calculation basis / reactor flow basis are not shown.
- DOE: header row 10 (A..R: … H2 Flow, Naphtha/liquid Flow, N2 dilution, WHSV|LHSV, H2/Naphtha|GoR, Remarks, Duration,
  H2 flow NLPH, Total gas, Liquid flow if fed, Check); rows R1-R8 up to the "Step 0" title, kept only when T, P or
  space velocity is filled; Start/End (date, time) → `Start Date`/`End Date`; Catalyst column added from Plan. Row 9
  planned hours/run end → `doe.planned`; Step 0 table → `doe.pretreatment` (`totals` = every "… total (h)" row, e.g.
  one per block; `profile` = `prerun_profile()`: per block 3 points per step, temperature by phase with `None` gaps, right
  axis (pressure with 'Pressure change (h)', or gas / liquid flow), `total_h`, `feed_cut_in_h`; phase names and right axis
  from the template's Chart settings). Shown on the Run Plan **Pre-run** tab: columns up to Remarks + one Chart.js
  chart per block (`renderPrerun` / `drawPrerunCharts` in run_plan.js).
- DOE Step 0 pre-run (v6.6.4; drying, reduction, sulfiding, feed cut-in …), blank in the template, all on the DOE sheet:
  steps rows 110-139 (A..T: Step, Block, Start/End date (calc), Phase, Gas, Start T (default = previous target of the
  block), Target T, Ramp °C/h, Hold h, Pressure, Pressure change h (blank = at step start, else linear), Remarks, Gas flow
  NLPH, Liquid flow g/h, Ramp time, Step time, Start h, End h (per block, SUMIF), Check); totals rows 140/141 (read by the
  dashboard as before); settings rows 143-151 (Block-1 col E, Block-2 col H: feed cut-in = DOE C11/C59, hours to the
  phase-4 step, pre-run start, program time/end); chart settings 153-159 (5 renamable phase names E154:E158 = Phase
  drop-down + legend, right axis E159 Pressure / Gas flow / Liquid flow); graph data rows 170-259 (3 points per step;
  per block G-N / O-V: time, 5 phase temperatures, right-axis time, value; #N/A = gap); charts at X108 / X133.
  Built by `scripts/run_plan_examples/prerun_doe.py` (blank, or `doe` to convert an old Step 0 table). Plan, Feed and DOE
  rows 1-107 are not touched. Template: `tests/fixtures/run_plan/RunPlan_Template_Feed_SS.xlsx`; filled test file:
  `RunPlan_Isomerisation_Rheinland.xlsx`.
- Feed: Excel tables tbl_Feed (A1:F13 properties: label A, unit D, value E, note G), tbl_comp (A14:F45 liquid, Total row),
  tbl_compType (H14:K22), tbl_gas (M14:R31: … Check, MW (g/mol), Carbon #) + "Gas feed settings" (A46:E48), and (6.9.1)
  tbl_MW "Molecular weights" (T14:W61: Component as in the GC export, MW, Carbon #, Note; spare rows for new molecules)
  → `feed.tables` (`mw` = tbl_MW rows; gas rows carry `mw`, `carbon_no`). Add both to an older Run Plan with
  `scripts/run_plan_examples/add_molecular_weights.py` (XML-level edit, keeps charts); flat `feed.rows` start
  with Carbon, Hydrogen, Molecular Weight (consumers read Carbon = row 1, MW = row 3), then other properties and filled
  components. Totals checked to 100 ± 0.5. Earlier template layout (e.g. `RunPlan_R6-C1-S1_MassBalance.xlsx`, no tables): the gas feed is
  the "Gas composition (mol%)" block under "Gas feed" (component A, unit D, value E, down to Total), used when tbl_gas has
  no values; header rows inside the liquid range ("Component (wt%)", "Group-type summary (wt%)") are skipped.
- **DOE editor (6.14.0; 6.14.1)** — `frontend/js/doe_editor.js` (`window.ILSDoe`; Run Plan DOE tab only), state
  `ils_doe_editor` {run, process, conditions [{id 'Block-1|3', block, no, source file|manual|auto, touched, deleted,
  values {start,end,T,P,h2,gas,liquid,n2,sv,ratio,'x:<own field>'}, reactors {R1: {offline, over, comment, catalyst}},
  auto [fields]}], fileRows, extras [visible optional keys], custom [own field names], autoSig, undo}. Lead row = first
  online reactor of the block; `comment` (→ Remarks) and `catalyst` (General_MB main column, drop-down of the Plan
  catalysts, '' = Plan catalyst) are per reactor. No Status column: blank required fields get class `miss`. Untouched
  conditions keep the workbook rows verbatim, touched ones are rebuilt (`buildRows`: Duration, H2 NLPH = g/h / 2 × 24.041,
  Total gas, LHSV, H2/Naphtha|GoR — typed sv / ratio / gas win —, Check, Catalyst, own fields as extra columns).
  `run_plan.js processFile` calls `ILSDoe.onFileLoaded()` (reconcile: file replaces untouched + detected, edits kept).
  Caution box on Next / menu → Offline when `completeness()` fails. **Detection only on request** (Advanced ▾ → Detect
  conditions; no auto-fill since 6.14.1): `/api/doe/infer` {source} (`backend/services/doe_infer.py`: tags in `BLOCKS`,
  T ±1 °C, P ±0.3, flows ±8 %, `_rescale` 10^k damage, unfed reactors = p75 < ON_LEVEL, ≥ 2 lines, pause > 4 h) →
  `mergeDetected` (add after the last condition, flows kept from the previous DOE condition when unchanged, fill blanks,
  report T/P differences); Undo. The calculated DOE matrix is collapsed (localStorage `ils_doe_matrix_open`).
- Feed tab (6.14.1, `renderFeedTemplate`): identity line (text properties), one strip of numeric properties, empty tables
  as one-line cards (`is-slim`, grid class `no-liquid`), group-type stacked bar.
- Open item: condition assignment (Calculation table, Plots) matches DOE dates only, not per block/reactor.

## Isomerization calculations
- Online tags: temperatures `10i1TIC02` (R1–4) / `10i2TIC02` (R5–8), pressures `10i1PIC01` / `10i2PIC01`,
  N2 flows `10i1FIC01..04` (R1–4) / `10i2FIC01..04` (R5–8), feed `01i14FIC01..08`, `01i14FI01`, GC `ESTD_H2`,
  `ESTD_N2`, `Sampled_reactor`.
- Base table (`reconstruct_base_table`): `TOS[h]` from first timestamp; `Naphtha_online = 100 − (ESTD_H2+ESTD_N2)`;
  `H2_out = N2/(ESTD_N2/100)·(ESTD_H2/100)·0.0416·2`; `Naphtha_out = N2/(ESTD_N2/100)·(Naphtha_online/100)·0.0416·MW`;
  `Naphtha/H2 = Naphtha_online·MW/(ESTD_H2·2)`. Carbon and MW come from Run Plan feed properties. Carbon_out / Naphtha_in /
  Naphtha/H2 are filled from the yield calculation (`base_updates`, 6.13.0; before 6.13.0 Naphtha_in was Naphtha_out).
- Yield (wof%, 6.13.0 = the isomerization workbook's Reactor sheets): each COMPONENT_LIST row is matched to the nearest
  Base row within ±60 min (same reactor preferred, ties → earlier) for the balance columns only. C_naphtha = Σ
  `CARBON_FRACTION`·wt%; ratio = feed Carbon / C_naphtha; wof = wt·ratio; `Gas` = Σ `GAS_COMPONENTS`; `C5+` = Total − Gas;
  `H2_Consumption` = Total − 100; conversion = 100(feed−wof)/feed; selectivity = 100·wof_i/(feed−wof_nCx);
  Naphtha_out with the sample's DHA MW; Naphtha_in = Naphtha_out/ratio; H2_in = H2_out + Naphtha_in·H2cons/100;
  LHSV = Naphtha_in/density/Plan "Catalyst volume"; H2/Naphtha mol = (H2_in/2)/(Naphtha_in/feed MW). Request carries
  `run_plan` and `properties_rows` (Table-3 MW). Missing inputs → explicit `ERROR: ...` cells, never 0. Workbook mistakes
  not copied: Developer Guide §9. Every formula and changeable value: `documentation/ILS_Developer_Guide.md`.
- Plots: condition filter uses Run Plan DOE Start/End dates; colours = reactors, marker shapes = DOE conditions;
  optional centred 3/5/7-point moving average; paper-size PNG at 300 DPI. Summary Dashboard: 12 plot slots
  (3×4) + one table snapshot, A4 print/PDF.
- Custom table: Excel-like formulas evaluated by a whitelisted AST evaluator (no `eval`), cycle detection,
  cell lineage inspector, CSV and JSON template import/export.
- Data Integrity: per Run/Condition/Reactor/Parameter stats and MAD-based outlier flags; never modifies data.

## Reforming (v6.4; switched off v6.6–6.8.3, active again in v6.9) — details in `REFORMING_PROGRESS.md`
- Reforming tab of the process tabs on the shared Run Plan page; switching clears the loaded Run Plan and stays on
  `run_plan.html`. The process is never inferred from the workbook.
- **Unified Run Plan** (2026-10-28): both processes use one `RunPlan.xlsx` format — `Plan` (objective, R1–R8 Catalyst
  Loading Plan, optional column-A labels with values in column C: `Feed SL ID`, `Feed Cut-In`, `Feed molecular weight`),
  `DOE` (header row 10, data from row 11, optional column N `Catalyst`; blank inherits the Plan catalyst of that reactor),
  `Feed` (`E2` Carbon, `E3` Hydrogen, `E4` MW). Payload has `planData.info` and `summary.active_reactors`. Legacy
  reforming workbooks (`Run Information` row or `Feed DHA` sheet) are rejected with a migration message.
  `data/RunPlan_Reforming.xlsx` is a reforming example in this format (R1 PS-210, DOE 1-3 PS-210, 4-6 R-434).
- DHA: Table-1 = CARBON_TABULAR with the Unknown row split by Carbon#; Table-2 = unknown-peak audit; Table-3 =
  RON, MW, Carbon, Hydrogen, SG. Unknown Carbon# rule: lumped `Cn Unknowns` rows keep n; `Unidentified` rows take
  the neighbours' Carbon# if equal, else the previous identified peak's (leading → next; none → round(RI/100));
  clamp C1–C15; a lump already counted in a family (Below C4 → Olefins C4) is not double counted.
  UID is SAMPLE_ID trimmed to e.g. `R18_C1_S1_004`.
- Calculation: Base table uses temperature `10i2TIC01`; Yield tab hidden; tab "Reforming CARBON_TABULAR(%WGT)"
  (Date, Condition, TOS from Feed Cut-In, Reactor, UID, 6 families × C1–C15, Total, physical properties) with
  CSV export (2 header rows, dates written as `="dd/mm/yyyy hh:mm"`) and **Export Complete** (operating data
  joined to DHA within −10..+60 min).
- **Reactor per sample (6.10.1, parallel reactors e.g. R2 + R6):** each DHA sample takes the `Sampled_reactor` of its GC
  line in the operating .txt (DHA time vs `GC Date/Time`, −10..+60 min, closest pairs first, each line once; lines read via
  `/api/reforming/operating-data`, cached in sessionStorage `ils_reforming_reactor_lines` {path, lines}, saved with the
  run); Condition = DOE row of that Reactor ID; bypass line → "Bypass"; no line → ERROR text; no operating data → the
  single active reactor, else ERROR text. Do not use the online table's `Date/Time` for this: it is ~17–20 min before
  `GC Date/Time` and the reactor changes every ~27 min.
- **Many reactors (6.10.2)** — `frontend/js/reforming_reactors.js` (`window.ILSReformingReactors`: norm, time, lines, load,
  assign, blockOf, cutInOf, plan) is shared by the Offline page (`reforming_offline.js` replaces dashboard.js's
  `onlineReactorAt` / `activeReactorAt` after load, Reforming only) and the Calculation page (`reforming_carbon_table.js`:
  Reactor filter on both Reforming tabs incl. active reactors without samples; TOS from the Feed Cut-In of the reactor's
  block, per-block cut-ins derived from `doeData.pretreatment.settings` / DOE Block starts; Base-table conditions per
  reactor by wrapping `assignBaseConditions` in Reforming mode). Plots: only R1–R8 rows, no Date axis. Rule: Isomerization /
  General_MB code is not touched for Reforming work — gate or wrap from the Reforming files.
- **Reactor sheets (6.11.0, mentor's ILS_Chemical Validation_Reforming Method 2)** — `backend/reforming/reactor_calc.py`
  (`calculate(operating_rows, samples, run_plan, yield_start_h)`; docstring maps every sheet row 19–252 to a key) +
  `POST /api/reforming/reactor-calc` {path, samples (= ils_reforming_offline rows), run_plan, yield_start_h};
  `POST /api/reforming/operating-table` = the whole .txt. One result per GC line of a reactor (Sampled_reactor 1–8), its
  DHA sample paired by GC Date/Time (−10..+60 min). Constants: Run Plan Feed Carbon (6.11.1: normalised 100·C/(C+H) with
  the Feed Hydrogen, as the workbook's 'Blend Feed Properties' H9 = reactor sheets' D2) / MW / Density @ 15 °C, Plan
  "Catalyst volume", DOE "N2 dilution flow (NLPH)" and "H2 Flow (gms/h)" of the line's condition (reactor + time), Feed
  Cut-In per block; T/P = 10i1TIC02/10i1PIC01 (R1–4), 10i2TIC02/10i2PIC01 (R5–8); H2/N2 vol% from Area_H2/Area_N2 with
  `GC_CALIBRATION`; 0.0416 mol/NL; carbon fractions `CARBON_FRACTION` (sheet column C); Gas = wof P C1-4 + iP C4 + O C2-4
  + U C1-4 (the sheet's cells); yields from `YIELD_START_H` = 12 h after cut-in, before that wof = wt. Frontend:
  `reforming_reactors.js` (`calc`, `calcCached`, `SHEET_ROWS`, `SUMMARY_EXTRA`; cache `ils_reforming_calc`, option
  `ils_reforming_calc_options`), `reforming_reactor_tab.js` (tab "Reactor calculations"; wraps `switchSubtab` and
  `reconstructBaseRows` in Reforming mode → Base table = sheet rows 21–38 per line), summary columns in
  `reforming_carbon_table.js` (Plots read them). Export Complete (Reforming) tab list in `export_complete.js`
  `reformingWorkbook()`. Workbook exceptions not copied: typed 2 ml catalyst volume in LHSV from column O, typed N2 flows
  in single R6 columns, the pre-cut-in column's 273/293/22.4.
  **6.11.2:** `assign_reactors` — a line exported with Sampled_reactor 0/blank but naphtha ≥ `NAPHTHA_MIN_VOL` (2 vol% from the
  areas) takes the GC sampling-cycle reactor (smallest repeating period of the reactors before it); `/operating-data` adds
  "Reactor (assigned)" / "Reactor source" (cache `ils_reforming_reactor_lines` v2, calc sig `CALC_VERSION` 2). Lines before
  the cut-in without DHA are skipped; a line before the reactor's first DOE start uses condition 1's flows. Reforming-only
  CSS: Offline `#dataTable thead th` sticky (from reforming_offline.js), reactor tab header z-index above the sticky column;
  "—" + tooltip for yields before the yield start and for lines without DHA.
  **6.11.3:** `gas_area` / `gas_vol` — Area, else ESTD ÷ `response_factors(rows)` (median ESTD/Area of the file, default
  `GC_RESPONSE_FACTOR` H2 5.63044e-6, N2 2.09541e-7); `is_operating_line` (rows without Date/Time are skipped);
  `condition_at` (last DOE condition of a reactor carries on after its End, `condition_note`); result `data_checks`,
  `response_factors`, line `gas_source`. Frontend: `RR.onlineSig()` (content hash of dhaOnlineState) in the lines cache
  (v3) and calc sig (v3); `assign` → `pending` "Waiting for operating data (the .txt ends …)" after the last GC line + 60
  min; `RR.openLastConditions` for Summary / Base-table conditions of known reactors.
  **6.12.0 (many exports):** `backend/reforming/operating_merge.py` (`merge`, `merge_to_file`, `operating_files`; merged
  file `data/operating_merged/Operating_merged_<folder>_<hash>.txt`, git-ignored, stable per source) +
  `frontend/js/reforming_online_merge.js` (6.14.0: `online_merge.js`, every process) (Online page: Folder button, green report panel; wraps the
  Import button's `onclick` — a folder / ';' list is merged first, then the page's own import runs on the merged file, which
  stays in the box so the stored `dhaOnlineState.path` is always a .txt). Reforming sync: `operating_file` = the folder of
  exports, `operating_signature` over all of them. `reactor_calc.sequence_breaks`, gap checks (`GAP_H` 4 h);
  `RR.assign` → "No operating data for this period (… → …)" inside a gap. 6.12.1: merge panel, reactor info line and Data checks
  hidden until "Show details" (`#reformingReactorDetails`, `.rf-merge-toggle`; open state per page view).
- SharePoint/OneDrive sync: reads a locally synced "Online DHA Results" folder (`config/reforming_sync.json`),
  auto-syncs every 5 min when file signatures change.
- Open items: "Sync from Online Analysis" fallback still uses isomerization temperature mapping; reforming wof%
  (Reactor1 sheet) not done; History / Summary Dashboard plan tables assume R1–R8 columns.

## General_MB (v6.9; offline 6.5.0) — Internal Standard from the bypass lines
- `window.ILSProcess` values `isomerization`, `reforming`, `general_mb` (`isGeneralMB()`); General_MB uses the
  Isomerization pipeline everywhere except Online Analysis. Isomerization / Reforming: Online shows mol% only.
- Online (General_MB): Internal Standard — / Argon / N2 (`dhaOnlineState.internalStandard`, side-panel data in `mbPanels`);
  units other than mol% need an IS. `/api/online-units` takes `internal_standard`; returns `feed_gas_is[]` (per DOE
  condition "Block · C<n>": bypass_lines, is_mol_pct, mixed_mol_pct, sum, mixed_mw, is_wt_pct, is_rsd_pct, error) and
  `avg_is_flow[]` (condition × R1–R8: g/h or `ERROR …`). y_IS,feed = avg ESTD_IS; y_mix = avg Σ other gases (N2 counts
  for Argon-IS, Argon for N2-IS); MW_mix = Σ avg_j·MW_j / Σ avg_j; w_IS = y_IS·MW_IS/(y_IS·MW_IS + y_mix·MW_mix);
  F_IS,r = 01i14FI01·FIC_r/ΣFIC·w_IS, else FIC_r/1000/22.414·y_IS,feed/100·MW_IS; the unit formulas below with IS for Ar.
- ZMB (v6.9.2): Analysis → ZMB imports the blank-run GC export (`process_online_file`) and shows it in mol%; not used in
  calculations yet (planned: feed gas reference; see `documentation/MassBal_Workbook_Reference.md` §3). Liquid pump check
  (v6.9.3, zmb.js): one tab per rep, per reactor start/end → duration, TOS (h), typed TL mass → flow = mass/TOS; verified
  liquid flow = average of the reps' flows (workbook ZMB!B13:I13 → Liq row 13) = the liquid feed of the mass balance (else the
  Run Plan DOE liquid flow). The ZMB GC lines are shown only (not used in calculations).
- Online Analysis **Gas | Liquid** tabs (v6.9.5, General_MB only; `online_liquid.js`, `online_liquid.css`): Gas = the export
  table; Liquid = typed liquid product (workbook Liq sheet). Liquid feed carbon wt% once; liquid feed flow per reactor from
  the ZMB verified flow, else the Run Plan DOE "Liquid flow if fed" of the sample's condition (read-only pills). One tab per
  sample (C1-S1, "+ New sample" names the next), one row per active reactor: started/finished (apply to all), TLP mass,
  optional HC/aqueous phases ("Two phases seen"; one phase → HC = TLP, aqueous 0), Carbon wt%; calculated condition,
  duration, TOS (mid-window − Feed Cut-In), decantation loss, HC = (TLP − aq)/duration, aq/duration (the workbook's row 40
  divides by the average TOS — fixed), C out = HC × C wt%, C in = feed × feed C wt%. Ready chips Mass / Carbon + checklist
  of what is missing; Enter moves down, Excel block paste (rows = reactors), US/dotted/ISO dates, decimal comma.
  Optional H, O, N, S, density, aromatics in a collapsed table. Saved as table "Online · Liquid product per sample".
- **Calculation → Mass Balance** (v6.9.6; `backend/services/mass_balance.py`, `POST /api/mass-balance`, `mass_balance.js/css`):
  per liquid sample × reactor (else per DOE condition × reactor, "gas only"). GC lines averaged = the reactor's OK lines
  in the condition without the first (options: all lines, ± h around the sample). Feed of molecule j = F_IS · y_j·MW_j /
  (y_IS·MW_IS) from the bypass composition; product from convert_online_rows (mass + volume). Carbon balance, gas-phase C
  balance, mass balance closure. The backend still returns the v6.9.6 fields (conversion_pct, selectivity / yield per fixed
  group, workbook Nl/h selectivity, workbook C4+ yield; used by the tests) but the page no longer shows them. Missing inputs → ERROR text.
  **Chemistry-independent since v6.9.9**: backend default reactant / product = largest net carbon consumed / formed (R08 →
  Acetylene / Ethylene); returns `components` (name, MW, nC), per result `datetime`, per-injection `in`/`out` g/h. Engine shared
  by both pages in `frontend/js/mb_core.js` (`window.ILSMB`: request, entries (gas + "Liquid hydrocarbons" + lumps "Gas Cn",
  "Gas Cn+"), lineEntries, metrics in/out/net/conv (consumed only)/sel (net ÷ reference converted)/yld (net ÷ reference
  fed)/wof (out ÷ total feed, mass), basis carbon/mass/mole). **Page (v6.9.10) is plain like the Isomerization calculation
  table**: KPI strip, **Reactor table** (sample × reactor: TOS, GC lines, C in/out gas+liquid, carbon and gas-phase C balance,
  gas/liquid/HC/aqueous flows, mass balance, C in liquid %, reference conversion; IS and GC-line basis selects, reactor
  filter, CSV) and **Component table** (Components / Reference / Values filter menus like the Offline component filter,
  basis select, CSV); ERROR text cells, formulas on hover. **Plots (General_MB)**: row Data (per GC injection / per sample /
  calculation tables), Chart (X–Y, Carbon in → out, Selectivity / yield by component), Component (Y), Value, Basis, Reference;
  X–Y uses the normal scatter (reactor colours, condition shapes, moving average, PNG, dashboard); state `ils_plot_mb`.
  6.10.0: these are "Additional graphs" (hidden until "+ Additional graphs"; closed = the calculation tables X–Y). Tests: `tests/test_mass_balance.py`.
- Online table column **Condition** (v6.9.4, all processes, `onlineConditionOf` in online_analysis.js): DOE Condition No. of
  the reactor's window containing the line time (latest start wins), blank outside; bypass lines "Block-1: 2, Block-2: 1".
- Condition window per reactor: Start → End, else Start + Duration, else next condition of the reactor, else end of data;
  bypass lines = Reactor 0 with GC values inside the condition's window (parallel blocks share them); bypass lines stay
  the bypass with the Reactor Map ON. Side panel next to the table; Conversion basis collapsed at the bottom.
  Errors: no DOE condition, no bypass line in a condition, IS peak missing.
- R08 + `RunPlan_MassBalance_SS_filled.xlsx`, Argon: Block-1 C1 44 lines 5.1572 / 95.9625 mol%, 9.2933 wt%, R1 0.1267 g/h;
  Block-2 C1 36 lines 5.0994 mol%, R5 0.2520, R6 0.2455 g/h. Offline 6.4.3 → 6.5.0 package: `upgrade/6.5.0_general_mb/`.

## Online Analysis units (v6.8; General_MB only since v6.9) — `backend/services/online_units.py`, `/api/online-units`
- Units selector on the Online Analysis table: **Normalised mol%** (the imported ESTD values), **Mass flow rates (g/h)**,
  **Volumetric flow rates (Nl/h)**, **TOS carbon of each molecule (g C/h)**. Formulas of the MassBal workbook (Ver2.2,
  R#_MB / Gas / Run_Plan), argon = internal standard, y = ESTD mol% of the injection:
  F_r = 01i14FI01 · FIC_r / ΣFIC (Gas!B12); F_Ar,r = F_r · w_Ar (Gas!G20); m_i = y_i·MW_i/(y_Ar·39.948) · F_Ar,r (rows 52-80);
  V_out = FIC_r[NmL/h]/1000 · y_Ar,feed / y_Ar, V_i = y_i/100 · V_out (rows 86-116; the workbook's D86 mixes g/h and NmL/h:
  159.7 Nl/h for 3 Nl/h feed, so the argon balance it intends is used); C_i = 12.011 · nC_i / MW_i · m_i (rows 121-150).
- **MWs and carbon atoms come from the Run Plan (6.9.1)**: `molecular_weights` = tbl_MW rows, then gas-table rows, then
  liquid rows (`molecular_weights_from_feed`, same order as online_analysis.js); `component_table` / `resolve_component`
  match names without case/spaces/hyphens (`NAME_KEYS`: Hydrogen=H2, CH4=Methane, n-Butane=Butane …). The built-in
  `COMPONENTS` (workbook R#_MB columns B and AD) only fill gaps, labelled "built-in … (not in the Run Plan)"; no MW
  anywhere → `ERROR: no MW for X – add it to the Run Plan (Feed → Molecular weights)`; basis `mw_missing`, `mw_built_in`.
  The MWs are backend-only: the Run Plan page does not display them (user's choice). Feed gas MWs (Run_Plan row 37) give
  w_Ar from the Run Plan Feed → Gas feed composition (Argon mol%; 'Other' has no MW and adds no mass, as in the workbook).
  **Everything comes from the export and the Run Plan (v6.8.3): no inputs on the page.** The collapsed "Conversion
  basis" block under the table is read-only (Ar mol% / wt% from the Run Plan, flow sources, formula, MW table); it opens
  in red and says what is missing in the Run Plan (Argon in Feed → Gas feed composition; DOE gas flows).
  TOS from the Run Plan Feed Cut-In (else the first record).
- Gas feed of a line: the export line (01i14FIC0r [NmL/h], 01i14FI01 [g/h]) → else the Run Plan DOE condition running at
  that time ("Total gas (Nl/h)" × 1000, older files "Gas Flow (NmL/h)"; start ≤ t < end, no end = open). Argon to the
  reactor: with 01i14FI01 and Ar wt% as in the workbook; otherwise from the volume, F_Ar,r = FIC_r/1000 / 22.414 ·
  y_Ar,feed/100 · 39.948 (0 °C; same quantity, agrees with the workbook within 1 %). Column "Flow source" per line. GC
  exports without flow columns (e.g. `R3-C2-S1_9-06-23.txt`) need the DOE gas flows. `ESTD_Etylene` = Ethylene (`ALIASES`).
- With flows on the export each line uses its own 01i14FI01 / 01i14FIC0r (else 02i2FIC0r); Reactor from `Sampled_reactor` or the Reactor Map
  (1, 1.0, "R1"). Status per line: OK or `ERROR: …` (bypass / no reactor, no argon peak, no gas feed to Rr, no GC values,
  feed argon not set). Converted rows are not stored (the unit and hidden columns are, in
  `dhaOnlineState`). Loader fix: `ESTD_C6 Above` = `Area_C6 Above` when `Conc_C6 Above` is empty (export column shift).
- Tests: `tests/test_online_units.py` reproduces R6_MB mass and carbon flows of `tests/fixtures/online/R6-C1-S1-MassBal_Ver2.2.xlsx`
  exactly and runs the R08 export (`tests/fixtures/online/Result_R08-…txt`) with `RunPlan_MassBalance_SS.xlsx`.

## Mass Balance rebuild — decisions and what comes later
- **Liquid feed analysis is not part of the Run Plan.** In the Mass Balance the liquid (Carbon, Hydrogen, MW, density of
  the liquid feed / product) comes later with the liquid product data (as the workbook's Liq sheet: TLP mass, HC and
  aqueous phase, C wt% of the product). Do not ask for it in the Run Plan and do not flag empty Feed E6:E8 as missing
  for Mass Balance runs. The Run Plan gives: Ar / feed gas composition, DOE gas (and liquid) flows per condition and
  reactor, Feed Cut-In.
- Done: Online Analysis units (g/h, Nl/h, g C/h) with gas feed from the export or the Run Plan DOE, Ar from the Run Plan.
- Done (6.9.5–6.9.10): liquid product entry (Online → Liquid), ZMB pump check as liquid feed, mass balance closure, carbon
  balance, conversion / selectivity / yield of any component (Calculation → Mass Balance), mass balance plots.
- Next: check the numbers against a past run with a finished MassBal workbook; mass balance tables in Summary Dashboard
  "Add table"; open decisions in `documentation/MassBal_Workbook_Reference.md` §10.4 (mixed-gas MW basis, outlier rule).
- Ar in feed gas: the workbook uses the verified Ar (Gas!I35, e.g. 4.3 mol%), Run Plans may hold the target (5 mol%) →
  16.8 % difference; the verified value belongs in the Run Plan gas composition (nothing is typed on the Online page).

## Working conventions seen in this codebase
- Process gates: `window.ILSProcess.isReforming()` / `isGeneralMB()`; Isomerization is the default. One Run Plan
  template for all processes.
- Make previous versions recoverable (versioned folders, `backups/<date>_<topic>/`); record changes in
  `CHANGELOG.md`, `README.md` and, for reforming, `REFORMING_PROGRESS.md`.
- Errors are shown explicitly in tables rather than silently replaced with zero.
