## 6.14.3 (2026-12-02) — DOE editor fills the width
- Documentation updated to 6.14.3: Developer Guide §5.8 (editor layout, Feed tab), user documentation §6 (Feed tab, DOE
  editor), picture guide re-captured (DOE editor step, new Feed tab).
- The editor table stretches over the whole card again (no empty space on wide screens) and its boxes fill their columns;
  every heading is centred over its column, with the values centred under it (comments left-aligned). The global
  1450 px minimum table width no longer applies to the editor, so it also fits a 1366 px screen; the Comment column grows
  with the screen.

## 6.14.2 (2026-12-02) — alignment fixes
- **DOE editor:** headings sit over their columns and R1 (the first row of a condition) is aligned like R2–R8 — the page's
  global table rules right-align / centre cells by position, and the rowspan "Cond." cell shifted the first row; every
  editor cell is now set explicitly. The editor has the card's margins; the table no longer stretches its columns; the
  Catalyst drop-down shows the full name.
- **Online → Liquid:** text and date columns left-aligned like their headings, numbers right-aligned; headings wrap and the
  date boxes are narrower, so the table fits a 1366 px screen ("Ready for" no longer cut off).

## 6.14.1 (2026-12-02) — DOE editor: comments, optional fields, detection on request; cleaner Feed tab
- **DOE editor:** the Status column is replaced by a **Comment** per reactor (written to the DOE "Remarks"); a required
  field left blank is outlined red instead (the summary counts them; the caution box still lists them).
- **Detection from the operating data is an Advanced feature:** collapsed under **Advanced ▾**, runs only when
  "Detect conditions" is pressed; the automatic auto-fill and the note on Online Analysis are removed (importing operating
  data never changes the DOE). `doe_editor.js` is no longer loaded on the Online page.
- **General_MB:** the Total gas column of the editor is replaced by **Catalyst** — a drop-down per reactor with the Plan's
  catalysts (default = the reactor's Plan catalyst), written to the DOE "Catalyst" column. Total gas stays available under
  More fields (the workbook's value is kept).
- **+ More fields:** optional columns (LHSV / WHSV, H2/Naphtha or GoR, Total gas, Catalyst / H2) — a typed value replaces the
  calculated one — and **your own fields** (named by the user, written as extra DOE columns, removable).
- Compact editor (fixed input widths, the Online/Offline switch stays visible); the calculated DOE table below the editor
  is collapsed behind "Show the calculated DOE table" (localStorage `ils_doe_matrix_open`).
- **Feed tab redesign:** feed ID, description and text properties in one identity line; the numeric properties in one
  strip; empty tables collapse to a one-line card; group-type summary with a stacked bar and coloured rows; compact tables.

## 6.14.0 (2026-12-01) — DOE editor, DOE auto-fill, sync from sub-folders, merge for every process
- **Fix: OneDrive sync "Nothing to load" on Run Plan and Online.** The sync only looked in the top folder and only for a
  Run Plan named "RunPlan…". Now the synced folder and 3 levels of sub-folders are searched
  (`sync_source.folders`, `SEARCH_DEPTH`); the Run Plan is the newest RunPlan*.xlsx, else any .xlsx with the sheets Plan and
  DOE (read from xl/workbook.xml); the online exports are the folder holding the most .txt exports (a Date/Time column),
  ZMB exports left out; several exports → the folder is given and merged on import, signature over all of them. The bar
  says what it looked for when nothing is found. Isomerization / General_MB use the other one's folder until they set their
  own. Reforming uses the same search (`backend/reforming/sync_source.py`).
- **Fix: merging exports on Online Analysis works for every process** (was Reforming only): `frontend/js/online_merge.js`
  (replaces `reforming_online_merge.js`), `POST /api/merge-online`, `POST /api/browse-online-folder`, state
  `ils_online_source`. A folder without exports uses its sub-folder with the most; exports without a GC Date/Time column
  merge by Date/Time.
- **DOE editor** on Run Plan → DOE (`frontend/js/doe_editor.js`, state `ils_doe_editor`): one table per block, one row per
  reactor; values typed in the block's first online reactor go to every reactor of the block, per-reactor overrides,
  online / offline switch per reactor and condition, Status OK / Missing, + Add condition, delete, Reset to the Run Plan
  file. Writes `runPlanDashboardState.doeData.rows` with the workbook's columns (Duration, H2 NLPH = g/h ÷ 2 × 24.041,
  Total gas, Liquid flow, LHSV, H2/Naphtha or GoR, Check, Catalyst). Edited conditions stay when the workbook is loaded
  again (`run_plan.js processFile` → `ILSDoe.onFileLoaded`).
- **DOE auto-fill from the operating data** (`backend/services/doe_infer.py`, `POST /api/doe/infer`): conditions per block
  from 10i1/10i2 TIC02 / PIC01 and the reactor flows 01i14FIC0r, 10i1/10i2FIC0k, 02i2FIC0r (damaged values scaled back,
  noise of unfed reactors ignored, blips / ramps / pauses handled). On Online Analysis (switch on the DOE tab, localStorage
  `ils_doe_autofill`) conditions the DOE lacks are added (flows unchanged since the previous condition keep its DOE
  values), blank values filled, T / P differences reported; Undo and "Turn auto-fill off" in the green note; the Online
  table's Condition column updates. Run 19: conditions 1–5 found within one line of the hand-made DOE, condition 7
  (490 °C from 26.11 09:20) added; Reforming calculation still without ERROR cells.
- **Caution box**: Next (or the menu's Offline entry) on the Run Plan page with an incomplete DOE asks: Fill the DOE /
  Continue without the DOE / Cancel.
- Guide steps for the DOE editor and the Folder button; Developer Guide §5.8 (formulas and rules), changeable values,
  user documentation §6.2. Tests: `tests/test_doe_infer.py`, sync / merge tests extended (81 tests).

## 6.13.0 (2026-12-01) — Isomerization yields with the carbon balance; developer guide; final documentation
- **Calculation fix (Isomerization / General_MB yield table):** the Base table set `Naphtha_in = Carbon_out/(Carbon/100)`
  with `Carbon_out = Naphtha_out·Carbon/100`, i.e. Naphtha_in = Naphtha_out, so wof% = wt% and H2_Consumption = 0 for
  every sample. The yield table now follows the reactor sheets of the team's isomerization workbook (Reactor1–8):
  carbon of the naphtha = Σ carbon fraction × wt% (`CARBON_FRACTION`), ratio = feed Carbon / carbon of the naphtha,
  wof = wt × ratio, Naphtha_in = Naphtha_out · carbon of the naphtha / feed Carbon, H2_in = H2_out + Naphtha_in ·
  H2_Consumption/100, LHSV = Naphtha_in / feed density / catalyst volume, H2/Naphtha (mol) at the inlet; naphtha out with
  the sample's DHA molecular weight. New columns: Carbon_naphtha, Naphtha_out/Naphtha_in, n-C6/C7/C8 conversion, ten
  selectivities, H2_out, Naphtha_out, Naphtha_in, H2_in, LHSV, H2/Naphtha. The Base table takes Carbon_out / Naphtha_in /
  Naphtha/H2 back from the yield calculation (`base_updates`; blank until a DHA sample is paired). wof% needs no GC line;
  the balance columns say "ERROR: no GC line within ±1 h", a line with H2 + N2 ≥ 100 vol% says "no naphtha on the GC line".
  All reference values in `backend/calculations/isomerization_reference.py`.
- **Checked against the workbook:** every value of all 66 sample columns of Reactor1–8 (`tests/test_isomerization_yield.py`,
  fixture `tests/fixtures/isomerization/rheinland_reactor_sheets.json`). Workbook mistakes found (the dashboard keeps the
  consistent formula; listed in the Developer Guide §9): row 84 n-C6 conversion uses the wof% (ratio applied twice);
  Reactor8 rows 89–91 divide by rows 47–49 instead of n-Hexane; Reactor7 row 79 `=SUM(#REF!,…)`; the first column uses
  273/293/22.4 instead of 0.0416 and has no yields.
- **Developer Guide** (`documentation/ILS_Developer_Guide.md` / `.docx` / `.pdf`, built by
  `scripts/docs/make_developer_guide.py`): architecture and data-flow diagrams, code map, every formula of the three
  processes with its workbook cell, every changeable value (constants, carbon fractions, windows, tags, template cells) with
  the file and test to touch, recipes for common changes, workbook differences.
- User documentation, picture guide (screenshots at 6.13.0, Reforming merge and Reactor calculations, General_MB additional
  graphs), README and ILS.md updated. 74 tests.

## 6.12.1 (2026-11-27) — Reforming: details hidden until "Show details"
- Online Analysis: the merge panel (files, duplicates, gaps) is hidden; "Show details of the merged operating data (n
  files)" opens it, "Hide details" closes it.
- Reactor calculations: the information line (feed constants, calibration, markers) and the Data checks box are hidden;
  "Show details (n checks)" next to Export CSV opens both (kept open when another reactor is chosen).

## 6.12.0 (2026-11-27) — Reforming: operating data from many exports, merged automatically
Isomerization and General_MB are not changed (Reforming files only; shared files get cache-buster bumps, one guide step
and one saved-state key).
- **Online Analysis takes a folder** (Reforming): the path box (or the new **Folder** button, or the OneDrive sync) gives
  the folder with the server's operating exports (.txt); **Import** merges every export in it
  (`backend/reforming/operating_merge.py`, `POST /api/reforming/merge-operating`) into one file under
  `data/operating_merged/` and imports that with the page's own import. Rules: one line per operating record
  (Date/Time); the same line in several files → the copy with readable numbers wins (exports with locale-damaged values
  such as "18.501.102" or "699.508" barg lose), then GC areas present, Sampled_reactor 1-8, more numbers, newer file; a
  0 / blank Sampled_reactor takes another copy's label; GC-only rows once, dropped when an operating line has the same
  injection (±5 s); sorted by GC Date/Time; other .txt files are listed and skipped. Several files: paths separated by
  ";". One .txt: imported as before. Importing again (or a sync) merges again, so new exports are picked up.
- A green panel lists the files, lines used per file, duplicates left out, damaged copies, GC-only rows and every
  period no export covers.
- OneDrive sync (Reforming): the Online page syncs the folder of exports (signature over all of them) instead of the
  newest .txt only; DHA scan in the synced folder accepts `.XLS` on Linux / Docker.
- Calculation: DHA samples inside a pause of the operating data show "No operating data for this period (… → …)"
  instead of an ERROR (Reactor filter group "No operating data yet / in a gap"); Data checks list the pauses (with the
  DHA samples in them) and lines whose reactor breaks the GC sampling cycle (e.g. R6 after R6).
- Checked on run 19's exports (Result_3, _10, _24_1, _33, _34_1): 81 lines, values equal to the hand-merged
  Result_34_1_2 (only Excel's dropped trailing zeros differ), reactors equal to the hand labels on every line; Base table
  and Summary without ERROR cells. Tests: `tests/test_reforming_operating_merge.py` (71 tests).

## 6.11.3 (2026-11-27) — Reforming: running experiment, hand-completed operating data
Isomerization and General_MB are not changed (Reforming files only; shared files only get cache-buster bumps).
- **No GC areas needed**: the GC writes ESTD = Area × response factor (H2 5.63044e-6, N2 2.09541e-7, identical on every
  line to 1e-6), so a line without Area_H2 / Area_N2 takes its H2 / N2 vol% from ESTD ÷ factor with the workbook's
  calibration — the same values as from the areas (factor taken from the file's own lines, else the default). Before,
  these lines gave "ERROR: no Area_H2" and a chain of errors (naphtha out / feed / LHSV / yields).
- **Rows without Date/Time** (GC values pasted as a row of their own) are not operating lines: they no longer take a DHA
  sample from the real line (23.11 08:28 "GC line without Sampled_reactor").
- **The last DOE condition carries on** after its planned End for a reactor (the DOE is updated when a condition changes,
  not for every new line); marked "c" on the reactor sheet. Before: "no DOE 'N2 dilution flow'" on new lines.
- **DHA samples after the end of the operating data** show "Waiting for operating data (the .txt ends …)" (own Reactor
  filter group, "—" in the calculated columns) instead of a red ERROR; they are calculated as soon as a newer .txt is loaded.
- **Same file name, new content** (a newer export saved over the old one, Sampled_reactor filled in): the cached GC
  lines and reactor calculation are keyed on the content of the loaded Online Analysis state, so they are read again
  (the Summary showed "Bypass" for lines the Base table already had as R2 / R6).
- **Data checks** box on the Reactor calculations tab: rows without Date/Time, a GC Date/Time on two lines, GC times
  before their Date/Time, lines from ESTD, lines after the last condition, non-numeric T / P values, DHA samples after
  the operating data. Naphtha feed names the real missing input (it said "feed Carbon missing" when the GC was missing).
- Reforming DHA folder scan accepts `.XLS` on Linux / Docker (Windows already did).
- Tests (66).

## 6.11.2 (2026-11-23) — Reforming: fixes from a full run (Result_34.txt)
Isomerization and General_MB are not changed (Reforming files only; shared files only get cache-buster bumps).
- **Lines exported with Sampled_reactor 0**: from 20.11.2026 08:00 the operating export labels every line 0 although the GC
  kept sampling R2 / R6, so only 17 lines per reactor were calculated and the later DHA samples had no reactor. A line
  labelled 0 (or blank) whose GC shows naphtha (≥ 2 vol% from the H2 / N2 areas) now takes the reactor of the GC's sampling
  cycle (the repeating R2, R6, R2 … before it); real bypass lines (H2 + N2 only) stay the bypass
  (`reactor_calc.assign_reactors`, also used for the Offline Active Reactor through `/api/reforming/operating-data`
  column "Reactor (assigned)"). Checked: 56 of 56 lines get the reactor the mentor's workbook gives them; 28 lines per
  reactor; the Offline page now shows R2 28 / R6 27 samples instead of ERROR.
- **Pre-run lines**: GC lines before the Feed Cut-In that have no DHA sample (drying / reduction, no DOE condition) are
  left out of the reactor sheets and the Base table (they gave a page of ERROR cells). A line just before the reactor's
  first DOE condition uses that condition's N2 / H2 flows (the workbook's first column).
- **Tables**: Offline Table-1/2/3 header row stays visible when scrolling (the Properties table kept only "File Name");
  Reactor calculations header stays above the sticky Parameter column (the body was painted over it); blank cells explain
  themselves — "—" with a tooltip for yields before the yield start (12 h after cut-in, blank in the workbook too) and for
  a GC line without its DHA sample (instead of ERROR); `*` marks lines whose reactor came from the GC cycle.
- Tests for the reactor inference and the pre-run rule (62 tests).

## 6.11.1 (2026-11-23) — Reforming: feed carbon normalised as the workbook
- The reactor calculation uses the feed Carbon wt% as the workbook does: CHN Carbon normalised with Hydrogen,
  100·C/(C+H) ('Blend Feed Properties' H9 → the reactor sheets' D2; 85.33 / 14.89 → 85.1427 wt%). Before, the Run Plan
  Carbon was used as typed (a measured, not normalised value gave a naphtha feed ~0.2 % low). Shown on the Reactor
  calculations tab and in the export notes. Per-component carbon factors (sheet column C) were already the workbook's.
- Re-checked against Reactor 2 and Reactor 6 with the measured 85.33 / 14.89 in the Run Plan: same result as 6.11.0
  (all yields equal). Test added (60 tests).

## 6.11.0 (2026-11-23) — Reforming as the mentor's workbook (ILS_Chemical Validation_Reforming, Method 2)
Isomerization and General_MB are not changed (Reforming-only files; shared functions wrapped from Reforming code).
- **Reactor calculation** `backend/reforming/reactor_calc.py` + `POST /api/reforming/reactor-calc`: the "Reactor n
  (catalyst)" sheets for every reactor, one result per GC line (rows 19–252: duration, run length, P, T, LHSV, H2/Naphtha,
  N2 / H2 / naphtha vol% from the GC areas, MW, carbon of the naphtha, H2 / naphtha out, naphtha feed, Naphtha/H2, RON, SG,
  90 components wt% and wof%, group types, H2 generation, Gas Yield C1-C4, C5+, totals, group types wof%, inlet ratios).
  Constants from the Run Plan (Feed Carbon / MW / density, Plan catalyst volume, DOE N2 dilution and H2 flow of the
  line's condition, Feed Cut-In of the block); temperature / pressure by block (10i1TIC02 / 10i1PIC01, 10i2TIC02 /
  10i2PIC01); GC calibration H2 (Area − 180057)/179209, N2 (Area − 5710532)/4716081; yields from 12 h after cut-in
  (adjustable). Verified cell by cell against Reactor 2 and Reactor 6 of the workbook (≈12 000 cells equal; the only
  differences are the workbook's own exceptions: 2 ml catalyst volume typed in LHSV from column O, N2 3.78 / 4.7 typed in
  two R6 columns, a different gas constant in the pre-cut-in column).
- **Calculation**: new tab **Reactor calculations (wt% · wof%)** (reactor select, row sections, "Yields from" h, decimals,
  CSV); the **Base table** shows the sheet's per-line values (corrected H2 / N2, Naphtha/H2 = Naphtha%·MW(DHA)/(H2%·2),
  naphtha feed, LHSV, ratios) — it used the GC ESTD values (text in these exports) and the feed MW;
  the **Component Summary** adds Run length, Temperature, Pressure, LHSV, ratios, naphtha feed, H2 generation, Gas Yield,
  C5+, Total, group types wof%, totals.
- **Plots**: those summary columns are X / Y choices (temperature, pressure, run length, LHSV, H2/Naphtha …).
- **Export Complete (Reforming)**: only Run Plan Feed / Plan / DOE / Pre-run, Offline Table-1/2/3, Online Analysis (the
  whole .txt, `POST /api/reforming/operating-table`), Final Raw_Data, one sheet per reactor (workbook layout: Parameter,
  Unit, Carbon wt%, one column per GC line, constants on top), Plots.
- Tests: `tests/test_reforming_reactor_calc.py` (synthetic data, formulas written out; 59 tests).

## 6.10.3 (2026-11-20) — Export Complete: "Final Raw_Data" tab for Reforming
- The Export Complete workbook of a Reforming run ends with a **Final Raw_Data** tab holding the same data as the
  Reforming **Export Complete CSV**: every operating record of the online .txt (all valid columns) with the DHA sample of
  its GC line joined (DHA Date/Time, the six families × C1–C15, Total, Molecular Weight, RON, Carbon, Hydrogen, Specific
  Gravity), DHA samples without a record kept; the CSV's two header rows (names, then C1…C15 / wt%) start at A1, all
  rows (no date filter), numbers stored as numbers, dates as written in the file. Listed on the Summary sheet; when the
  DHA data or the operating file is missing the tab says what to import.
- The join moved to `reforming_reactors.js` (`fetchOperating`, `completeTable`) and is used by both the CSV and the tab
  (checked identical: 172 rows × 107 columns, 0 differing cells); Export Complete loads that module on Plots / Summary
  Dashboard. `excel_export_service.py`: optional second header row (`subheader`). Isomerization / General_MB workbooks
  are unchanged. Test added (55 tests).

## 6.10.2 (2026-11-20) — Reforming with many reactors (catalyst and inert)
Reforming was built for one reactor; experiments now run several reactors in parallel, inert ones included. Every
reactor of the experiment is now shown. Isomerization and General_MB code is not changed (the Reforming scripts return
at once in those processes; shared functions are wrapped from Reforming code only in Reforming mode).
- New `frontend/js/reforming_reactors.js` (shared by the Offline and Calculation pages): reactor of each DHA sample from
  its GC line in the operating data (6.10.1 rule), block of the reactor (DOE Block, else R1–R4 / R5–R8), Feed Cut-In of
  every block from the saved Run Plan (pre-run "Feed cut-in", else the block's first DOE start; a typed Plan "Feed
  Cut-In" applies to every block). Without operating data the reactors of the Run Plan (loading plan, else DOE).
- **Offline Analysis**: the Active Reactor column of the Reforming tables uses that assignment (it used the nearest
  online Date/Time, which is usually the next reactor's line); Feed / Bypass / ERROR text otherwise.
- **Calculation table**: Reforming CARBON_TABULAR and Component Summary get a **Reactor filter** listing every active
  reactor (also inert ones without samples yet), Feed / bypass and ERROR rows; TOS of each sample counts from the Feed
  Cut-In of its reactor's block; the **Base table** Condition of a GC line is the DOE row of its own reactor.
- **Plots**: every reactor is plotted (colour = reactor); feed / bypass samples and samples without a known reactor are no
  longer drawn as R1; the Date text column is no longer offered (or defaulted) as the Y axis.
- Still one Base-table temperature tag for every Reforming reactor (`10i2TIC01`, chosen for the R1 run): to be set per
  reactor once the bed-temperature tags of the other reactors are known.

## 6.10.1 (2026-11-20) — Reforming: each DHA sample gets its own reactor (parallel reactors, e.g. R2 and R6)
- **Bug:** every Reforming DHA sample was labelled with the first active reactor of the Run Plan (e.g. R2), so the
  samples of a second reactor (e.g. R6) showed as R2 in the Calculation table, the summary, Plots and Export Complete;
  their Condition stayed blank when the two reactors ran different conditions at the same time.
- **Fix** (`reforming_carbon_table.js`): each sample takes the reactor of its own GC line in the operating data (.txt of
  Online Analysis): DHA file time = GC Date/Time, -10…+60 min, closest pairs first, each line used once (the rule of
  Export Complete CSV). The lines (GC Date/Time + Sampled_reactor) are read once per file
  (`/api/reforming/operating-data`, cached in `ils_reforming_reactor_lines`, saved with the run). Condition = the DOE
  row of that reactor (Reactor ID) whose window contains the sample. Bypass lines → Condition "Bypass"; no GC line →
  `ERROR: no GC line …`; without the operating data and several active reactors → `ERROR: reactor unknown …` (one
  active reactor → that reactor, as before).
- `backend/reforming/operating.py`: rows always carry `GC Date/Time` and `Sampled_reactor`; the file is also read off
  Windows (cp1252 fallback; the `mbcs` code page only exists on Windows).
- Test: `tests/test_reforming_reactors.py` (54 tests).

## 6.10.0 (2026-11-19) — Easier first use: floating guide and Next, OneDrive sync for every process, additional graphs, Export Complete
- **Guide button moved** from the header to a round **?** at the bottom right of every page (`guide.js`, `guide.css`).
- **Next →** next to it opens the next page of the workflow: Run Plan → Offline Analysis → Online Analysis → Calculation
  table → Plots (General_MB: ZMB after Online, Mass Balance after the Calculation table; Runs → Run Plan). Tour texts
  updated (`window.ILSGuide.workflow()` / `nextStep()`).
- **Menu order**: Runs → Run Plan → Analysis → Calculation → **Plots → Data Integrity** → Summary Dashboard → History.
- **OneDrive / SharePoint sync for Isomerization and General_MB** like Reforming: `frontend/js/data_sync.js` replaces
  `reforming_sync.js` and adds the bar to the Run Plan, Offline, Online and ZMB pages for every process;
  `backend/services/sync_source.py` + `GET/POST /api/sync-source?process=…` (one folder per process in
  `config/sync_sources.json`, set with Change folder) finds the DHA .XLS folder, the online export, the ZMB export and the
  RunPlan .xlsx, with a signature per item for Auto-sync. The Reforming sync also finds a RunPlan .xlsx now.
- **Plots: + Additional graphs** — the page opens with the standard X–Y plot; the button shows the extra chart types:
  Group type (PIONA) per sample, Carbon-number distribution of one sample (as measured / normalised), Average per
  condition and reactor (all processes) and, for General_MB, the mass balance graphs (the Data / Chart / Component / Value
  / Basis / Reference row of 6.9.10 is hidden until a mass balance graph is chosen). State `ils_plot_extra`.
- **Export Complete** (`frontend/js/export_complete.js`, Calculation pages, Plots, Summary Dashboard): one Excel workbook
  with a Summary sheet and one sheet per Run Plan, Analysis, Calculation and Plot table; sheets without data say where to
  import it; the plot on screen and the Summary Dashboard plots are embedded as images (`excel_export_service.py`: titles,
  notes and images, without Pillow). The Reforming CSV button is renamed **Export Complete CSV**.
- Tests: `tests/test_sync_and_export.py` (6 tests, 53 in total).

## 6.9.11 launcher fix (2026-11-18) — run_dashboard.bat after the private Python is downloaded
- Offline pip for the downloaded Python: the pip wheel path came out empty ("can't open file '…\pip'") and newer pip
  refuses to install itself from its wheel ("To modify pip, please run … -m pip"). The launcher now unpacks the pip
  wheel into the runtime and checks `python -m pip`.
- pip now uses the Windows proxy settings (as the PowerShell download of Python already does), so a company proxy
  that let Python download no longer blocks the package install.
- Offline package `ILS_wheels_win.zip` (built by `scripts/make_wheels.sh`): unzip the "wheels" folder next to
  run_dashboard.bat and nothing is needed from pypi.org or bootstrap.pypa.io. The error messages point to it.
- Tested under Wine from a freshly downloaded Python 3.12: pip, all packages, the import check and the dashboard start.

## 6.9.11 (2026-11-17) — Step-by-step guide and picture guide
- **"? Guide" button on every page** (`frontend/js/guide.js`, `css/guide.css`, loaded by navigation.js; also on the Runs
  page): highlights the controls of the page one by one with a short explanation (Next / Back, arrow keys, Esc). The
  Online page has a separate tour for the Liquid tab; steps of other processes or hidden tabs are skipped. On the first
  visit of a page a small box offers the guide ("Start guide", "Not now", "Don't show again").
- **Step-by-step picture guide** `documentation/ILS_Dashboard_Picture_Guide.docx` (25 pages): one page per step with a
  screenshot, numbered markers on every control and the matching explanation, for Getting started, Isomerization (10
  steps), Reforming (3) and General_MB (8). All data in the screenshots is blurred. Built from the same texts as the
  in-app guide (`scripts/docs/`).
- User and technical documentation: Guide button mentioned, version history.

## Documentation: formula reference (2026-11-13, v6.9.10)
- `documentation/ILS_Dashboard_Documentation.docx` gets **Section 10 Formula reference** (16 pages in total): every value of
  the dashboard as a Word equation (49 equations) with a symbol table (meaning, where it comes from) and "how to get it":
  10.1 Run Plan (planned flows, condition windows, TOS, pre-run timeline), 10.2 Offline and Calculation table (Base table,
  Yield wof%, lumps), 10.3 Online internal-standard flows, 10.4 Liquid tab and ZMB pump check, 10.5 Mass Balance (averages,
  gas feed per component, mass and carbon balance, basis, conversion, selectivity, yield, yield wof%, lumps), 10.6 Plots
  (moving average) and Data Integrity (robust score). Technical sections renumbered 11–15.

## Documentation update (2026-11-13, v6.9.10)
- README rewritten for the current dashboard: workflow table, processes, Run Plan, Analysis (Offline, Online Gas / Liquid,
  ZMB), Calculation (tables, Mass Balance), Plots and Summary Dashboard, saving, Windows / Docker start, tests.
- ILS.md: tests, layout (mass balance files, documentation), state keys `ils_mass_balance_state` / `ils_plot_mb`, ZMB pump
  check as liquid feed, status and next steps of the mass balance.
- `documentation/MassBal_Workbook_Reference.md` §10: inputs, calculations and decisions with their status in v6.9.10.
- New `documentation/ILS_Dashboard_Documentation.docx` (user and technical documentation v6.9.10, no confidential data):
  condition column, Liquid tab, ZMB, Mass Balance page (reactor and component tables, definitions), mass balance plots,
  updated modules, tests, troubleshooting, version history and glossary.

## 6.9.10 (2026-11-12) — Mass Balance tables as simple as Isomerization; mass balance plots
- Calculation → Mass Balance is now one plain page like the Isomerization calculation table (no cards, tabs or charts):
  - **Reactor table**: one row per sample and reactor with TOS, GC lines, carbon in / out (gas, liquid), carbon balance,
    gas-phase carbon balance, gas / liquid feed, gas / HC / aqueous product, mass balance, carbon in the liquid and the
    conversion of the reference reactant. Internal standard, GC lines averaged and reactor filter in the header; Export CSV.
  - **Component table**: Components, Reference and Values filter menus (as the Offline Analysis component filter) and a
    basis select (carbon / mass / mole); columns grouped per component; Export CSV. Missing inputs show as ERROR text,
    formulas with the numbers on hover.
- Plots (General_MB): new row **Data** (mass balance per GC injection, per sample, or the calculation tables), **Chart**
  (X–Y, Carbon in → out, Selectivity / yield by component), **Component**, **Value** (conversion, selectivity, yield,
  yield wof%, in, out, net), **Basis** and **Reference reactant**. The X–Y chart is the normal scatter (reactor colours,
  condition shapes, moving average, axis limits, Export PNG, Add to Dashboard); X can be TOS or any other value
  (e.g. selectivity vs conversion). Bar charts use the components chosen on the Mass Balance page.
- New `frontend/js/mb_core.js`: the chemistry-independent engine shared by both pages.

## 6.9.9 (2026-11-12) — Mass Balance for any chemistry (Isomerization-style component table)
- Nothing on the Mass Balance page assumes acetylene → ethylene any more. Like the Isomerization tables, it lists every
  component and you choose what to look at:
  - **Components** picker (search, All / None / Default) grouped as reference reactant(s), in the feed, formed, liquid
    ("Liquid hydrocarbons": liquid feed in, HC product out) and carbon-number lumps of the gas ("Gas C2", "Gas C4+" …).
  - **Reference reactant(s)** (one or more): selectivity and yield are relative to what they convert / feed.
  - **Show**: In, Out, Net (out − in), Conversion (only for consumed components), Selectivity (net formed ÷ reference
    converted), Yield (net formed ÷ reference fed), Yield wof% (out ÷ total feed, mass, as the Isomerization yield table).
  - **Basis**: Carbon (g C/h), Mass (g/h), Mole (mmol/h).
  - **Rows**: Samples × reactors (columns grouped per component, first three columns fixed while scrolling) or the
    components of the selected sample (columns per reactor).
  - Click any % to see its formula with the numbers; Export CSV.
- Default reference and product come from the data (largest net carbon consumed / formed), so R08 still opens on
  acetylene → ethylene, and another chemistry opens on its own molecules.
- Reactor cards: carbon balance, conversion of the reference, selectivity and yield of the first selected product, mass
  balance, gas-phase carbon balance, carbon recovered in the liquid. The workbook-specific rows (ethylene selectivity on
  Nl/h, C4+ yield) and the fixed product groups were removed from the page; "Gas C4+" etc. can be picked as lumps.
- Tabs: Components, Balances (carbon, mass, carbon recovered · basis), Summary (all samples), Per GC injection (conversion
  of the reference and selectivity of the selected products per injection).
- Saved with the run: "Calculation · Mass Balance summary" and "Calculation · Mass Balance components".

## 6.9.8 (2026-11-12) — Mass Balance: tables use the full width
- C-Balance tab: the long single table is now nine cards side by side (three per row on a wide screen): Carbon balance,
  Mass balance, Conversion · target product, Carbon selectivity by product, Carbon yield by product, Reactant and product
  flows, C4+ (now also "C4+ in liquid feed" and "C4+ in liquid product" as the workbook counts them), Carbon recovered,
  Basis (condition, TOS, GC lines, first / last line). Result rows are shaded, balances shown as green / amber / red pills;
  click a result to see its formula.
- Summary (all samples): grouped header (Sample · Balances · Conversion, selectivity, yield · Carbon flows · Carbon
  recovered), wrapped column titles so all columns fit the width, balances as pills, "needs liquid" instead of ERROR
  (full message on hover).
- Tables on the page are full width.

## 6.9.7 (2026-11-12) — Mass Balance: tables only
- Calculation → Mass Balance keeps the reactor cards and shows the calculated values as tables; the charts were removed
  (plots belong on the Plots page). Tabs:
  - **C-Balance**: the workbook sheet per reactor (sample, condition, TOS, GC lines; carbon in / out; carbon and gas-phase
    carbon balance; mass balance; C4+; conversion, selectivity and yield of the target product, workbook Nl/h
    selectivity), plus reactant and product in / out, carbon converted, **carbon selectivity and carbon yield per product
    group** (Ethylene, Ethane, Methane, C3, C4+ gas, CO + CO2, Liquid net, Not in the gas product) and the carbon
    recovered in gas / liquid.
  - **Summary (all samples)**: one row per sample and reactor with every figure, including the carbon flows and splits.
  - **Summary per GC injection** (workbook Summary "by TOS"): gas-phase carbon balance, conversion and selectivity of
    every injection.
  - **Molecules**: gas in / out per molecule.
  - Every table has an **Export CSV** button.

## 6.9.6 (2026-11-12) — Calculation → Mass Balance
- New page **Calculation → Mass Balance** (General_MB): carbon balance, mass balance closure, conversion, selectivity and
  yield per liquid sample and reactor, calculated from Online Analysis (Gas and Liquid tabs) and the Run Plan. Conditions
  without a liquid sample are shown "gas only" (conversion, selectivity, gas-phase carbon balance; the balances that need
  the liquid say so).
- One **score card per reactor**: carbon balance in large type with a status (✓ within ±5 %, ! 5–10 %, ✕ more), the
  split of recovered carbon between gas and liquid, and six figures: conversion of the key reactant, selectivity and
  yield of the target product, mass balance, C4+ yield, gas-phase carbon balance. Click any number to see its formula
  with the values used and the GC lines averaged.
- Detail tabs: **Carbon in → out** (stacked bars per reactor), **Selectivity & yield** (where the converted carbon went,
  by product group; switch to yield), **Trends vs TOS** (conversion, selectivity or gas-phase carbon balance per GC
  injection), **C-Balance table** (the workbook sheet, clickable), **Summary (all samples)** (one row per sample and
  reactor, click a row to open it, CSV export), **Molecules** (in / out / change per molecule in g/h, g C/h, Nl/h).
- Calculation settings (collapsed): internal standard, key reactant (default acetylene), target product (default
  ethylene), GC lines averaged (whole condition without the first line — default —, all lines, or ± hours around the
  liquid sample).
- Gas feed of each molecule is scaled with the internal standard from the bypass composition of the condition; every
  carbon-containing feed molecule counts in "C in gas feed" (the workbook counts four). Selectivity and yield on a carbon
  basis, net of the feed; the workbook's Nl/h ethylene selectivity and C4+ yield are kept for comparison.
- Saved with the run ("Calculation · Mass Balance summary"). New `backend/services/mass_balance.py`,
  `POST /api/mass-balance`, `frontend/mass_balance.html`, `js/mass_balance.js`, `css/mass_balance.css`,
  `tests/test_mass_balance.py`.

## 6.9.5 (2026-11-12) — Online Analysis: Gas and Liquid tabs
- General_MB: Online Analysis has two tabs. **Gas** is the imported export (unchanged). **Liquid** holds the liquid side
  of the mass balance, typed by the user (workbook Liq sheet):
  - **Liquid feed:** Carbon wt% of the liquid feed (typed once) and the liquid feed flow per reactor, taken from the ZMB
    pump check (verified) or else the Run Plan DOE liquid flow of the sample's condition (shown, nothing to type).
  - **Liquid product, one tab per sample** (C1-S1, C1-S2 …; "+ New sample" proposes the next name). One row per Run Plan
    reactor (unused reactors hidden, "Show unused reactors"). Typed: sample collection started / finished ("Apply times" to
    every reactor), TLP mass, Carbon wt% ("Apply" to every reactor). Tick **Two phases seen** to type the HC (top) and
    aqueous (bottom) phase masses. Calculated: Condition (Run Plan DOE), duration, TOS from the Feed Cut-In, decantation
    loss, HC and aqueous product flows over the sampling duration, carbon in the liquid product and in the liquid feed.
  - Each row shows whether it is ready for the **mass balance** and the **carbon balance**; a checklist above the table
    says what is still needed and for which reactors. Errors are shown in the row (not a number, negative, finished
    before started, phases heavier than the TLP).
  - Quick entry: Enter moves to the next reactor; a block copied from Excel can be pasted into any cell (rows =
    reactors, columns = fields); dates as 5/14/2024 7:52 AM, 14.05.2024 07:52 or ISO; decimal comma accepted.
  - Optional analyses (H, O wt%, N, S ppmw, density, mono/di/tri+ aromatics) in a collapsed table.
- Workbook fix: the hydrocarbon product flow is divided by the sampling duration (the workbook's Liq row 40 divides by the
  average TOS).
- Kept in the browser tab (`ils_liquid_state`) and saved with Save Run Details / Save to Historian ("Online · Liquid
  product per sample"). Next: C-Balance and Summary tables from the Gas and Liquid tabs.

## 6.9.4 (2026-11-11) — Online Analysis: Condition column
- Online Analysis table: new column **Condition** after Reactor, for every process. The Condition No. comes from the
  Run Plan DOE only when the line's DateTime falls inside a DOE condition window of its reactor (Start Date → End Date,
  else Start + Duration, else the next condition of that reactor). Lines outside every window stay blank (e.g. after a
  block was stopped). Bypass / unknown-reactor lines take the condition running in each block; when blocks differ it
  reads e.g. "Block-1: 2, Block-2: 1". Shown in the mol% view and in the converted units views; saved with the run.
- New filled Run Plan `tests/fixtures/run_plan/RunPlan_MassBalance_R08_filled.xlsx` matching the R08 export
  (Block-1 R1: C1 200 °C 24.10 14:00–25.10 11:00, C2 250 °C to 27.10 17:45; Block-2 R5/R6: C1 250 °C to 27.10 01:45),
  and a test that checks the conditions against the export.

## 6.9.3 (2026-11-11) — ZMB: liquid pump check
- ZMB page: new card **Liquid collected per reactor** (workbook ZMB rows 4–13). One tab per repeat (Rep 1, Rep 2, …,
  "+ Add rep", "Remove this rep"; each tab shows how many reactors have a flow) keeps several repeats uncluttered.
  Per reactor: sample collection started / finished (typed, or "Apply to all reactors" for the rep), duration (min),
  TOS (h) = finished − started, TL collected mass (g, typed) and Liq. flow rate (g/h) = mass / TOS. Reactors not used in
  the Run Plan are greyed. Errors shown in the row (finished not after started, mass without times, not a number).
- **Verified liquid flow (g/h)** per reactor = average of the reps with a flow rate, with the number of reps.
- Kept in the tab (`ils_zmb_pump`) and saved with the run (tables "ZMB · Liquid pump check (reps)" and "ZMB · Verified
  liquid flow (g/h)"). Not yet used in the mass balance.

## 6.9.2 (2026-11-11) — General_MB: ZMB import
- **Analysis → ZMB** (only with the General_MB process tab): browse and import the GC export of the blank (ZMB) run,
  the same tab-delimited file as Online Analysis. The lines are shown as imported (normalised mol%) with reactor filter
  (0 = bypass), search, date range and removable columns; the summary counts the bypass lines. Kept in the browser tab
  (`ils_zmb_state`) and saved with Save Run Details / Save to Historian ("ZMB (blank run)"). Other processes see the
  page read-only with a hint. How ZMB values enter the calculations (liquid pump check, feed gas reference) comes later.
- New `frontend/zmb.html`, `frontend/js/zmb.js`, `/zmb`, `POST /api/browse-zmb-file`, `POST /api/process-zmb`.

## 6.9.1 (2026-11-06) — Molecular weights from the Run Plan
- **The Run Plan now holds every molar mass and carbon number** used by the dashboard, so a new molecule only needs a
  row in the Run Plan. On the Feed sheet:
  - the gas feed table (tbl_gas) has two new columns, **MW (g/mol)** and **Carbon #**;
  - a new table **tbl_MW "Molecular weights"** (T14:W61) lists every analysed component as it is named in the GC
    export (ESTD_<name>), pre-filled with the MassBal workbook standards, with 12 spare rows for new components.
- Online Analysis (g/h, Nl/h, g C/h, feed gas composition, internal-standard and mixed-gas MW) takes MW and carbon
  number from the Run Plan: Molecular weights table first, then the gas feed table, then the liquid components.
  Built-in workbook values only fill gaps and are labelled "built-in … (not in the Run Plan)"; a component without an
  MW anywhere shows "ERROR: no MW for X – add it to the Run Plan (Feed → Molecular weights)". Names are matched without
  case, spaces and hyphens (CH4 = Methane, Hydrogen = H2, n-Butane = Butane …).
- The molecular weights are used by the calculations only: the Run Plan page does not show them. Online Analysis →
  Conversion basis (collapsed) lists the source of every MW, and a missing MW appears as an ERROR in the Status column.
- `scripts/run_plan_examples/add_molecular_weights.py RunPlan.xlsx [out.xlsx]` adds the columns and the table to any
  existing Run Plan (charts, formulas and comments kept; does nothing if tbl_MW exists). All template and test Run
  Plans in `tests/fixtures/run_plan/` were updated with it; results are unchanged.

## 6.9.0 (2026-11-06) — Process tabs Isomerization / Reforming / General_MB
- **Process selection is back**, as three tabs next to the Run Number on the Run Plan page: **Isomerization**,
  **Reforming** and **General_MB**. The other pages show the process as a badge. The tabs are locked until a Run Number
  is entered. Switching clears the loaded Run Plan, and a Run Plan saved under another process is not restored.
  The universal Run Plan template (Feed tables, Plan, DOE, Pre-run) is the same for all three.
- **Reforming** is active again: its Offline Analysis tables, the Calculation table tabs (Reforming CARBON_TABULAR,
  Component Summary, Export Complete), SharePoint/OneDrive sync and Data Integrity source were kept in the code since
  v6.6 and now switch on with the Reforming tab.
- **General_MB**: Isomerization pages plus the Internal Standard mass balance on Online Analysis (same as offline 6.5.0):
  Internal Standard — / Argon / N2, measured in the bypass (reactor 0) GC lines per Run Plan DOE condition. The side
  panel next to the table shows Feed gas composition · IS (IS mol%, IS wt%, mixed gas mol%, sum, mixed gas MW, RSD,
  Run Plan Argon as a check) and the Average IS flow to reactor [g/h] (workbook R#_MB!F5 = Gas!G20). The Units g/h,
  Nl/h and g C/h are calculated with that IS; bypass lines show "BYPASS – feed gas of …"; new column Condition; the
  Conversion basis stays collapsed at the bottom; Historian / Save Run Details store both panel tables.
- **Isomerization and Reforming**: the Online Analysis table shows Normalised mol% only (the unit conversion needs the
  Internal Standard of General_MB).
- Tests: General_MB worked examples (R3, R08 per block, workbook Gas!I37 / G20 from a bypass line, error cases);
  fixture `RunPlan_MassBalance_SS_filled.xlsx` (gas feed composition = measured bypass gas of R08).

## 6.8.2 (2026-11-05) — Run Plans of the earlier template layout: gas feed composition
- Run Plans made with the earlier template (Feed without Excel tables, e.g. `RunPlan_R6-C1-S1_MassBalance.xlsx`) keep the
  gas feed in a "Gas composition (mol%)" block under "Gas feed". It is now read as the Gas feed composition (it was read
  as gas feed settings and the gas table stayed empty, so the Online Analysis units had no Ar in feed gas). Header rows
  inside the liquid range are no longer listed as components.
- Test `test_run_plan_r6_earlier_layout_gives_feed_gas_and_doe_flows`: with the DOE gas flow (2.9999 Nl/h) and the
  verified Ar of the workbook (4.3 mol%) the converted flows are within 0.5 % of R6_MB; with the Run Plan's target Ar
  (5 mol%) they are 16.8 % higher.

## 6.8.1 (2026-11-05) — Online Analysis units for GC exports without gas flows
- GC exports without the 01i14FIC0r / 01i14FI01 columns (e.g. `R3-C2-S1_9-06-23.txt`) showed "ERROR: no gas feed …
  = empty" on every line. The gas feed of a line now comes from the export, else from the values entered per reactor
  (R1–R8 NmL/h, optional total 01i14FI01 g/h — the workbook's Gas!B11:I11 / E5), else from the Run Plan DOE condition
  running at that time. Without 01i14FI01 the argon flow is calculated from the volume (FIC_r / molar volume · Ar mol% ·
  39.948, molar volume 22.414 Nl/mol, editable). New column "Flow source".
- The Conversion basis block opens by itself and says what is missing (Ar in feed gas, gas feed per reactor).
- `ESTD_Etylene` (spelling of some GC methods) is read as Ethylene.

## 6.8.3 (2026-11-05) — Online Analysis units: Ar and gas feed only from the Run Plan
- The Ar inputs (mol%, wt%) and the gas feed inputs (R1–R8, 01i14FI01, molar volume) are removed from the Online
  Analysis page: Ar comes from the Run Plan Feed → Gas feed composition, the gas feed from the export or else the Run
  Plan DOE. The Conversion basis block is read-only and says what is missing in the Run Plan; status messages point to
  the Run Plan ("no Argon in the Run Plan feed gas", "no gas feed for Rr – not in the export and no Run Plan DOE
  condition with a gas flow at this time"). Molar volume fixed at 22.414 Nl/mol (0 °C).

## Unreleased — 6.4.3 update package
- `upgrade/6.4.3_online_gas_feed/`: guide, implementation plan, checker and patch that bring 6.8.1–6.8.3 (gas feed from
  the Run Plan DOE for GC exports without flows, Ar only from the Run Plan, Etylene, earlier Run Plan gas block) to the
  offline 6.4.2 dashboard with the process selection kept.

## Unreleased — 6.4.2 update package
- `upgrade/6.4.2_online_units/`: step-by-step guide (with the formulas and workbook cells), checker and git patch that
  bring the Online Analysis units to the offline 6.4.1 dashboard with the process selection kept.

## 6.8.0 (2026-11-05) — Online Analysis units; first Mass Balance removed
- **Online Analysis → Units**: Normalised mol% (as imported), Mass flow rates (g/h), Volumetric flow rates (Nl/h) and
  TOS carbon of each molecule (g C/h) per GC injection, with argon as internal standard and the formulas and molecular
  weights of the MassBal workbook (Ver2.2): F_Ar,r = 01i14FI01 · FIC_r/ΣFIC · w_Ar, m_i = y_i·MW_i/(y_Ar·39.948)·F_Ar,r,
  V_i = y_i/100 · FIC_r/1000 · y_Ar,feed/y_Ar, C_i = 12.011·nC_i/MW_i·m_i. Ar mol% / wt% of the feed gas from the Run Plan
  gas table (or entered), TOS from the Run Plan Feed Cut-In. Explicit ERROR status for bypass lines, missing argon peak,
  stopped gas feed and missing feed argon. The mass and carbon flows reproduce the workbook's R6_MB values exactly; the
  workbook's total volumetric flow (R#_MB!D86) mixes g/h and NmL/h, so the argon balance it intends is used.
- New `backend/services/online_units.py`, endpoint `POST /api/online-units`, tests `tests/test_online_units.py`.
- The conversion basis (Ar in feed gas inputs, formula, molecular weights) sits collapsed under the table, with a
  one-line summary (Ar mol% / wt%, lines calculated / with ERROR); the table follows the filters directly.
- Online loader: `ESTD_C6 Above` is taken from `Area_C6 Above` when the export shifts that column (`Conc_C6 Above`
  empty); the import summary says so.
- The first Mass Balance (v6.5: `backend/mass_balance`, its routes, GC map, tests, scripts and page hooks in Plots,
  Custom table, History and Save Run Details) is removed; Mass Balance is rebuilt step by step. The R08 run export and
  the MassBal workbook moved to `tests/fixtures/online/`; the older-layout Run Plan used by the tests is
  `tests/fixtures/run_plan/RunPlan_Old_Format.xlsx`.

## 6.7.1 (2026-11-04) — Feed Cut-In from the pre-run; 6.4.1 update package
- Template Run Plans now give the Plan info "Feed Cut-In" (TOS zero): the pre-run feed cut-in of the first active
  reactor's block, else the start of its first DOE condition; `doe.pretreatment.settings` holds the pre-run settings
  per block (program name, feed cut-in, pre-run start, program time / end).
- `upgrade/6.4.1_run_plan/`: step-by-step guide, checker and git patch to bring the new Run Plan (Feed in 4 tables,
  Pre-run tab with charts, launcher fix) to an offline 6.4.0 dashboard with the process selection kept.

## 6.7.0 (2026-11-04) — Run Plan: Pre-run tab
- New **Pre-run** tab on the Run Plan page (after DOE): the DOE Step 0 steps with the columns of the Run Plan up to
  Remarks (Step, Block, Start/End date, Phase with its chart colour, Gas, Start/Target T, Ramp, Hold, Pressure,
  Pressure change, Remarks), block totals and the feed cut-in hour, and one chart per block — temperature coloured by
  phase and the pressure (or the gas / liquid flow chosen in the template) dashed on the right axis against time.
- The profile is computed from the entered steps (`prerun_profile` in `run_plan_template.py`), so it does not depend on
  the workbook's cached graph data. The Step 0 switch on the DOE tab is removed (the table moved to Pre-run).

## 6.6.4 (2026-11-04) — Blank pre-run template in DOE Step 0
- `RunPlan_Template_Feed_SS.xlsx` is blank again in Step 0 (6.6.3 had an example program); Plan, Feed and DOE rows
  1-107 are exactly the uploaded template.
- Step 0 pre-run made practical for any experiment: 30 step rows, gas flow and liquid flow columns, phase names that
  can be renamed (drop-down + chart legend), chart right axis selectable (pressure, gas flow or liquid flow), start T
  defaults to the previous target of the block (overwrite turns orange).
- Script `scripts/run_plan_examples/prerun_doe.py` replaces `add_pretreatment_doe.py`; the Rheinland test file was
  converted with it (Block-1 24.3 h, Block-2 35.6 h).

## 6.6.3 (2026-11-04) — Run Plan template: pre-run (drying & reduction) in DOE Step 0
- Template only (no dashboard change): the DOE "Step 0" section now holds the whole pre-run, as in the
  "Drying & Reduction" sheets of the screening workbook — one row per step and block with Phase (Drying, Reduction,
  Sulfiding, Feed cut-in, Other), gas, start/target temperature, ramp, hold, gas flow, pressure and pressure-change time;
  calculated ramp/step time, start/end hours per block, start/end dates counted back from the feed cut-in (= start of
  DOE condition 1 of the block) and a Check column; settings per block; graph data and one chart per block
  (temperature coloured by phase + pressure on the right axis vs time, like the drying & reduction graph).
- `tests/fixtures/run_plan/RunPlan_Template_Feed_SS.xlsx` (template, example program in both blocks) and the
  Rheinland plan updated (Block-1 isomerisation catalyst 24.3 h, Block-2 SLD 35.6 h). The dashboard still reads the
  Step 0 table (18 steps, both totals).

## 6.6.2 (2026-11-04) — Mass balance plan in the universal template
- `tests/fixtures/run_plan/RunPlan_MassBalance_SS.xlsx`: the R08 mass balance plan (`RunPlan_MassBalance_R08.xlsx`)
  in the universal template, built by `scripts/run_plan_examples/fill_template_mass_balance.py` and recalculated.
  Plan: R1 Ni2CBV-3014, R5 Ni5CBV-3014, R6 Cu5CBV500 (role Catalyst, others Not used), LHSV basis and GoR (Nl/ml);
  DOE: Block-1 200 °C (76.5 h), Block-2 250 °C (66.5 h), 5 barg, LHSV 0.198, GoR 2.6 / 5.3, measured gas flows in the
  remarks; Feed: diesel properties (no component analysis), feed gas = Ar 5 mol% + 0.95 × mixed gas, the remainder of
  the not-normalised mixed-gas analysis as "Other (gas)"; the Liq sheet (samples, ZMB liquid reps) is kept as an
  extra sheet. No Step 0 in the source plan.
- Run Plan page: a feed table without values shows "no values" instead of a red "0 wt% · check"; the Step 0 total
  badge is hidden when there is no total.

## 6.6.1 (2026-11-04) — Rheinland isomerisation plan in the universal template
- `tests/fixtures/run_plan/RunPlan_Isomerisation_Rheinland.xlsx`: the Rheinland catalyst screening plan copied into the
  universal template (Plan, 11 conditions per block, 18 Step 0 steps, Feed in the four tables; recalculated values
  identical to the source plan). Step 0 extended to 20 rows with a total per block.
- DOE Step 0: every total row is read (e.g. "Block-1 total (h)", "Block-2 total (h)") and shown on the DOE tab.

## 6.6.0 (2026-11-02) — One universal dashboard, universal Run Plan template
- **No process selection any more.** The Isomerization / Reforming / Mass Balance selector and the Mass Balance pages
  (ZMB, Mass Balance calculation) are removed; every page works in the Isomerization format for now (calculation table
  and import analysis will be generalised later). Reforming and Mass Balance backend code and tests stay in the repo,
  unused (dormant); old links `/zmb`, `/mass-balance` open the standard pages.
- **Universal Run Plan template** (`tests/fixtures/run_plan/RunPlan_Template.xlsx`), detected by the Plan "Reactor role"
  row (`backend/services/run_plan_template.py`); older RunPlan.xlsx files still load with the fixed ranges.
  - Plan: catalyst loading rows 8-22 (Reactor role, Catalyst, SCI, CISPRO, shape, volume, CBD, LOI, amount, zones,
    loaded weight, remarks); Run ID, Start date, Lab notebook ref., Feed in the info; active reactors = role Catalyst/Inert.
  - DOE: only conditions with an entered T / P / space velocity are shown (blank template conditions are skipped);
    "Start (date, time)" / "End (date, time)" are returned as Start Date / End Date for the condition filters; planned
    hours and run end shown above the table; **Step 0 – Pretreatment / activation** is hidden behind a switch.
  - Feed: the four tables are shown separately — feed properties as tiles, Liquid components, Group-type summary and
    Gas feed composition (with the gas feed settings) as cards with value bars, totals and a 100 % check; empty rows
    hidden by default ("Show empty rows"). Carbon, Hydrogen and Molecular Weight stay the first feed rows, so the
    Calculation table, Plots and Custom table read them as before.
- Online Analysis no longer triggers Mass Balance recalculation; Data Integrity lists only the Isomerization sources.

## 6.5.3 (2026-10-30) — Mass Balance Run Plan in the RunPlan.xlsx format, aligned tables
- Mass Balance Run Plan: the shared `RunPlan.xlsx` format (Plan, DOE, Feed) plus a **Liq** sheet is imported on the
  Run Plan page (a filled MassBal workbook still works). Plan: objective, catalyst loading, Run Start; DOE: T/P per
  block, gas and liquid flow per reactor; Feed: liquid feed (Carbon E2 …) and gas feed (verified Ar / mixed gas,
  01i14FI01, target mixed-gas composition); Liq: liquid samples and ZMB liquid reps. Example:
  `scripts/build_mass_balance_run_plan.py` → `tests/fixtures/mass_balance/RunPlan_MassBalance_R08.xlsx`.
- Mixed gas falls back to the Feed-sheet target composition when no ZMB export is loaded (option "Run Plan Feed sheet").
- TLP flow of later samples is divided by the hours since the sample window start (previous collection) instead of
  the hours since Run Start; the first sample is unchanged (golden tests unchanged).
- A reactor with GC reps but no gas feed in the window (01i14FIC0r = 0) gets an explicit error, not a balance.
- Tables use fixed column widths, so R1…R8 line up between stacked tables; numbers and their headers are right-aligned.

## 6.5.2 (2026-10-30) — launcher opens the right copy
- `run_app.py` reuses a dashboard that is already running only when it is this folder (`/api/health` now reports
  `root`). When another copy, such as the previous version in its old folder, holds port 5001, it says so and
  starts this copy on the next free port, instead of opening the old dashboard.
- The tab bar shows the running version (e.g. `v6.5.2`, folder in the tooltip).

## 6.5.1 (2026-10-30) — Mass Balance inside the standard tabs
- The main tabs are the same for every process. Mass Balance: Run Plan has tabs Plan / Liq / Gas; Analysis has
  Online Analysis (run export, unchanged page) and **ZMB** (replaces Offline Analysis); Calculation table has tabs
  R#_MB (all reactors by default, or one reactor) / C-Balance / Summary. One table at a time (reactor, group and rep
  selectors, zero rows hidden). The separate Mass Balance page was removed.
- Plots, Summary Dashboard, Data Integrity, Custom table and History read the Mass Balance GC-rep and summary tables.
- Online Analysis reads the export on every OS (cp1252 when the Windows-only `mbcs` codec is missing, e.g. Docker) and
  shows `ÿ` cells as empty.

## 6.5.0 (2026-10-30) — Mass Balance process
- Third process **Mass Balance** on the Run Plan process selector; nav tab **Mass Balance** (`/mass-balance`) replaces
  Analysis / Calculation / Plots for this process. Isomerization and Reforming pages are unchanged.
- Imports the ZMB and run GC exports (.txt, read by column name; `ÿ`, shifted C6 Above and GC-total quirks handled) and,
  optionally, a filled MassBal workbook (blue cells and GC tables).
- Engine `backend/mass_balance/` reproduces MassBal Ver2.2: ZMB (verified liquid flow, GC blocks), Run_Plan mixed gas,
  Liq, Gas, R1-R8 mass balance (Ar internal standard), C-Balance (carbon balance, C4+ yield, acetylene conversion,
  ethylene selectivity) and Summary (per reactor and per GC rep). Several samples per run, sample windows, rep
  exclusion, outlier shading, editable inputs, plots, .xlsx export, RunData/Historian keys.
- Tests: 19 pytest tests, including 1 811 Excel-calculated cells of R6-C1-S1-MassBal_Ver2.2.xlsx. See MASS_BALANCE_PROGRESS.md.

## Next — Unified Run Plan
- Unified Isomerization and Reforming on the shared `RunPlan.xlsx` format (`Plan`, `DOE`, `Feed`).
- Added optional Plan metadata (`Feed SL ID`, `Feed Cut-In`, and `Feed molecular weight`), optional DOE column N `Catalyst`, and `summary.active_reactors`.
- Removed the legacy Reforming Run Plan page and reject legacy Reforming workbooks with a migration message.

## Unreleased — Windows launcher fixes
- Python 3.15+ was rejected (only 3.9-3.14 were accepted), so the launcher downloaded Python from python.org, which company
  proxies block with 403 Forbidden. Any installed Python 3.9+ is now used, including the Python Install Manager folder
  `%LOCALAPPDATA%\Python\pythoncore-*`; an installed Python that already has the packages is used directly with no downloads;
  if a venv cannot be created the installed Python is used directly instead of downloading one.
  Python on PATH is also found with the built-in `%~$PATH:` search, not only `where`.
- `requirements.txt`: pandas 3 on Python 3.15+ (pandas 2 has no Windows packages for it); pandas 2 otherwise.
- Base table TOS/sorting: ISO timestamps are parsed as ISO (pandas 3 applied dayfirst to them: 2026-10-09 became 10 September).
  Online/Base/Yield/Run Plan/Reactor Map/operating-data results are identical on pandas 2.3.3 and 3.1.0.
- A failed package update no longer stops the dashboard when the installed packages work; offline install from a `wheels`
  folder; clear guidance when pypi.org or python.org answer 403.
- `run_app.py`: if port 5001 is in use or reserved by Windows it uses the next free port; if the dashboard is already running it
  opens it instead of failing.
- `run_dashboard.bat` now uses an installed Python 3.9-3.14 to create `.venv` (or `.venv-local` beside a copied/broken `.venv`)
  instead of always downloading Python; the private runtime is downloaded only when no usable Python is installed.
- Fixed the private runtime: the get-pip URL was always empty (variable set and used in one block), an existing runtime
  without pip was never repaired, and `python312._pth` did not include the application folder, so `import app` failed.
- Packages are installed only when missing or when `requirements.txt` changes; downloads fall back from curl to PowerShell (TLS 1.2).
- Exit codes are checked with `neq 0`, so a Python that crashes (negative exit code) is no longer treated as success;
  install folders are scanned with `dir` and `python312._pth` is written line by line.
- Tested under Wine: Python installed but not on PATH, no Python (runtime left by the old launcher), and a broken copied `.venv`.
- `.gitattributes` keeps `.bat`/`.cmd`/`.ps1` files in CRLF (cmd.exe misreads labels in LF-only batch files).
- Folder/file Browse falls back to the PowerShell dialog when the tkinter picker cannot start (the private runtime has no tkinter).

## 6.4.0 (2026-10-14) — Reforming process
- Process selector (Isomerization / Reforming) on the Run Plan page; reforming Run Plan page, Offline hooks,
  Calculation tab "Reforming CARBON_TABULAR(%WGT)" with CSV export. Isomerization behaviour unchanged.
- Reforming DHA: lumped "Cn Unknowns" rows in COMPONENT_LIST use their given Carbon#; remaining "Unidentified"
  rows use the neighbour rule; a lump already counted in a CARBON_TABULAR family (Below C4 -> Olefins C4) is not
  counted twice. See REFORMING_PROGRESS.md.

### 6.0.0 - 2026-10-03
- Copied the latest v5.1 application into a standalone v6.0 folder, preserving v5.1.
- Includes the redesigned full-width run workspace and automatic saved-run metadata.
- Includes the Summary Dashboard, twelve plot slots, table source and filter options, card-sized captures, and A4 Print / PDF workflow.
- Preserves existing application data, RunData snapshots, and Historian records. Generated virtual environments and caches are excluded from the copy.

### 4.1.0 - 2026-09-21
- Added Custom Table Studio (`/custom-table`) enabling Excel-like formula flexibility.
- Implemented Dual-Mode Builder (Guided Visual Builder for non-programmers + Excel Formula Bar for power users).
- Added safe AST expression evaluator (zero arbitrary code execution, safe division by zero, DAG cycle detection).
- Added Cell Lineage & Audit Explain inspector to verify intermediate calculations and inputs.
- Added support for cross-referencing Base Table, Offline Table-2, Yield Table, and Demo datasets.
- Added CSV export and JSON calculation template import/export.

### 4.0.0 - 2026-09-15
- Yield table wof% calculation synchronization.
- Base reactor conditions and feed property bindings.

### 3.4.0 - 2026-09-10
- Added a Reactor Map tab beside Table-3 · Octane Table.
- Linked the tab to the packaged valve-opening dashboard at /frontend/reactor_map.html.
- Restyled the Reactor Map with the main dashboard palette, typography, cards, filters, table, and responsive behavior.
- Added tab/route regression checks and a complete v3.3.0 rollback archive.
- No DHA or valve-state calculation logic was changed.

### 3.3.0 - 2026-09-09
- Added Table-3 · Octane Table as a third tab beside Tables 1 and 2.
- Extracts Lin-RON, Lin-MON, Cal-RON, and Cal-MON from OCTANE_NUMBERS!B1:B4 for each XLS file.
- Added Table-3 processed KPI and file-level partial/error reporting.
- Formats all displayed numeric table values to two decimal places without altering extracted numeric data.
- Added automated tests for octane cell mapping and updated documentation.

### 1.3.2 - 2026-09-08
- Fixed Table-1 returning zero rows when the optional Unknown column is absent or labeled Unknowns/Unidentified.
- Table-1 now detects the carbon header row and all available worksheet columns dynamically.
- Added separate Table-1 and Table-2 processed KPIs so partial processing is visible.
- Preserved revised HC_category.py Table-2 logic and restored the full startup package.

## Changelog

### 1.2.0 - 2026-09-08
- Added a Components filter dropdown to the DHA Data table.
- Added Paraffin, I-Paraffins, Aromatics, Naphthenes, and Olefins multi-select options.
- Added Select all and Clear controls and an active-filter summary.
- Preserved text search and folder processing behavior.
- Added safer JSON response handling for API errors.

### 1.1.0 - 2026-09-08
- Consolidated the component views into one DHA Data table.
