# ILS Dashboard (DHA Data Dashboard) v6.14.2

Local web dashboard for the ILS multi-reactor test unit. It reads the Run Plan workbook, the offline DHA reports, the
online GC / process export and the liquid product data, joins them by time and reactor, and calculates base and yield
tables, the mass balance (any chemistry), plots, a printable summary and saved runs. Double-click `run_dashboard.bat`;
the version is shown on the right of the menu bar. The full technical reference is [ILS.md](ILS.md); the history of
changes is [CHANGELOG.md](CHANGELOG.md); the user and technical documentation is
`documentation/ILS_Dashboard_Documentation.docx` (formulas in Section 10) and the picture guide
`documentation/ILS_Dashboard_Picture_Guide.docx`.

## Workflow

| Step | Page | What to do |
|---|---|---|
| 1 | **Run Plan** | Enter the Run Number, click the process tab (Isomerization, Reforming, General_MB), load the Run Plan; check Feed, Plan, DOE, Pre-run |
| 2 | **Analysis → Offline** | Process the DHA report folder; optional Reactor Map (valve states) |
| 3 | **Analysis → Online** | Import the GC / process export (Gas tab); General_MB: choose the Internal Standard and units |
| 4 | **Analysis → ZMB** (General_MB) | Import the blank-run export; enter the liquid pump check |
| 5 | **Analysis → Online → Liquid** (General_MB) | Enter the liquid samples (collection window, TLP or HC + aqueous mass, carbon wt%) |
| 6 | **Calculation** | Calculation table (Base, Yield wof%), Custom table, and for General_MB the **Mass Balance** |
| 7 | **Plots / Summary Dashboard** | Scatter plots by reactor and condition; **Additional graphs** on request; A4 board with 12 plots and one table |
| 8 | **Data Integrity** | Statistics and MAD-based outlier flags (never changes data) |
| 9 | **Export Complete** | One Excel workbook with the Run Plan, Analysis, Calculation tables and Plots, one sheet per table |
| 10 | **Save** | Save Run Details (RunData snapshot) or Save to Historian (one SQLite file per run); reload from **Runs**, compare in **History** |

Use one browser tab for a run: the working data is kept per tab. The ↻ button resets the tab and the Run Number.

**New here?** Every page has a round **?** button at the bottom right that highlights its controls one by one and explains
them; on the first visit of a page it is offered automatically. Next to it, **Next →** opens the next page of the
workflow: Run Plan → Analysis (Offline → Online) → Calculation table → Plots (General_MB adds ZMB after Online and Mass
Balance after the Calculation table). `documentation/ILS_Dashboard_Picture_Guide.docx` shows the same steps with
screenshots for each process (Isomerization, Reforming, General_MB).

## Processes (v6.9)
On the **Run Plan** page the process tabs follow the Run Number (locked until a Run Number is entered); the other pages
show the process as a badge. Switching the process clears the loaded Run Plan; the process is never taken from the workbook.

| Process | What it adds |
|---|---|
| **Isomerization** (default) | DHA tables (CARBON_TABULAR, COMPONENT_LIST, octane), Base table, Yield wof%, Custom table, Plots |
| **Reforming** | Any number of reactors (catalyst and inert) in parallel; Reforming DHA with unknown peaks assigned to a carbon number, Reforming CARBON_TABULAR tab with CSV / Export Complete CSV |
| **General_MB** | Isomerization pages plus the internal-standard gas flows, Liquid tab, ZMB page, Calculation → Mass Balance and mass balance plots |

## Import from a OneDrive-synced SharePoint folder (Reforming 6.4; all processes since 6.10.0)
Instead of browsing for every file, sync the run's SharePoint folder to the PC with OneDrive (Add shortcut / Sync). A bar
under the file box of the **Run Plan**, **Offline Analysis**, **Online Analysis** and (General_MB) **ZMB** pages shows what
it found and loads it with **Sync now**; with **Auto-sync** on, the page loads new files by itself (checked on open and
every 5 minutes). **Change folder** sets the folder once per process (Isomerization and General_MB each have their own,
saved in `config/sync_sources.json`; Reforming keeps its auto-detected "… Online DHA Results" folder). In the folder:
DHA reports (.XLS, in the folder or the sub-folder with most of them), the online exports (the folder holding the most
.txt exports with a Date/Time column; several are merged on import), the ZMB export (newest .txt with "ZMB" or "blank"
in its name) and the Run Plan (newest .xlsx with "RunPlan" in its name, else any .xlsx with the sheets Plan and DOE).
**6.14.0:** every item is also searched in sub-folders (3 levels; before, a Run Plan or exports in a sub-folder gave
"Nothing to load"); when nothing is found the bar says what it looked for; Isomerization and General_MB share a folder
until one of them sets its own.

## Run Plan: one template for every experiment (v6.6)
The universal template has the sheets **Plan** (run, objective, catalyst loading plan with the role of each reactor),
**DOE** (conditions per block and reactor with start / end or duration, flows; Step 0 pre-run programme) and **Feed**
(feed properties, liquid components, group-type summary, gas feed composition and, since v6.9.1, the **Molecular
weights** table). The dashboard shows Feed, Plan, DOE and **Pre-run** (steps and one temperature / pressure chart per
block). Older RunPlan.xlsx files still load.

**Molecular weights (v6.9.1).** Every molar mass and carbon number comes from the Run Plan: the gas feed table has
**MW (g/mol)** and **Carbon #** columns, and the **Molecular weights** table lists every component as it is named in the GC
export (ESTD_<name>), with spare rows for new molecules. Add them to an older Run Plan with
`python scripts/run_plan_examples/add_molecular_weights.py RunPlan.xlsx`. The values are used by the calculations only
and are not shown on the Run Plan page.

**DOE editor (6.14.0; 6.14.1).** The DOE tab has an editor: one table per block (Block-1 = R1–R4, Block-2 = R5–R8), one
group of rows per condition, one row per reactor. Type Start, End, T, P, H2 (General_MB: **Catalyst**, a drop-down of the
Plan's catalysts per reactor), naphtha / liquid and N2 once in the first online reactor of the block: every reactor of the
block takes them; a value typed in another reactor is for that reactor only (orange). Each reactor has a **Comment**
(→ DOE Remarks); required fields left blank are outlined red (the running condition may stay without End). The switch on
the right takes a reactor **offline** for that condition. **+ Add condition** continues a block; **+ More fields** shows
optional columns (space velocity, H2/Naphtha or GoR, Total gas, Catalyst / H2; typed values replace the calculated ones)
and fields you name yourself (extra DOE columns). The rows are written into the DOE every page uses; the calculated table
is shown on request below the editor. Edits stay when the workbook is loaded again; **Reset to file** drops them.
**Advanced ▾ → Detect conditions** reads the conditions from the operating exports (`backend/services/doe_infer.py`) and
adds the ones the DOE lacks / fills blanks — only when pressed (importing operating data never changes the DOE).
Leaving the Run Plan page for Offline Analysis (Next or menu) with an incomplete DOE opens a **caution box** (fill the DOE /
continue / cancel). **Feed tab (6.14.1):** identity line (ID, description, basis), one strip of numeric properties, empty
tables as one-line cards, group-type summary with a stacked bar.

For a mass balance the Run Plan needs: DOE conditions with condition number, block, reactor, start and end (or duration);
the total gas flow per reactor and condition (used when the export has no flow columns); the Feed Cut-In; the measured
gas feed composition. The liquid feed analysis is not part of the Run Plan (it is entered on the Liquid tab).

## Analysis

### Offline Analysis
Process the DHA (.XLS) folder: Table-1 CARBON_TABULAR(%WGT) (Unknown, Unknowns or Unidentified accepted), Table-2
COMPONENT_LIST, Table-3 octane numbers; the **Reactor Map** tab shows the R1–R8 valve states with a From / To filter.
In Reforming, Table-1 splits the Unknown row by carbon number (lumped `Cn Unknowns` keep n; `Unidentified` takes the
neighbouring identified peaks' carbon number; lumps already counted in a family are not counted twice), Table-2 lists
every unknown peak with the reason, Table-3 holds RON, MW, Carbon, Hydrogen and SG.

### Online Analysis (Gas)
Import the tab-delimited SystemTxt export — or, since 6.14.0 in every process, a **folder** of exports (Folder button, path
box or the OneDrive sync; sub-folders searched): Import merges them (one line per record, the readable copy of duplicates,
sorted by GC Date/Time) and shows the newest data; Import again picks up new exports. Every line has a **Condition** column (v6.9.4): the Run Plan DOE condition
whose window of that reactor contains the line time, blank outside every window; bypass lines list the condition of each
block when they differ ("Block-1: 2, Block-2: 1").

With **General_MB**, choose the **Internal Standard** (Argon or N2). The bypass (reactor 0) lines of each DOE condition give
the feed gas composition; a side panel shows it with the average IS flow to each reactor. The **Units** selector then shows
**mass (g/h)**, **volumetric (Nl/h)** or **carbon (g C/h)** flows, calculated like the MassBal workbook. The gas feed comes
from the export line, else from the Run Plan DOE condition running at that time; TOS counts from the Feed Cut-In. Lines
that cannot be calculated show an ERROR status (bypass, no internal-standard peak, gas off, no DOE condition), never zero.
The formulas, flow sources and molecular weights are in the collapsed **Conversion basis** block. Isomerization and
Reforming show mol% only.

### Online Analysis (Liquid, General_MB, v6.9.5)
The liquid side of the mass balance, typed by the user: the carbon wt% of the liquid feed (once) and, per sample (one tab
per sample, "+ New sample") and reactor, sample collection started / finished ("Apply times" for all reactors), TLP mass
(or the HC and aqueous phases with **Two phases seen**) and the carbon wt% of the HC product; optional H, O, N, S,
density and aromatics. The tab calculates duration, TOS, decantation loss, HC and aqueous product flows over the sampling
duration and the carbon in the liquid product and feed; the liquid feed flow comes from the ZMB pump check, else the Run
Plan DOE. Each reactor shows whether it is ready for the mass and the carbon balance. Enter moves to the next reactor; a
block copied from Excel can be pasted into any cell (US, dotted or ISO dates, decimal comma).

### ZMB (General_MB, v6.9.2 – v6.9.3)
**Analysis → ZMB** imports the GC export of the blank run and shows it like the Online table. The **Liquid collected per
reactor** card is the liquid pump check: one tab per repeat, collection start / end and collected mass per reactor; it
shows the duration, TOS and liquid flow, and the **verified liquid flow** averaged over the repeats, which the mass
balance uses as the liquid feed.

## Calculation

### Calculation table and Custom table
**Base table**: TOS, H2 / naphtha flows and ratios from the online data and the Run Plan feed properties (Naphtha_in and
Carbon_out come from the yield calculation). **Yield (wof%)** (6.13.0, as the reactor sheets of the isomerization workbook):
carbon balance of every DHA sample (carbon of the naphtha from the carbon fraction of each component vs the feed Carbon),
wof%, Gas, C5+, H2 consumption, n-C6/C7/C8 conversion, isomer selectivities, H2 / naphtha in and out, LHSV and
H2/Naphtha; the balance columns use the nearest Base row within ±60 min (same reactor preferred, equal distance →
earlier); missing matches and invalid naphtha values are explicit errors. **Custom table**: Excel-like formulas on any column
(whitelisted evaluator, cycle detection, cell inspector, CSV / JSON templates). Reforming adds the Reforming
CARBON_TABULAR(%WGT) tab (Date, Condition, TOS, Reactor, UID, families × C1–C15, properties) with CSV export.

### Mass Balance (General_MB, v6.9.6 – v6.9.10)
One plain page like the Isomerization calculation table, for **any chemistry** (no reaction, reactant or product is fixed;
the default reference reactant is the component whose carbon is consumed most):

- **Reactor table** – one row per liquid sample and reactor (a condition without a liquid sample is "gas only"): TOS, GC
  lines averaged, carbon in / out of gas and liquid, **carbon balance**, gas-phase carbon balance, gas / liquid feed, gas,
  HC and aqueous product, **mass balance**, carbon recovered in the liquid, conversion of the reference reactant. The header
  holds the internal standard and how the GC lines are averaged (whole condition without the first line – default –, all
  lines, or ± hours around the liquid sample).
- **Component table** – like the Offline component filter, pick the **Components** (grouped: reference, in the feed,
  formed, "Liquid hydrocarbons", gas lumps by carbon number "Gas C2", "Gas C4+" …), the **Reference** reactant(s), the
  **Values** and the **Basis** (carbon g C/h, mass g/h, mole mmol/h):

| Value | Definition |
|---|---|
| In, Out, Net | flow into and out of the reactor, and out − in |
| Conversion | (in − out) / in × 100, consumed components only |
| Selectivity | (out − in) / reference reactant(s) converted × 100 |
| Yield | (out − in) / reference reactant(s) fed × 100 (= conversion × selectivity) |
| Yield wof% | out / total feed × 100 (mass), as the Isomerization yield table |

Missing inputs show as ERROR text; hover a value to see its formula with the numbers. Both tables export to CSV and are
saved with the run. The workbook (MassBal Ver2.2) is described cell by cell in
[documentation/MassBal_Workbook_Reference.md](documentation/MassBal_Workbook_Reference.md).

## Plots and Summary Dashboard
**Plots**: X / Y from the Yield, Base, octane and Custom table columns; colours = reactors, marker shapes = DOE
conditions; Reactor and Condition filters (DOE Start / End windows), date range, optional centred 3/5/7-point moving
average per reactor and condition, reactor-wise connecting lines, axis limits and editable axis titles, point exclusion,
paper-size PNG export at 300 DPI. The page opens with this standard X–Y plot; **+ Additional graphs** (6.10.0) opens more
chart types only when they are needed: **Group type (PIONA) per sample** and **Carbon-number distribution of one sample**
(from the DHA Table-1, or the Reforming CARBON_TABULAR table; as measured or normalised to 100 %), **Average per condition
and reactor** (mean of the Y axis value, ± standard deviation in the tooltip) and, with **General_MB**, the mass balance
graphs of v6.9.10 (X–Y per GC injection or per liquid sample, Carbon in → out, Selectivity / yield by component) with their
**Component**, **Value**, **Basis** and **Reference reactant** choices. The mass balance X–Y keeps all the plot features; X
can be TOS or any other value (for example selectivity vs conversion).

**Summary Dashboard**: a 3 × 4 board; **Add to Dashboard** on Plots captures the current plot, **Add table** adds a Yield,
Base, Custom, Plan or DOE table with Reactor / Condition filters. **Print / PDF** prints A4 portrait; long tables continue
with repeated headers. Snapshots persist in the browser tab.

**Data Integrity** (optional plug-in): statistics and MAD-based potential outliers per Run / Condition / Reactor / Parameter;
hide it with `DASHBOARD_DATA_INTEGRITY=0`; see [features/data_integrity/README.md](features/data_integrity/README.md).

## Reforming reactor calculations (6.11.0)
Reforming runs are calculated as the "Reactor n (catalyst)" sheets of the mentor's workbook *ILS_Chemical Validation_
Reforming (Method 2)*, for every reactor, one column per GC line of the operating .txt (the line's DHA sample joined as in
Final Raw_Data). **Calculation → Reactor calculations (wt% · wof%)** shows one reactor at a time with the sheet's rows:
performance (Date, duration, run length, pressure, temperature, LHSV, H2/Naphtha, N2 / H2 / naphtha vol%, MW, carbon of the
naphtha, H2 / naphtha out, naphtha feed, Naphtha/H2, RON, SG), the 90 components in wt% (DHA) and wof% (with H2
generation), group types, **H2 generation, Gas Yield (C1-C4), C5+ yield, Total**, group types in wof%, and the inlet
ratios. Inputs: Run Plan Feed (Carbon and Hydrogen wt% — the carbon is normalised 100·C/(C+H) as the workbook's
'Blend Feed Properties', e.g. CHN 85.33 / 14.89 → 85.1427 wt% — MW, Density @ 15 °C), Plan (catalyst, catalyst volume), DOE of each line's
condition (N2 dilution flow NLPH, H2 Flow g/h), Feed Cut-In of the reactor's block; temperature / pressure 10i1TIC02 /
10i1PIC01 (R1–R4) or 10i2TIC02 / 10i2PIC01 (R5–R8); H2 and N2 vol% from the GC areas with the GC calibration of the
workbook. Yields start 12 h after the Feed Cut-In (setting "Yields from", as the workbook); before that wof% = wt%.
The **Base table** shows the same per-line values (it used ESTD_H2 / N2 and the feed MW before), the **Component Summary**
adds H2 generation, Gas, C5+, totals, group types in wof%, temperature, pressure, LHSV and the ratios, so **Plots** can use
them (e.g. C5+ yield or H2 generation vs temperature, Naphtha/H2 vs run length). Checked against Reactor 2 and Reactor 6 of
the workbook: every cell equal except where the workbook deviates from its own formulas (a typed 2 ml catalyst volume in
LHSV from column O, typed N2 flows 3.78 / 4.7 in two R6 columns, the line before cut-in).
**6.11.2:** lines the operating export labels Sampled_reactor 0 while the GC shows naphtha (≥ 2 vol%) take the reactor of the
GC sampling cycle (marked `*`; real bypass lines stay the bypass); pre-run lines before the Feed Cut-In without a DHA sample
are left out; "—" (with a tooltip) marks yields before the yield start and lines without a DHA sample.
**6.11.3:** lines without GC areas use ESTD ÷ the GC response factor (same H2 / N2 vol%); rows without Date/Time are
ignored; the last DOE condition carries on after its planned end; DHA samples after the end of the .txt wait for a
newer export ("Waiting for operating data"); a "Data checks" box lists what in the operating file needs a look.
**6.12.0 — many operating exports:** on Online Analysis (Reforming) give the **folder** that holds the server's exports
(.txt) — path box, **Folder** button or the OneDrive sync — and press **Import**: every export is merged into one file
(one line per operating record, the readable copy of duplicates, sorted by GC Date/Time) and imported. No more
copy-pasting exports into one file; importing again picks up new exports. A green panel lists the files used and any
period no export covers; DHA samples in such a period show "No operating data for this period".
**6.12.1:** the merge panel and, on Reactor calculations, the information line and Data checks are hidden until
**Show details** is pressed.

## Export Complete (6.10.0)
**Export Complete** in the header of the Calculation pages, Plots and the Summary Dashboard downloads one Excel workbook
(`ILS_Run<n>_<process>_Complete_<date>.xlsx`) with a **Summary** sheet (which tables are included and which are not
imported) and one sheet per table: Run Plan (information, feed, liquid and gas composition, molecular weights, plan, DOE,
pre-run), Analysis (Offline Table-1/2/3 and Reactor Map, Online export; General_MB: feed gas IS, average IS flow, Liquid
samples, ZMB lines, pump check, verified flow), Calculation (Base table, Yield wof% or the Reforming tables, Custom table
and its formulas; General_MB: Mass Balance reactor and component tables) and Plots (settings, the plot on screen and the
Summary Dashboard plots as images). **Reforming (6.11.0)** exports only: Run Plan (Feed, Plan, DOE, Pre-run), Offline
Table-1/2/3, Online Analysis (the whole .txt), Final Raw_Data, one sheet per reactor laid out as the workbook's reactor
sheets, and Plots. For Reforming the **Final Raw_Data** tab is: the same rows as Export Complete CSV
(every operating record with the DHA sample of its GC line, two header rows from A1, all rows). Every sheet of the process
is written even when its data was not imported: it then says where to import it. The Reforming CSV export of the operating data joined to the DHA is now labelled **Export
Complete CSV**.

## Saving runs
**Save Run Details** writes the tab's sources, table definitions, Liquid / ZMB entries, mass balance choices and plot
settings as a gzip JSON snapshot in `RunData/`; saving the same Run Number again offers cancel, replace latest or new
version. The **Runs** page (`/`) lists and loads saved runs, or starts with fresh data. **Save to Historian** writes `Historian/Run_<n>.sqlite`;
**History** compares tables between runs.

## Run on Windows
Double-click `run_dashboard.bat` (or `./run_dashboard.ps1`). The launcher uses, in order: a working `.venv` /
`.venv-local`; an installed Python 3.9+ that already imports the app (no downloads); a new `.venv` from an installed
Python; only when no Python is installed, a private Python 3.12 in `.python-runtime`. Packages are installed only when
missing or after `requirements.txt` changes (Python 3.15+ gets pandas 3, older Python pandas 2). If the network blocks
pypi.org or bootstrap.pypa.io (403), unzip `ILS_wheels_win.zip` so that a `wheels` folder is next to the launcher and start
again: pip and all packages are installed offline (rebuild the zip with `bash scripts/make_wheels.sh`). pip uses the
Windows proxy settings. The dashboard opens at http://127.0.0.1:5001 (host / port in
`config/settings.json`); a busy port moves to the next free one, and a dashboard already running from the same folder is
reused. After an update, close the old dashboard window first and press Ctrl+F5 once. Set `DASHBOARD_USER` and
`DASHBOARD_PASS` to require a login when sharing.

## Run with Docker
```powershell
$env:DASHBOARD_SECRET_KEY = "replace-with-a-long-random-secret"
docker compose up --build
```
Open http://localhost:5001. `data/` is mounted at `/app/data`; RunData is kept in the `dashboard-rundata` volume. Override
the sources with `DASHBOARD_SOURCE_DIRECTORY`, `DASHBOARD_REACTOR_SOURCE_DIRECTORY` or `DASHBOARD_RUN_PLAN_FILE`.

## Tests
`python -m pytest -q tests` (81 tests: DOE from the operating data, isomerization yields vs every column of the workbook's Reactor sheets, Run Plan reader and molecular weights, online units and the internal standard
against the MassBal workbook, R08 conditions, mass balance, synced folder and Export Complete workbook, Reforming reactor
per GC line and the Reforming reactor sheet).
