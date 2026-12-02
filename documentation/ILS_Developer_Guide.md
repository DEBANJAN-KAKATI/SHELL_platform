---
title: "ILS Dashboard — Developer Guide"
subtitle: "System architecture, formula reference and the values you may need to change"
version: "6.14.3"
date: "December 2026"
---

# 1. How to use this guide

This guide is written for the developer who maintains or extends the ILS Dashboard after its first release. It answers three questions:

1. **How is the system built?** — chapter 2 (architecture), chapter 3 (data flow and state) and chapter 4 (where each piece of code lives).
2. **What exactly is calculated, and where?** — chapter 5 gives every formula of the three processes with its symbols, the file and function that implements it and the reference-workbook cell it reproduces.
3. **What can be changed, and how?** — chapter 6 lists every constant and reference value (GC calibration, carbon fractions, molar volume, time windows, tag names…) with its location, and chapter 7 gives step-by-step recipes for the usual changes (a new formula, a new component, a new reactor tag, a new process, a new Run Plan field…). Chapter 8 explains the tests that protect the formulas.

Rules that hold everywhere in the code base and that every change must keep:

- **A missing input is never a zero.** A value that cannot be calculated is the text `ERROR: <reason>` (or "—" with a tooltip when the cell is empty by design, e.g. before the yield start). Tables, plots and exports pass that text on.
- **One formula, one place.** Each formula of chapter 5 is implemented once on the server (Python) and only displayed by the browser. Where an older copy still exists in the browser it is listed in section 5.9 — change both or, better, remove the copy.
- **Process gates.** Code for one process must not change the others. Reforming code lives in `backend/reforming/` and in the `frontend/js/reforming_*.js` files, which wrap the shared functions only when `window.ILSProcess.isReforming()` is true. General_MB uses the Isomerization pipeline except on Online Analysis and the Mass Balance page.
- **Reference workbooks are the specification.** Every calculation reproduces a team workbook (table 1). Where a workbook contains a mistake the dashboard uses the consistent formula and the difference is listed in chapter 9.

| Process | Reference workbook | Sheets reproduced | Test |
|---|---|---|---|
| Isomerization (and the offline / yield part of General_MB) | Rheinland catalyst screening (Sep 2026) | Reactor1 – Reactor8, rows 14-104 | `tests/test_isomerization_yield.py` (66 samples, > 2 000 values) |
| General_MB | MassBal Ver2.2 (R6-C1-S1) | Run_Plan, Gas, R#_MB rows 52-150, Liq, ZMB | `tests/test_online_units.py`, `tests/test_mass_balance.py` |
| Reforming | ILS Chemical Validation Reforming (Method 2) | Raw Data, Reactor 2 (PS-210), Reactor 6 (R-434), rows 19-252 | `tests/test_reforming_reactor_calc.py` (+ reactor, merge tests) |

Table 1: Reference workbooks.

# 2. System architecture

![System architecture: browser pages, Flask API, Python services and calculations, files](img/architecture.png)

The dashboard is a **local web application**: a Flask server (`app.py`) runs on the lab PC and serves static HTML/JavaScript pages to the browser of the same PC (port 5001, or the next free port). There is no database server and no build step.

**Layer 1 — Browser (`frontend/`).** Plain HTML pages and vanilla JavaScript (Chart.js for charts, Lucide icons). Every page loads `navigation.js`, which builds the menu, the Run Number box and the process badge (`window.ILSProcess`), and loads the guide (`guide.js`), the OneDrive sync bar (`data_sync.js`) and Export Complete (`export_complete.js`). All working data of a run lives in the **sessionStorage of one browser tab** (section 3.2); pages exchange data only through it.

**Layer 2 — Flask API.** `app.py → create_app()` registers the blueprints `api` (`backend/routes/api.py`, `/api/*`), `historian_api` (`/api/historian/*`), `run_data_api` (`/api/run-data/*`), `reforming_api` (`backend/reforming/routes.py`, `/api/reforming/*`) and the optional plug-in `features/data_integrity` (`/api/data-integrity/*`, switched off with `DASHBOARD_DATA_INTEGRITY=0`). Routes only parse the request and call layer 3.

**Layer 3 — Readers, services and calculations.** Pure Python modules without Flask, so they can be tested directly. The modules that hold formulas or reference values are `backend/calculations/isomerization_reference.py`, `backend/calculations/yield_table.py`, `backend/services/online_units.py`, `backend/services/mass_balance.py` and `backend/reforming/reactor_calc.py`.

**Layer 4 — Files.** The Run Plan workbook, the DHA reports (`.XLS`), the GC / operating exports (`.txt`), saved runs (`RunData/`, gzip JSON), the run history (`Historian/Run_<n>.sqlite`), settings (`config/`) and merged exports (`data/operating_merged/`). Data files are never committed (`.gitignore`).

## 2.1 Process selection

The Run Plan page has three process tabs: **Isomerization** (default), **Reforming** and **General_MB**. The choice is stored in `sessionStorage.ils_process` and exposed as `window.ILSProcess` (`get()`, `isReforming()`, `isGeneralMB()`). Every other page shows it as a read-only badge. The process is never guessed from a file.

| Page | Isomerization | General_MB | Reforming |
|---|---|---|---|
| Run Plan | universal template | same | same (+ normalised feed carbon) |
| Offline Analysis | Table-1 carbon numbers, Table-2 component list (15 + 7 groups), Table-3 octane / properties | same as Isomerization | Table-1 families × C1-C15 with unknowns by carbon number, Table-2 unknown audit, Table-3 properties; reactor of each sample from its GC line |
| Online Analysis | export in mol% | + internal standard, units g/h · Nl/h · g C/h, Liquid tab; ZMB page | export in mol%; a folder of exports is merged |
| Calculation | Base table, Yield table (wof%), Custom table | same + Mass Balance page | Base table (= reactor sheet rows 21-38), Carbon tabular, Component Summary, Reactor calculations |
| Plots / Summary / History / Data Integrity | shared | shared + Additional (mass balance) graphs | shared, rows R1-R8 only |

Table 2: What each page does per process.

# 3. Data flow and state

![Data flow per process: inputs, pairing, formulas, outputs](img/data_flow.png)

## 3.1 The path of a run

1. **Run Plan** (`POST /api/process-run-plan`): `backend/services/run_plan_service.py` reads the workbook. The universal template is detected by the Plan row "Reactor role" and parsed by `run_plan_template.py` (Feed tables, Plan / catalyst loading, DOE conditions, Step 0 pre-run). The result is stored as `runPlanDashboardState`. The DOE editor (`doe_editor.js`) adds or changes conditions in the same `doeData.rows`; its own state is `ils_doe_editor`.
2. **Offline Analysis** (`POST /api/process`, Reforming `POST /api/reforming/process`): every DHA `.XLS` in the folder is read (Isomerization `backend/loaders/xls_loader.py`; Reforming `backend/reforming/dha_loader.py`). Result: `dhaDashboardState` (Table-1/2/3) and, for Reforming, `ils_reforming_offline`.
3. **Online Analysis** (`POST /api/process-online`): `online_analysis_service.py` reads the tab-delimited export into `dhaOnlineState`. General_MB converts units with `POST /api/online-units`. A folder of exports (or a `;` list) is merged first (`POST /api/merge-online`, Reforming `POST /api/reforming/merge-operating`; same rules). The DOE editor can read conditions from the same data on request (`POST /api/doe/infer`, Run Plan → DOE → Advanced).
4. **Calculation**: the Base table is rebuilt in the browser from `dhaOnlineState` (`calculation_table.js → reconstructBaseRows`); the Yield table is calculated on the server (`POST /api/calculate-yield-table`), which also returns the naphtha balance of the Base-table lines that have a DHA sample (`base_updates`). Reforming calls `POST /api/reforming/reactor-calc`. General_MB calls `POST /api/mass-balance`.
5. **Outputs**: Plots, Summary Dashboard (A4), Export Complete (`POST /api/export-xlsx`), Save Run Details (`/api/run-data/runs`), History (`/api/historian/*`).

## 3.2 Browser state (sessionStorage)

All keys of a run. `historian_save.js` (`STATE_KEYS`) and `run_data.js` (`sourceKeys`) list what is saved with a run — **add every new key there.**

| Key | Written by | Content |
|---|---|---|
| `ils_run_number`, `ils_process` | navigation / Run Plan | Run Number, process |
| `runPlanDashboardState` | Run Plan | `feedRows`, `feedTables` (properties, liquid, groups, gas, mw), `planData` (rows, info), `doeData` (rows, pretreatment, planned), `summary` |
| `dhaDashboardState` | Offline | `r1` (Table-1), `r2`/`c2` (Table-2 rows / columns), `r3` (Table-3), `reactorRows`, `process` |
| `dhaOnlineState` | Online | `rows`, `rawRows`, `columns`, `path`, `unit`, `internalStandard`, `mbPanels` |
| `ils_base_table_state`, `ils_yield_table_state`, `ils_custom_table_state`, `ils_custom_columns` | Calculation | calculated tables |
| `ils_liquid_state`, `ils_zmb_state`, `ils_zmb_pump`, `ils_mass_balance_state`, `ils_plot_mb` | General_MB | liquid samples, blank run, pump check, mass balance choices |
| `ils_reforming_offline`, `ils_reforming_carbon_state`, `ils_reforming_summary_state`, `ils_reforming_reactor_lines`, `ils_reforming_calc`, `ils_reforming_calc_options`, `ils_reforming_operating_source` | Reforming | DHA rows, tables, GC lines with reactor, reactor calculation cache (keyed by a content signature), merge source + report |
| `ils_plot_preferences`, `ils_plot_extra`, `ils_data_sync` | Plots / sync | display choices, synced file signatures |
| `ils_doe_editor`, `ils_online_source` (localStorage `ils_doe_matrix_open`) | DOE editor / Online | edited and detected conditions, the Run Plan file's DOE rows, optional / own fields, last detection (undo); merge source + report (Isomerization / General_MB); calculated DOE table open |

Table 3: State keys.

Static files carry a cache-buster (`script.js?v=N`). **Increase N in every HTML page that loads a file you change**, otherwise browsers keep the old copy.

## 3.3 Pairing rules (which DHA sample belongs to which GC line)

| Where | Rule | Code |
|---|---|---|
| Isomerization / General_MB Yield | each DHA sample takes the Base-table line of the same reactor closest in time within ±1 h (equal distance → the earlier line); without a line the wof% is still calculated, the naphtha balance shows an ERROR | `yield_table.calculate_yield_table` (`DATE_HOUR_TOLERANCE_HOURS`) |
| Reforming (sample → reactor, sheets, exports) | DHA time vs **GC Date/Time** of the line, −10 … +60 min, closest pairs first, each line used once; rows without their own Date/Time are not lines | `reactor_calc.pair_samples`, `reforming_reactors.js → pair` (`MATCH_BEFORE_S`, `MATCH_AFTER_S`, `BEFORE_MS`, `AFTER_MS`) |
| Condition of a line / sample | DOE row of the reactor whose Start ≤ t < End (End empty → Start + Duration → next condition → end of data); Reforming: the last condition of a reactor carries on after its End | `online_analysis.js → onlineConditionOf`, `calculation_table.js → assignBaseConditions`, `reactor_calc.condition_at` |

Table 4: Pairing and condition rules.

# 4. Code map

| Path | Responsibility |
|---|---|
| `app.py`, `run_app.py`, `run_dashboard.bat` | app factory; launcher (port choice, health check); Windows start-up (finds or installs Python, offline wheels) |
| `backend/routes/api.py` | all shared API routes |
| `backend/services/run_plan_service.py`, `run_plan_template.py`, `RunPlan.py` | Run Plan reader (universal template + older layouts), pre-run profile |
| `backend/loaders/xls_loader.py` | Isomerization DHA reader (HEADER, COMPONENT_LIST, OCTANE_NUMBERS, PHYSICAL_PROPERTIES) |
| `backend/calculations/component_category.py` | COMPONENT_LIST → 15 reported components + 7 carbon-range groups (elution order) |
| `backend/calculations/isomerization_reference.py` | **Isomerization reference values** (carbon fractions, gas, conversions, selectivities, molar volume) and the Run Plan feed reader |
| `backend/calculations/yield_table.py` | **Isomerization Yield table** and the naphtha balance (`base_updates`) |
| `backend/services/calculation_table_service.py` | Base table on the server (fallback of "Sync from Online Analysis"), tag mappings |
| `backend/services/online_analysis_service.py` | GC / operating export reader (column clean-up, reactor mapping) |
| `backend/services/online_units.py` | **General_MB unit conversion**, internal standard, built-in molar masses |
| `backend/services/mass_balance.py` | **General_MB mass balance** per sample × reactor |
| `backend/services/custom_table_service.py` | safe formula engine of the Custom table (whitelisted AST, no `eval`) |
| `backend/services/excel_export_service.py`, `historian.py`, `run_data.py`, `sync_source.py`, `dialog_service.py` | Export Complete, run history, saved runs, OneDrive folders (searched with sub-folders; Run Plan found by name or by its Plan + DOE sheets), native file pickers |
| `backend/services/doe_infer.py` | **DOE conditions from the operating data** (6.14.0): conditions per block from the tags, used by Run Plan → DOE → Advanced → Detect conditions |
| `backend/reforming/` | Reforming package: `dha_loader.py`, `unknowns.py` (unknown peaks → carbon number), `service.py`, `operating.py`, `operating_merge.py` (many exports → one), **`reactor_calc.py`** (reactor sheets), `sync_source.py`, `routes.py` |
| `features/data_integrity/` | removable plug-in: statistics and MAD outlier flags |
| `frontend/js/run_plan.js` `renderFeedTemplate` | Feed tab (6.14.1): identity line of the text properties, one strip of numeric properties, tables without values as one-line cards, group-type stacked bar |
| `frontend/js/` | one script per page + shared helpers (`navigation.js`, `guide.js`, `data_sync.js`, `export_complete.js`, `mb_core.js`, `online_merge.js` (folder of exports → merged import, every process), `doe_editor.js` (DOE editor, Detect conditions, caution box), `reforming_*.js`) |
| `scripts/docs/` | builders of the user documentation, the picture guide and this guide |
| `tests/` | pytest suite and the reference fixtures |

Table 5: Code map.

# 5. Formula reference

Symbols used throughout: $t$ time of a record; $y_i$ mole (vol) percent of component $i$ in a gas analysis (ESTD value of the export); $w_i$ mass percent of $i$ in a DHA analysis; $MW$ molar mass (g/mol); $n_{C}$ carbon atoms; $F$, $m$ mass flow (g/h); $V$ volume flow (Nl/h); $C$ carbon flow (g C/h). Flows are per hour, percentages ×100.

## 5.1 Run Plan (Excel template, read by `run_plan_template.py`)

The template calculates the planned flows; the dashboard reads the results and uses the time windows.

$$V_{H_2} = \frac{m_{H_2}}{M_{H_2}} \times 22.4 \times \frac{293}{273}\qquad F_{liq} = \text{LHSV} \times V_{cat} \times \rho_{feed}\quad\text{or}\quad F_{liq} = \text{WHSV}\times m_{cat}\times f_{corr}$$

$$t_{end} = t_{start} + \text{Duration}\qquad \text{TOS} = \frac{t - t_{cut\text{-}in}}{1\ \text{h}}\qquad \Delta t_{step} = \frac{|T_{target}-T_{start}|}{\text{ramp}} + \Delta t_{hold}$$

Feed Cut-In: Plan label "Feed Cut-In", else the pre-run setting "Feed cut-in (date, time)" of each block, else the block's first DOE start. Feed tables must total 100 ± 0.5 %.

## 5.2 Isomerization — Offline Analysis

- **Table-2 grouping** (`component_category.py`): the 15 reported components keep their column; every other peak is summed into the group of the normal paraffins it elutes between (C3 & Below, C3-C4, C4-C5, C5-C6, C6-C7, C7-C8, C8+). Elution order and carbon number decide, **not** the retention index.
- **Table-3**: octane numbers (OCTANE_NUMBERS B1:B4) and Carbon, Hydrogen, Molecular Weight, Specific Gravity (PHYSICAL_PROPERTIES).

## 5.3 Isomerization — Base table (per GC line)

Browser: `calculation_table.js → reconstructBaseRows`; server copy: `calculation_table_service.reconstruct_base_table`. $V_{N_2}$ = N2 dilution flow tag of the reactor (`10i1FIC01…04`, `10i2FIC01…04`) ÷ 1000 (NmL/h → Nl/h); $T$, $P$ = `10i1TIC02`/`10i1PIC01` (R1-R4), `10i2TIC02`/`10i2PIC01` (R5-R8).

$$y_{naphtha} = 100 - (y_{H_2} + y_{N_2})\qquad H_{2,out} = \frac{V_{N_2}}{y_{N_2}/100}\cdot\frac{y_{H_2}}{100}\cdot 0.0416\cdot 2$$

$$N_{out} = \frac{V_{N_2}}{y_{N_2}/100}\cdot\frac{y_{naphtha}}{100}\cdot 0.0416\cdot MW\qquad \frac{N}{H_2} = \frac{y_{naphtha}\cdot MW}{y_{H_2}\cdot 2}$$

$MW$ is the feed MW for a line without a DHA sample and the sample's DHA molecular weight for a line with one. **Carbon_out and Naphtha_in** need the carbon of the line's own DHA sample; they are filled by the Yield calculation (5.4, `base_updates`): $C_{out} = N_{out}\cdot C_{naphtha}/100$, $N_{in} = C_{out}/(C_{feed}/100)$. Lines without a DHA sample leave them empty.

## 5.4 Isomerization — Yield table (per DHA sample) — `yield_table.calculate_yield_table`

Reproduces the Reactor sheets of the isomerization workbook (row numbers in brackets). Reference values in `isomerization_reference.py`.

$$C_{naphtha} = \sum_i f_{C,i}\, w_i \quad[28]\qquad r = \frac{N_{out}}{N_{feed}} = \frac{C_{feed}}{C_{naphtha}}\quad[31/32]$$

$$\text{wof}_i = w_i\cdot r\quad[58\text{-}76]\qquad \text{Total} = \sum_i \text{wof}_i\quad[77]$$

$$\text{Gas} = \text{wof}_{C_3\&below} + \text{wof}_{C3\text{-}C4} + \text{wof}_{propane} + \text{wof}_{i\text{-}C_4} + \text{wof}_{n\text{-}C_4} + \text{wof}_{C4\text{-}C5} + \text{wof}_{C5\text{-}C6}\quad[79]$$

$$\text{C}_5^+ = \text{Total} - \text{Gas}\quad[80]\qquad H_{2,consumption} = \text{Total} - 100\quad[81]$$

$$X_{n\text{-}C_k} = 100\cdot\frac{w_{feed,n\text{-}C_k} - \text{wof}_{n\text{-}C_k}}{w_{feed,n\text{-}C_k}}\quad[84\text{-}86]\qquad S_j = 100\cdot\frac{\sum_{p\in j}\text{wof}_p}{w_{feed,n\text{-}C_k} - \text{wof}_{n\text{-}C_k}}\quad[88\text{-}100]$$

With the sample's GC line (±1 h): $N_{out}$ and $H_{2,out}$ as in 5.3 with the DHA molecular weight, and

$$N_{feed} = \frac{N_{out}\cdot C_{naphtha}}{C_{feed}}\ [32]\qquad H_{2,in} = H_{2,out} + \frac{N_{feed}\cdot H_{2,consumption}}{100}\ [104]$$

$$\text{LHSV} = \frac{N_{feed}}{\rho_{feed}\cdot V_{cat}}\ [20]\qquad \frac{H_2}{N}\Big|_{mol} = \frac{H_{2,in}/2}{N_{feed}/MW_{feed}}\ [21]$$

| Symbol | Meaning | Source |
|---|---|---|
| $f_{C,i}$ | carbon mass fraction of component / group $i$ | `isomerization_reference.CARBON_FRACTION` (sheet column C) |
| $w_i$ | wt% of the DHA sample | Offline Table-2 |
| $C_{feed}$, $MW_{feed}$, $\rho_{feed}$ | feed carbon wt%, molar mass, density | Run Plan Feed (Carbon, Molecular Weight, Density @ 15 °C) |
| $w_{feed,n\text{-}C_k}$ | n-hexane / n-heptane / n-octane wt% of the feed | Run Plan Feed liquid composition |
| $V_{cat}$ | catalyst volume (ml) of the reactor | Run Plan Plan "Catalyst volume" |
| $j$ (selectivities) | 2,2-DMB, 2,3-DMB, 2-MP, 3-MP, i-C6 (sum) of n-C6; 2-MH, 3-MH, C6-C7, i-C7 of n-C7; C7-C8 (= i-C8) of n-C8 | `isomerization_reference.SELECTIVITIES` |

Table 6: Symbols of the Isomerization yield.

Note: the H2 consumption of the workbook's "Method 2", $(N_{out}H_{naphtha} - N_{feed}H_{feed})/N_{feed}$, equals $100(r-1)$, i.e. Method 1 whenever the DHA totals 100 %.

## 5.5 General_MB — Online Analysis units (`online_units.py`)

Internal standard (IS) = Argon or N2. Feed composition per DOE condition from the bypass (reactor 0) lines inside the condition window:

$$y_{j,feed} = \frac{1}{N_b}\sum_b y_{j,b}\qquad MW_{mix} = \frac{\sum_j y_{j,feed}MW_j}{\sum_j y_{j,feed}}\qquad w_{IS} = \frac{y_{IS,feed}MW_{IS}}{y_{IS,feed}MW_{IS} + y_{mix,feed}MW_{mix}}$$

$$F_r = F_{total}\frac{V_r}{\sum_k V_k}\qquad F_{IS,r} = F_r\, w_{IS}\quad\text{(export has 01i14FI01)}\qquad F_{IS,r} = \frac{V_r}{22.414}\cdot\frac{y_{IS,feed}}{100}\cdot MW_{IS}\quad\text{(volume route)}$$

$$m_i = \frac{y_i MW_i}{y_{IS} MW_{IS}}F_{IS,r}\qquad V_{out} = V_r\frac{y_{IS,feed}}{y_{IS}},\ V_i = \frac{y_i}{100}V_{out}\qquad C_i = \frac{12.011\,n_{C,i}}{MW_i}m_i$$

$MW_i$, $n_{C,i}$: Run Plan Feed → Molecular weights (tbl_MW), then gas and liquid tables; the built-in table `online_units.COMPONENTS` only fills gaps (labelled "built-in"). Gas feed of a line: export (`01i14FIC0r` NmL/h, `01i14FI01` g/h), else the DOE "Total gas (Nl/h)" of the condition.

## 5.6 General_MB — Liquid, ZMB and Mass Balance (`online_liquid.js`, `zmb.js`, `mass_balance.py`, `mb_core.js`)

$$\Delta t_s = t_{finished}-t_{started}\qquad L = 100 - 100\frac{m_{HC}+m_{aq}}{m_{TLP}}\qquad F_{HC} = \frac{m_{TLP}-m_{aq}}{\Delta t_s},\ F_{aq} = \frac{m_{aq}}{\Delta t_s}$$

$$F_{liq,feed} = \frac{1}{n}\sum_k \frac{m_k}{t_{end,k}-t_{start,k}}\ \text{(ZMB pump check; else DOE liquid flow)}$$

Per sample × reactor, averaged over the chosen GC lines ($X_{avg} = \frac{1}{N}\sum X_l$, default: the reactor's OK lines of the condition without the first):

$$F_{j,feed} = F_{IS,r}\frac{y_{j,feed}MW_j}{y_{IS,feed}MW_{IS}}\qquad \text{MB} = \frac{G_{out}+F_{HC}+F_{aq}}{G_{feed}+F_{liq,feed}}\times100\qquad \text{CB} = \frac{C_{gas,out}+C_{liq,out}}{C_{gas,feed}+C_{liq,feed}}\times100$$

Component table on basis $Q$ = carbon (g C/h), mass (g/h) or moles (mmol/h); $R$ = reference reactant(s), default the component with the most negative net carbon:

$$X_i = \frac{Q_{i,feed}-Q_{i,out}}{Q_{i,feed}}100\qquad S_i = \frac{Q_{i,out}-Q_{i,feed}}{\sum_R (Q_{r,feed}-Q_{r,out})}100\qquad Y_i = \frac{Q_{i,out}-Q_{i,feed}}{\sum_R Q_{r,feed}}100\qquad \text{wof}_i = \frac{m_{i,out}}{G_{feed}+F_{liq,feed}}100$$

## 5.7 Reforming (`backend/reforming/`)

**Unknown peaks** (`unknowns.py`): a lumped "Cn Unknowns" row keeps n; an Unidentified peak takes the carbon number of its neighbours when both agree, else of the previous identified peak (leading peak → next one; none at all → round(RI/100)); clamped to C1-C15; a lump already counted in a family is not counted twice.

**Reactor of a GC line** (`reactor_calc.assign_reactors`): Sampled_reactor 1-8 as exported; a line exported 0 / blank but with naphtha ≥ 2 vol% gets the reactor that continues the GC's sampling cycle (smallest repeating period of the reactors before it); real bypass lines stay 0.

**Merging exports** (`operating_merge.py`): one line per operating Date/Time; among copies the one without locale-damaged numbers wins, then GC areas present, Sampled_reactor filled, more numbers, newer file; a 0 label takes another copy's label; GC-only rows once (dropped when an operating line has the same injection ±5 s); sorted by GC Date/Time.

**Reactor sheet** (`reactor_calc.calculate_line`, rows of the Method 2 workbook):

$$y_{H_2} = \frac{A_{H_2} - 180057}{179209}\ [28]\qquad y_{N_2} = \frac{A_{N_2}-5710532}{4716081}\ [29]\qquad A = \frac{\text{ESTD}}{k_{RF}}\ \text{when the export has no area}$$

$$C_{feed} = \frac{100\,C}{C+H}\ \text{(Run Plan Feed, as 'Blend Feed Properties' H9)}\qquad C_{naphtha} = \sum f_{C,i}w_i\ [33]$$

$$H_{2,out} = \frac{V_{N_2}}{y_{N_2}/100}\frac{y_{H_2}}{100}0.0416\cdot2\ [35]\qquad N_{out} = \frac{V_{N_2}}{y_{N_2}/100}\frac{y_{naphtha}}{100}0.0416\,MW_{DHA}\ [36]\qquad N_{feed} = \frac{N_{out}C_{naphtha}}{C_{feed}}\ [37]$$

$$H_{2,gen} = 100\frac{N_{feed}-N_{out}}{N_{feed}}\ [234]\qquad \text{wof}_i = w_i\frac{100-H_{2,gen}}{100}\ [134\text{-}223]$$

$$\text{Gas} = \text{wof}(P\,C_1\text{-}C_4 + iP\,C_4 + O\,C_2\text{-}C_4 + U\,C_1\text{-}C_4)\ [235]\qquad C_5^+ = 100 - \text{Gas} - H_{2,gen}\ [236]$$

$$\text{LHSV} = \frac{N_{feed}}{\rho\,V_{cat}}\ [25]\qquad \frac{H_2}{N}\Big|_{mol} = \frac{H_{2,out}/2}{N_{feed}/MW_{feed}}\ [26]\qquad \frac{N}{H_2}\Big|_{inlet} = \frac{N_{feed}}{H_{2,inlet}}\ [251]$$

$V_{N_2}$ = DOE "N2 dilution flow (NLPH)" of the line's condition; $H_{2,inlet}$ = DOE "H2 Flow (gms/h)"; T/P by block; yields from `YIELD_START_H` (12 h) after the block's Feed Cut-In (before: wof = wt, yields "—").

## 5.8 DOE editor and DOE from the operating data (6.14.0)

**Editor rows** (`doe_editor.js buildRows`): a condition holds block values (typed in the lead row = the first online reactor of the block) and per-reactor overrides, plus per-reactor `comment` (→ Remarks) and `catalyst` (General_MB main column; drop-down of the Plan catalysts, blank = the reactor's Plan catalyst); an offline reactor gets no row. Optional columns ("+ More fields": `sv`, `ratio`, `gas`, Catalyst or H2) and own fields (`x:<name>`, written as extra DOE columns) use the same block / override rule. Each online reactor gets one DOE row with the workbook's columns:

$$\text{Duration} = t_{end}-t_{start}\qquad H_2\,[\text{NLPH}] = \frac{\dot m_{H_2}}{M_{H_2}}V_m\quad(M_{H_2}=2,\ V_m=24.041\ \text{L/mol, template Plan C29/C30})$$

$$\text{Total gas} = H_2\,[\text{NLPH}] + N_2\qquad \text{LHSV} = \frac{\dot m_{liq}}{\rho_{feed}V_{cat}}\qquad \frac{H_2}{N}\Big|_{mol} = \frac{\dot m_{H_2}/2}{\dot m_{liq}/MW_{feed}}\qquad \text{GoR} = \frac{\text{Total gas}}{\dot m_{liq}/\rho_{feed}}$$

A typed space velocity, ratio or total gas replaces the calculated value. Layout (6.14.2 / 6.14.3): the page's global table rules (`dashboard.css`: `td` right-aligned, `table{min-width:1450px}`, alignment by column position) would misalign the editor, whose first row per condition has an extra rowspan "Cond." cell; every editor cell is therefore aligned explicitly (`#doeEditor .doe-ed-table td` centred, comments left), the table fills the card (`width:100%; min-width:0`), inputs fill their columns with minimum widths, and the Online/Offline column is sticky on the right. The calculated DOE table below the editor is collapsed (`ils_doe_matrix_open`). Check = OK, or "Missing: …" (Start, T, P, liquid, H2 except General_MB, N2 except General_MB; End except for the last condition of a block, which may run open); in the editor such cells are outlined red. Conditions the Run Plan file also has are replaced by the file when it is loaded again unless they were edited here; detected conditions are always replaced by the file.

**Conditions from the operating data** (`doe_infer.infer_conditions`). Tags per block: temperature `10i1TIC02` / `10i2TIC02`, pressure `10i1PIC01` / `10i2PIC01`; per reactor r: gas feed `01i14FIC0r` (NmL/h), N2 dilution `10i1FIC0k` / `10i2FIC0k` (NmL/h, k = position in the block), liquid `02i2FIC0r` (g/h). Steps:

1. A value $v$ more than 8× the run median $m$ of its tag is scaled back by $10^k$ when $v/10^k$ is within a factor 1.6 of $m$ (locale-damaged exports: 699.797 → 6.99797 barg); a value still 10× away from the median of its neighbours is dropped. A flow whose 75th percentile in the run is below the on-level (liquid 0.3 g/h, N2 100 NmL/h) belongs to a reactor that is never fed: it is set to 0 (sensor noise).
2. Lines in time order join the current stretch while every signal is within tolerance of the stretch's median: T ±1 °C, P ±0.3 bar, liquid ±max(0.05 g/h, 8 %), N2 ±max(100 NmL/h, 8 %); two values both below the on-level are equal. A differing line is a blip (next line back at the level), the start of a new stretch (next line agrees with it) or a transition (ramp).
3. Stretches of fewer than 2 lines are transitions; neighbouring stretches at the same level are joined; only stretches with a reactor online are conditions. A reactor is online when ≥ 60 % of its lines have liquid ≥ 0.3 g/h (exports without liquid tags: gas ≥ 50 NmL/h; no flow tags: unknown, kept).
4. Start = the first line after the previous condition (the first condition: the first fed line of the ramp); end = the next start, or the last line before a pause > 4 h; the last condition is open. Values = medians: T to 0.5 °C, P to 0.1 bar; $\dot m_{H_2} = \frac{F_{gas}}{1000}\frac{M_{H_2}}{V_m}$, N2 = FIC/1000.

**Detect conditions** (Advanced, `doe_editor.js mergeDetected`; only when the user presses the button — nothing is filled automatically since 6.14.1): a detected condition that starts after the end of the block's last DOE condition (or after its start, with another T/P, when it has no end) is added (its open predecessor gets the new start as end); its flows keep the previous DOE condition's values when the measured flow did not change (within ±8 %), else the measured ones. Overlapping conditions only get their blank values filled; a different T (> 1 °C) or P (> 0.3 bar) is reported, never overwritten. Undo restores the DOE before the last detection.

## 5.9 Plots and Data Integrity

$$\bar y_k = \frac{1}{n_k}\sum_{j=k-h}^{k+h} y_j,\ h = \frac{w-1}{2},\ w\in\{3,5,7\}\ (\texttt{plots.js → movingAverage})\qquad z_j = \frac{0.6745\,(x_j - \tilde x)}{\text{MAD}}$$

A value is flagged when $|z|$ exceeds the sensitivity (default 3.5, `features/data_integrity/feature.py`); groups with fewer than 3 values or MAD = 0 are not scored. Data are never changed.

## 5.10 Formulas that still exist in two places

| Formula | Server (source of truth) | Browser copy | When you change it |
|---|---|---|---|
| Base table (5.3) | `calculation_table_service.reconstruct_base_table` | `calculation_table.js`, `custom_table.js`, `plots.js` (`reconstructBaseRows` / base rebuild) | change all four, or move the browser to the server result |
| Mass balance metrics (5.6) | `mass_balance.py` (per sample) | `mb_core.js` (component metrics on the basis chosen in the page) | keep the two in step; `tests/test_mass_balance.py` covers the server |
| Reforming pairing (3.3) | `reactor_calc.pair_samples` | `reforming_reactors.js → pair` | same windows in both |

Table 7: Duplicated formulas.

# 6. Reference values you may need to change

Change a value **only in the file named**, run the tests (chapter 8), increase the version (`VERSION`) and add a line to `CHANGELOG.md`.

| Value | Current | File → name | Used for |
|---|---|---|---|
| Molar gas volume factor | 0.0416 mol/Nl | `isomerization_reference.MOLAR_VOLUME`, `reactor_calc.MOLAR_VOLUME_FACTOR`, `calculation_table.js` (0.0416) | H2 / naphtha flows from N2 dilution |
| Carbon fractions (Isomerization) | sheet column C (e.g. n-Hexane 0.8354, Unidentified(<C3) 0.8) | `isomerization_reference.CARBON_FRACTION` | $C_{naphtha}$, naphtha feed, wof |
| Gas definition (Isomerization) | C3 & Below, C3-C4, Propane, i-/n-Butane, C4-C5, C5-C6 | `isomerization_reference.GAS_COMPONENTS` | Gas, C5+ |
| Conversions / selectivities | n-C6/7/8; i-C6, i-C7, i-C8 groups | `isomerization_reference.CONVERSIONS`, `SELECTIVITIES` | Yield table columns |
| Table-2 reported components and groups | 15 + 7 | `component_category.REPORTED_COMPONENTS`, `N_PARAFFINS`, `UNIDENTIFIED_GROUPS` | Offline Table-2 |
| Carbon fractions (Reforming) | per family × C1-C15 | `reactor_calc.CARBON_FRACTION` | $C_{naphtha}$ |
| Gas cells (Reforming) | P C1-4, iP C4, O C2-4, U C1-4 | `reactor_calc.GAS_CELLS` | Gas yield |
| GC calibration (Reforming) | H2: slope 179209, intercept 180057; N2: 4716081, 5710532 | `reactor_calc.GC_CALIBRATION` | H2 / N2 vol% from areas — **re-enter after every GC recalibration** (the Isomerization workbook of Sep 2026 used H2 177023 / 178901) |
| GC response factors | H2 5.63044e-6, N2 2.09541e-7 (default; learnt from each file) | `reactor_calc.GC_RESPONSE_FACTOR` | areas from ESTD when the export has none |
| Yield start (Reforming) | 12 h after cut-in | `reactor_calc.YIELD_START_H` (also "Yields from" box on the page) | wof / yields |
| Naphtha threshold for cycle inference | 2 vol% | `reactor_calc.NAPHTHA_MIN_VOL` | reactor of lines exported with 0 |
| Pause reported between GC lines | 4 h | `reactor_calc.GAP_H`, `operating_merge.GAP_H`, `reforming_reactors.js GAP_MS` | data checks, "No operating data" |
| Same-injection window for GC-only rows | 5 s | `operating_merge.GC_SAME_S` | merge |
| Pairing windows | Isomerization ±1 h; Reforming −10 … +60 min | `yield_table.DATE_HOUR_TOLERANCE_HOURS`; `reactor_calc.MATCH_BEFORE_S/AFTER_S`, `reforming_reactors.js BEFORE_MS/AFTER_MS` | DHA ↔ GC line |
| Tag names | N2 `10i1FIC01…04`, `10i2FIC01…04`; T `10i1TIC02`/`10i2TIC02`; P `10i1PIC01`/`10i2PIC01`; gas `01i14FIC0r`, `01i14FI01` | `calculation_table_service.FIC_MAPPING / TEMPERATURE_MAPPING / PRESSURE_MAPPING`, same names at the top of `calculation_table.js`, `custom_table.js`, `plots.js`; `online_units._line_flows` | reading the export |
| Molar masses | Run Plan tbl_MW first; built-in fallback | `online_units.COMPONENTS`, `MW_AR` 39.948, `MW_C` 12.011, `MOLAR_VOLUME` 22.414, `INTERNAL_STANDARDS`, `NAME_KEYS`, `ALIASES` | General_MB units |
| Outlier sensitivity | 3.5 | `features/data_integrity/feature.py` (`threshold`) | Data Integrity |
| OneDrive auto-sync interval | 5 min | `data_sync.js POLL_MS` | sync bar |
| Sub-folder levels searched in a synced folder | 3 | `sync_source.SEARCH_DEPTH` | sync bars |
| DOE detection tolerances | T ±1 °C, P ±0.3 bar, flows ±8 % | `doe_infer.TOLERANCE`, `FLOW_TOLERANCE`, `N2_TOLERANCE` | Detect conditions |
| Flow on-levels / online share | liquid 0.3 g/h, N2 100 NmL/h, 60 % | `doe_infer.ON_LEVEL`, `ON_SHARE`, `GAS_ON` | Detect conditions |
| Lines per detected condition / pause | 2 lines / 4 h | `doe_infer.MIN_LINES`, `GAP_H` | Detect conditions |
| H2 molar mass and gas molar volume of the DOE | 2 g/mol, 24.041 L/mol | `doe_infer.H2_MOLAR_MASS`, `MOLAR_VOLUME`; `doe_editor.js` same names | DOE rows, Detect conditions |
| DOE tags per block / reactor | see 5.8 | `doe_infer.BLOCKS`, `GAS_TAG`, `LIQUID_TAG` | Detect conditions |
| Saved-run limit | 25 MB | `run_data.MAX_STATE_BYTES` | Save Run Details |
| Export limits | 200 000 rows, 500 columns, 40 images | `excel_export_service.MAX_ROWS / MAX_COLUMNS / MAX_IMAGES` | Export Complete |

Table 8: Changeable values.

Values that are **not** in the code but in the Run Plan workbook (change them there, per run): feed carbon / hydrogen / MW / density / composition, gas feed composition and molar masses (tbl_MW), catalyst volume and amount per reactor, DOE temperatures, pressures, space velocities, H2 and N2 dilution flows, condition dates, pre-run steps, Feed Cut-In.

# 7. Recipes

**Change a formula.** Find it in chapter 5 → change the server function → if it is listed in 5.10, change the browser copy too → update the expected values in the test that covers it (chapter 8) → `python -m pytest -q tests` → bump the cache-buster of any changed `.js` → `VERSION` + `CHANGELOG.md` + this guide.

**Add an Isomerization component or group.** `component_category.REPORTED_COMPONENTS` (name → carbon number) or `UNIDENTIFIED_GROUPS`; give it a carbon fraction in `isomerization_reference.CARBON_FRACTION` (the Yield table refuses a component without one: `ERROR: no carbon fraction for …`); add it to `GAS_COMPONENTS` / `SELECTIVITIES` if needed.

**Add a Yield-table column.** Add the name to `isomerization_reference.SAMPLE_COLUMNS` and set it in `yield_table._sample_values`. The page, plots, exports and history pick up new columns automatically.

**Add a reactor tag or change a tag name.** Change the mappings listed in table 8 (server and the three browser copies). Reforming reads its tags in `reactor_calc.calculate_line`.

**New GC calibration.** Reforming: `reactor_calc.GC_CALIBRATION` (slope, intercept per gas). The response factor is learnt from each export.

**Add a Run Plan field.** Add the cell / row to `run_plan_template.py` (universal template) and to the template workbook (`tests/fixtures/run_plan/RunPlan_Template*.xlsx`, builders in `scripts/run_plan_examples/`); it arrives in `runPlanDashboardState`; read it where needed (e.g. `isomerization_reference.feed_from_run_plan`, `reactor_calc.plan_context`).

**Add a state key.** Write it in sessionStorage, then add it to `historian_save.js STATE_KEYS` and `run_data.js sourceKeys` so saved runs keep it.

**Add a process.** Add the tab in `run_plan.html`/`run_plan.js` and the value to `window.ILSProcess` (`navigation.js`); put the process's own code in its own package and `*.js` files that wrap shared functions only when the process is active (see the Reforming package as the model); add its reference workbook test.

**Add a guide step.** `guide.js TOURS[pageKey]` = [selector, title, text]; the picture guide uses the same texts (`scripts/docs/`).

**Release.** Tests green → browser check of the changed pages → `VERSION`, `CHANGELOG.md`, `README.md`, `ILS.md`, (Reforming) `REFORMING_PROGRESS.md` → rebuild the documents (`scripts/docs/README.md`).

# 8. Tests

Run `python -m pytest -q tests` (≈ 7 s). Every formula of chapter 5 is covered:

| Test file | What it proves |
|---|---|
| `test_isomerization_yield.py` | all 66 sample columns of the isomerization workbook (Reactor1-8): wof%, Gas, C5+, H2 consumption, conversions, selectivities, carbon, naphtha balance, LHSV, H2/naphtha — 1e-9; the workbook's own mistakes are asserted explicitly |
| `test_online_units.py` | General_MB mass and carbon flows equal the MassBal workbook R6_MB; R08 export with the Run Plan |
| `test_mass_balance.py` | closure, carbon balance, conversion / selectivity / yield, chemistry-independent reference |
| `test_reforming_reactor_calc.py` | every reactor-sheet formula, yield start, block tags, ESTD route, pre-run lines, last condition |
| `test_reforming_reactors.py`, `test_reforming_operating_merge.py` | reactor per GC line, cycle inference, merging exports |
| `test_doe_infer.py` | DOE conditions from the operating data: steps, blips, damaged values, unfed reactors, pauses, the R08 export, folders |
| `test_run_plan_*.py`, `test_sync_and_export.py` | Run Plan reader, molecular weights, synced folders, Export Complete |

Table 9: Test files.

Fixtures (`tests/fixtures/`) hold the reference workbooks or the values extracted from them (`isomerization/rheinland_reactor_sheets.json`). When a reference workbook changes, extract the new values and keep the test.

# 9. Known differences from the reference workbooks (deliberate)

| Workbook | Cell(s) | Workbook does | Dashboard does |
|---|---|---|---|
| Isomerization, all Reactor sheets | row 84 (n-C6 conversion) | multiplies naphtha out by the n-hexane **wof%** (row 67), so the out/feed ratio is applied twice | uses the wt% as rows 85-86 do for n-C7 / n-C8 |
| Isomerization, Reactor8 | rows 89-91 (2,3-DMB, 2-MP, 3-MP selectivity) | denominators use rows 47-49 instead of n-hexane (row 46) | n-hexane for all i-C6 selectivities |
| Isomerization, Reactor7 | row 79 from column N | `=SUM(#REF!, …)` (broken reference) | the Gas definition of the other sheets |
| Isomerization and Reforming | first column of each reactor sheet | 273/293/22.4 instead of 0.0416 (0.012 %), no yields | 0.0416 everywhere; yields from the yield start |
| Isomerization | a line with H2 + N2 ≥ 100 vol% | negative naphtha flows | ERROR "no naphtha on the GC line" in the balance cells |
| Reforming | LHSV from column O, single R6 columns | typed catalyst volume 2 ml, typed N2 3.78 / 4.7 NLPH | Run Plan catalyst volume and DOE N2 flow |

Table 10: Deliberate differences.

# 10. Deployment and maintenance

- **Start**: `run_dashboard.bat` (Windows; finds or installs Python, offline wheels in `wheels/`), or `python run_app.py`; Docker: `docker-compose up` (gunicorn on port 5001).
- **Settings**: `config/settings.json` (host, port, default folders); env vars `DASHBOARD_USER` / `DASHBOARD_PASS` (login), `DASHBOARD_DATA_INTEGRITY=0`.
- **Versions**: `VERSION` (shown in the menu bar), `CHANGELOG.md`; earlier versions stay recoverable (git history, `backups/`).
- **Documents**: `scripts/docs/README.md` explains how the user documentation, the picture guide and this guide are built.
