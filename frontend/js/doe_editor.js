// DOE editor (6.14.0; 6.14.1 comments, optional fields, Advanced detection) — Run Plan page, DOE tab.
//
// The DOE of the Run Plan workbook is the list of test conditions (one row per condition, block and reactor). Filling it
// in Excel for every new condition takes time, so the DOE tab has an editor:
//   - one table per block (Block-1 = R1-R4, Block-2 = R5-R8), one group of rows per condition, one row per reactor;
//   - what is typed in the first online reactor of a block (the lead row) is used for every reactor of that block; a value
//     typed in another reactor's row overrides it for that reactor only (orange; empty = back to the block value);
//   - the switch on the right takes a reactor offline for that condition (it gets no DOE row);
//   - fields: Start, End, Temperature, Pressure, H2 (g/h) (General_MB: Catalyst, a drop-down of the Plan's catalysts per
//     reactor), Naphtha / liquid (g/h), N2 (NLPH) and a Comment per reactor (→ the DOE "Remarks"); a required field left
//     blank is outlined red (End may stay blank for the condition still running);
//   - "+ More fields" shows optional columns (space velocity, H2/Naphtha or GoR, Total gas, H2 or Catalyst) and fields the
//     user names ("own fields", written as extra DOE columns);
//   - "+ Add condition" continues a block (start = the previous end, values copied);
//   - Advanced (collapsed): "Detect conditions" reads the conditions from the operating exports (/api/doe/infer,
//     backend/services/doe_infer.py), adds those the DOE does not have yet and fills blank values — only when pressed;
//     nothing is sent to the DOE automatically (6.14.1).
// The editor writes the rows of runPlanDashboardState.doeData — every page reads the DOE from there — with the same
// columns as the workbook (Duration, H2 flow NLPH, Total gas, Liquid flow, LHSV, H2/Naphtha, Check, Catalyst calculated
// as in the template unless typed). Conditions edited here are kept when the Run Plan file is loaded again (the
// workbook's conditions replace untouched and detected ones); "Reset to the Run Plan file" drops all edits.
// State: sessionStorage ils_doe_editor {run, process, conditions, fileRows, extras, custom, autoSig, undo}; saved with the run.
// The caution box: leaving the Run Plan page for Offline Analysis (Next or the menu) with an incomplete DOE asks first.
(() => {
    if (window.ILSDoe) return;
    const STATE_KEY = 'ils_doe_editor';
    const RP_KEY = 'runPlanDashboardState';
    const BLOCKS = { 'Block-1': ['R1', 'R2', 'R3', 'R4'], 'Block-2': ['R5', 'R6', 'R7', 'R8'] };
    const H2_MOLAR_MASS = 2;                       // template Plan C29
    const MOLAR_VOLUME = 24.0410256410256;         // template Plan C30 (22.4 × 293/273)
    const DEFAULT_COLUMNS = ['Condition No.', 'Block', 'Start Date', 'End Date', 'Temperature (°C)', 'Pressure (barg)',
        'Reactor ID', 'H2 Flow (gms/h)', 'Naphtha / liquid Flow (gms/h)', 'N2 dilution flow (NLPH)', 'LHSV (/h)',
        'H2/Naphtha (mol.basis)', 'Remarks', 'Duration (h)', 'H2 flow (NLPH)', 'Total gas (Nl/h)',
        'Liquid flow if fed (gms/h)', 'Check', 'Catalyst'];
    const COL = {
        start: 'Start Date', end: 'End Date', T: 'Temperature (°C)', P: 'Pressure (barg)', h2: 'H2 Flow (gms/h)',
        liquid: 'Naphtha / liquid Flow (gms/h)', n2: 'N2 dilution flow (NLPH)', gas: 'Total gas (Nl/h)',
    };
    const OWN = ['catalyst', 'comment'];           // per-reactor fields (no block value)
    const process = () => window.ILSProcess?.get?.() || 'isomerization';
    const isMB = () => process() === 'general_mb';
    const svName = (rp) => (rp?.doeData?.columns || []).find(c => /^(LHSV|WHSV)/i.test(c)) || 'LHSV (/h)';
    const ratioName = (rp) => (rp?.doeData?.columns || []).find(c => /^(H2\/Naphtha|GoR)/i.test(c)) || (isMB() ? 'GoR (Nl/ml)' : 'H2/Naphtha (mol.basis)');
    // the main columns; req: needed for "complete" (end: not for the condition still running)
    const FIELDS = () => [
        { key: 'start', label: 'Start', date: true, req: true },
        { key: 'end', label: 'End', date: true, req: true },
        { key: 'T', label: 'T (°C)', req: true },
        { key: 'P', label: 'P (barg)', req: true },
        isMB() ? { key: 'catalyst', label: 'Catalyst', select: true } : { key: 'h2', label: 'H2 (g/h)', req: true },
        { key: 'liquid', label: 'Naphtha / liquid (g/h)', req: true },
        { key: 'n2', label: 'N2 (NLPH)', req: !isMB() },
    ];
    // optional columns ("+ More fields"); typed values replace the calculated ones
    const EXTRA_FIELDS = (rp) => [
        { key: 'sv', label: svName(rp).replace(/\s*\(\/h\)/, ' (/h)'), hint: 'calculated from the liquid flow when blank' },
        { key: 'ratio', label: ratioName(rp).replace('(mol.basis)', '(mol)'), hint: 'calculated when blank' },
        { key: 'gas', label: 'Total gas (Nl/h)', hint: isMB() ? 'used when the export has no gas flows' : 'H2 + N2 when blank' },
        isMB() ? { key: 'h2', label: 'H2 (g/h)' } : { key: 'catalyst', label: 'Catalyst', select: true },
    ];
    const $ = s => document.querySelector(s);
    const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const readJson = (key) => { try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (e) { return null; } };
    const runNumber = () => { try { return (sessionStorage.getItem('ils_run_number') || localStorage.getItem('ils_run_number') || '').trim(); } catch (e) { return ''; } };
    const blank = v => v === null || v === undefined || String(v).trim() === '';
    const num = v => {
        if (blank(v)) return null;
        const n = Number(String(v).trim().replace(',', '.'));
        return Number.isFinite(n) ? n : null;
    };
    const round = (v, d) => (v === null || !Number.isFinite(v)) ? '' : Math.round(v * 10 ** d) / 10 ** d;

    // ------------------------------------------------------------------ dates
    function parseDate(v) {
        if (blank(v)) return null;
        const s = String(v).trim();
        let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
        if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
        m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
        if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
        const d = new Date(s);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    const pad = n => String(n).padStart(2, '0');
    const isoText = d => d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` : '';
    const inputText = v => { const d = parseDate(v); return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` : ''; };
    const shortText = v => { const d = parseDate(v); return d ? `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}` : ''; };

    // ------------------------------------------------------------------ Run Plan (in memory on the Run Plan page, else sessionStorage)
    const onRunPlanPage = () => !!document.getElementById('doePanel') && typeof doeData !== 'undefined';   // eslint-disable-line no-undef
    function runPlan() {
        if (onRunPlanPage()) {
            /* global doeData, planData, feedRows, feedTables, summary */
            return { doeData, planData, feedRows, feedTables, summary }; // eslint-disable-line no-undef
        }
        const saved = readJson(RP_KEY);
        return saved && (!saved.process || saved.process === process()) ? saved : null;
    }
    function planRow(rp, name) {
        return (rp?.planData?.rows || []).find(r => String(r.parameter || '').trim().toLowerCase() === name) || {};
    }
    function roles(rp) {
        const row = planRow(rp, 'reactor role');
        const out = {};
        Object.values(BLOCKS).flat().forEach((r, i) => { out[r] = String(row[`r${i + 1}`] ?? '').trim(); });
        return out;
    }
    const planCatalyst = (rp, r) => String(planRow(rp, 'catalyst')[`r${r.slice(1)}`] ?? '').trim();
    function catalystOptions(rp) {
        const row = planRow(rp, 'catalyst');
        return [...new Set(Object.values(BLOCKS).flat().map((r, i) => String(row[`r${i + 1}`] ?? '').trim()).filter(Boolean))];
    }
    function feedProperty(rp, pattern) {
        const rows = [...(rp?.feedTables?.properties?.rows || []).map(r => ({ k: r.label, v: r.value })),
            ...(rp?.feedRows || []).map(r => ({ k: r.component, v: r.value }))];
        const hit = rows.find(r => pattern.test(String(r.k || '')) && num(r.v) !== null);
        return hit ? num(hit.v) : null;
    }

    // ------------------------------------------------------------------ editor state
    function emptyState() { return { v: 2, run: runNumber(), process: process(), conditions: [], fileRows: [], extras: [], custom: [], autoSig: '' }; }
    function load() {
        const s = readJson(STATE_KEY);
        if (!(s && s.run === runNumber() && s.process === process())) return null;
        s.extras ||= []; s.custom ||= [];
        return s;
    }
    function save(state) { try { sessionStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch (e) { } }
    const condId = (block, no) => `${block}|${no}`;

    function fromRows(rows) {
        // one condition per (Block, Condition No.); the block values come from the first reactor with a feed
        const rp = runPlan();
        const groups = new Map();
        (rows || []).forEach(row => {
            const block = String(row.Block || '').trim() || (/^R[5-8]$/.test(String(row['Reactor ID']).trim()) ? 'Block-2' : 'Block-1');
            const no = String(row['Condition No.'] ?? '').trim();
            if (!no) return;
            const id = condId(block, no);
            if (!groups.has(id)) groups.set(id, { block, no, rows: [] });
            groups.get(id).rows.push(row);
        });
        return [...groups.values()].map(g => {
            const cols = { ...COL };
            const keys = Object.keys(g.rows[0] || {});
            cols.sv = keys.find(k => /^(LHSV|WHSV)/i.test(k));
            cols.ratio = keys.find(k => /^(H2\/Naphtha|GoR)/i.test(k));
            const fields = Object.keys(cols).filter(f => cols[f]);
            const byReactor = {};
            g.rows.forEach(r => { byReactor[String(r['Reactor ID'] || '').trim()] = r; });
            const fed = g.rows.find(r => (num(r[COL.liquid]) || 0) > 0 || (num(r[COL.h2]) || 0) > 0) || g.rows[0];
            const values = {};
            fields.forEach(f => { values[f] = fed[cols[f]] ?? ''; });
            const reactors = {};
            (BLOCKS[g.block] || []).forEach(r => {
                const row = byReactor[r];
                const over = {};
                if (row) fields.forEach(f => { if (String(row[cols[f]] ?? '') !== String(values[f] ?? '')) over[f] = row[cols[f]] ?? ''; });
                const cat = String(row?.Catalyst ?? '').trim();
                reactors[r] = { offline: !row, over, comment: String(row?.Remarks ?? '').trim(),
                    catalyst: cat && cat !== planCatalyst(rp, r) ? cat : '' };
            });
            if (!isMB()) {                       // Total gas is calculated from H2 + N2 outside General_MB
                values.gas = '';
                Object.values(reactors).forEach(x => { delete x.over.gas; });
            }
            return { id: condId(g.block, g.no), block: g.block, no: g.no, source: 'file', touched: false, values, reactors, auto: [] };
        });
    }

    function sortConditions(list) {
        return list.sort((a, b) => (a.block > b.block ? 1 : a.block < b.block ? -1 : 0)
            || ((parseDate(a.values.start)?.getTime() ?? Infinity) - (parseDate(b.values.start)?.getTime() ?? Infinity))
            || (Number(a.no) - Number(b.no)));
    }

    // The Run Plan file was (re)loaded: its conditions replace untouched and detected ones, edits made here stay.
    function reconcile(state, fileRows) {
        const fromFile = fromRows(fileRows);
        const byId = new Map(state.conditions.map(c => [c.id, c]));
        const out = [];
        fromFile.forEach(f => {
            const mine = byId.get(f.id);
            if (mine && mine.touched && mine.source !== 'auto') { out.push(mine); byId.delete(f.id); return; }
            byId.delete(f.id);
            out.push(f);
        });
        byId.forEach(c => { if (c.touched && !c.deleted) out.push(c); });
        state.conditions = sortConditions(out);
        state.fileRows = fileRows || [];
        return state;
    }

    function current() {
        const rp = runPlan();
        let state = load();
        if (!state) {
            state = emptyState();
            state.fileRows = rp?.doeData?.rows || [];
            state.conditions = sortConditions(fromRows(state.fileRows));
            save(state);
        }
        return state;
    }

    // ------------------------------------------------------------------ values of one reactor, completeness, rows
    function value(c, r, f) {
        if (f === 'comment') return c.reactors[r]?.comment ?? '';
        if (f === 'catalyst') return c.reactors[r]?.catalyst || planCatalyst(runPlan(), r);
        return (c.reactors[r]?.over && Object.prototype.hasOwnProperty.call(c.reactors[r].over, f)) ? c.reactors[r].over[f] : c.values[f];
    }
    const online = (c, r) => !c.reactors[r]?.offline;
    function lead(c) { return (BLOCKS[c.block] || []).find(r => online(c, r)) || (BLOCKS[c.block] || [])[0]; }
    function isLast(state, c) {
        const list = state.conditions.filter(x => x.block === c.block && !x.deleted);
        return list[list.length - 1] === c;
    }
    function required(state, c, f) {
        if (!f.req) return false;
        return !(f.key === 'end' && isLast(state, c));           // the running condition may stay open
    }
    function missing(state, c, r) {
        if (!online(c, r)) return [];
        const out = [];
        FIELDS().forEach(f => { if (required(state, c, f) && blank(value(c, r, f.key))) out.push(f.label.replace(/ \(.*\)$/, '')); });
        const s = parseDate(value(c, r, 'start')), e = parseDate(value(c, r, 'end'));
        if (s && e && e <= s) out.push('End before Start');
        return out;
    }
    function completeness() {
        const rp = runPlan();
        const state = current();
        const live = state.conditions.filter(c => !c.deleted);
        const problems = [];
        if (!live.length) problems.push('The DOE has no conditions yet.');
        live.forEach(c => (BLOCKS[c.block] || []).forEach(r => {
            const m = missing(state, c, r);
            if (m.length) problems.push(`${c.block} C${c.no} ${r}: ${m.join(', ')}`);
        }));
        live.forEach(c => { if (!(BLOCKS[c.block] || []).some(r => online(c, r))) problems.push(`${c.block} C${c.no}: every reactor is offline`); });
        return { ok: !problems.length, problems, conditions: live.length, runPlanLoaded: !!rp };
    }

    function buildRows(state) {
        const rp = runPlan();
        const base = (rp?.doeData?.columns?.length ? rp.doeData.columns : DEFAULT_COLUMNS);
        const columns = [...base, ...(state.custom || []).filter(n => !base.includes(n))];
        const svCol = columns.find(c => /^(LHSV|WHSV)/i.test(c));
        const ratioCol = columns.find(c => /^(H2\/Naphtha|GoR)/i.test(c));
        const volume = planRow(rp, 'catalyst volume');
        const density = feedProperty(rp, /^density/i);
        const mw = feedProperty(rp, /^molecular weight/i);
        const fileGroups = new Map();
        (state.fileRows || []).forEach(row => {
            const block = String(row.Block || '').trim();
            const id = condId(block, String(row['Condition No.'] ?? '').trim());
            if (!fileGroups.has(id)) fileGroups.set(id, []);
            fileGroups.get(id).push(row);
        });
        const rows = [];
        state.conditions.filter(c => !c.deleted).forEach(c => {
            if (!c.touched && fileGroups.has(c.id)) { rows.push(...fileGroups.get(c.id)); return; }   // untouched: as in the workbook
            const last = isLast(state, c);
            (BLOCKS[c.block] || []).forEach(r => {
                if (!online(c, r)) return;
                const v = f => value(c, r, f);
                const k = Number(r.slice(1));
                const start = parseDate(v('start')), end = parseDate(v('end'));
                const h2 = num(v('h2')), liquid = num(v('liquid')), n2 = num(v('n2'));
                const h2Nl = h2 !== null ? h2 / H2_MOLAR_MASS * MOLAR_VOLUME : null;
                const gas = num(v('gas')) ?? (h2Nl !== null ? h2Nl + (n2 || 0) : null);
                const vol = num(volume[`r${k}`]);
                const miss = missing(state, c, r);
                const row = Object.fromEntries(columns.map(col => [col, '']));
                Object.assign(row, {
                    'Condition No.': Number.isFinite(Number(c.no)) ? Number(c.no) : c.no, Block: c.block,
                    'Start Date': isoText(start), 'End Date': isoText(end),
                    [COL.T]: num(v('T')) ?? v('T') ?? '', [COL.P]: num(v('P')) ?? v('P') ?? '', 'Reactor ID': r,
                    [COL.h2]: isMB() && blank(v('h2')) ? 'n/a' : (h2 ?? v('h2') ?? ''),
                    [COL.liquid]: liquid ?? v('liquid') ?? '', [COL.n2]: n2 ?? (isMB() && blank(v('n2')) ? 'n/a' : (v('n2') ?? '')),
                    Remarks: [v('comment'), c.source === 'auto' ? 'From the operating data' : '', c.note || ''].filter(Boolean).join(' · '),
                    'Duration (h)': start && end ? round((end - start) / 3.6e6, 4) : '',
                    'H2 flow (NLPH)': h2Nl !== null ? round(h2Nl, 4) : (isMB() ? 'n/a' : ''),
                    'Total gas (Nl/h)': gas !== null ? round(gas, 4) : '',
                    'Liquid flow if fed (gms/h)': liquid ?? '',
                    Check: miss.length ? `Missing: ${miss.join(', ')}` : (last && !end ? 'OK (running)' : 'OK'),
                    Catalyst: v('catalyst'),
                });
                if (svCol) {
                    const typed = num(v('sv'));
                    if (typed !== null) row[svCol] = typed;
                    else if (/^LHSV/i.test(svCol) && liquid !== null && density && vol) row[svCol] = round(liquid / density / vol, 3);
                }
                if (ratioCol) {
                    const typed = num(v('ratio'));
                    if (typed !== null) row[ratioCol] = typed;
                    else if (/^H2\/Naphtha/i.test(ratioCol) && h2 !== null && liquid && mw) row[ratioCol] = round((h2 / H2_MOLAR_MASS) / (liquid / mw), 3);
                    else if (/^GoR/i.test(ratioCol) && gas !== null && liquid && density) row[ratioCol] = round(gas / (liquid / density), 3);
                }
                (state.custom || []).forEach(name => { row[name] = v(`x:${name}`) ?? ''; });
                rows.push(row);
            });
        });
        return { columns, rows };
    }

    // Write the rows into the Run Plan (all pages read the DOE from runPlanDashboardState.doeData)
    function apply(state) {
        save(state);
        const { columns, rows } = buildRows(state);
        if (onRunPlanPage()) {
            /* global saveState, renderDoe, updateConditionFilterOptions, updateKpis */
            doeData.columns = columns; doeData.rows = rows;                         // eslint-disable-line no-undef
            if (summary) { summary.doe_count = rows.length; summary.condition_count = state.conditions.filter(c => !c.deleted).length; } // eslint-disable-line no-undef
            try { updateConditionFilterOptions(); updateKpis(summary); saveState(); if (!$('#doePanel').hidden) renderDoe(); } catch (e) { } // eslint-disable-line no-undef
            if ($('#kpiDoe')) $('#kpiDoe').textContent = rows.length;
            return;
        }
        const saved = runPlan() || { process: process(), feedRows: [], feedTables: null, planData: { objective: '', rows: [] }, summary: null, activeSubtab: 'doe' };
        saved.process = process();
        saved.doeData = { ...(saved.doeData || {}), columns, rows };
        if (saved.summary) saved.summary.doe_count = rows.length;
        try { sessionStorage.setItem(RP_KEY, JSON.stringify(saved)); } catch (e) { }
    }

    // ------------------------------------------------------------------ Advanced: conditions from the operating data
    async function infer(source) {
        const r = await fetch('/api/doe/infer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ source }) });
        let d;
        try { d = await r.json(); } catch (e) { throw new Error('The dashboard server is running older code. Restart run_dashboard.bat and retry.'); }
        if (!r.ok) throw new Error(d.error || 'Reading the conditions from the operating data failed.');
        return d;
    }

    const FLOW = { h2: 'h2', gas: 'gas_nlph', liquid: 'liquid', n2: 'n2' };
    const measured = (d, r, f) => d?.reactors?.[r]?.[FLOW[f]] ?? null;
    const sameFlow = (a, b) => a !== null && b !== null && Math.abs(a - b) <= Math.max(0.02, 0.08 * Math.abs(b));

    // values of a detected condition; prev = {d, c}: the detected condition before it and the DOE condition it matched.
    // A flow the data shows unchanged since then keeps the DOE's value (often typed / calibrated), else the measured one.
    function detectedValues(d, prev) {
        const reactors = {};
        const flows = {};
        let leadR = null;
        Object.entries(d.reactors || {}).forEach(([r, x]) => {
            reactors[r] = { offline: x.online === false, over: {}, comment: '', catalyst: prev?.c?.reactors?.[r]?.catalyst || '' };
            if (!leadR && x.online !== false) leadR = r;
            flows[r] = {};
            Object.keys(FLOW).forEach(f => {
                const now = measured(d, r, f);
                const kept = prev?.c && !prev.c.reactors?.[r]?.offline && sameFlow(now, measured(prev.d, r, f)) && !blank(value(prev.c, r, f));
                flows[r][f] = kept ? value(prev.c, r, f) : now;
            });
        });
        const values = { start: d.start, end: d.end || '', T: d.T ?? '', P: d.P ?? '' };
        Object.keys(FLOW).forEach(f => { values[f] = (leadR ? flows[leadR][f] : null) ?? ''; });
        if (isMB()) values.h2 = '';
        else values.gas = '';
        Object.keys(reactors).forEach(r => {
            if (reactors[r].offline || r === leadR) return;
            ['h2', 'liquid', 'n2', ...(isMB() ? ['gas'] : [])].forEach(f => {
                const v = flows[r][f];
                if (v !== null && v !== undefined && String(v) !== String(values[f])) reactors[r].over[f] = v;
            });
        });
        return { values, reactors };
    }

    // Merge detected conditions: add those after the DOE's last condition, fill blank values of overlapping ones.
    function mergeDetected(state, detected) {
        const added = [], filled = [], differs = [];
        Object.entries(detected.blocks || {}).forEach(([block, list]) => {
            let prev = null;                   // {d, c}: the previous detected condition and the DOE condition it belongs to
            list.forEach(d => {
                const existing = state.conditions.filter(c => c.block === block && !c.deleted);
                const ds = parseDate(d.start), de = parseDate(d.end) || new Date(8.64e15);
                const last = existing[existing.length - 1];
                const lastEnd = last ? parseDate(last.values.end) : null;
                const lastStart = last ? parseDate(last.values.start) : null;
                const fresh = !last
                    || (lastEnd && ds >= new Date(lastEnd.getTime() - 3600e3))
                    || (!lastEnd && lastStart && ds > lastStart && (num(last.values.T) !== d.T || num(last.values.P) !== d.P));
                if (fresh) {
                    if (last && !lastEnd) { last.values.end = d.start; last.touched = true; (last.auto ||= []).push('end'); }
                    const no = String(Math.max(0, ...existing.map(c => Number(c.no) || 0)) + 1);
                    const { values, reactors } = detectedValues(d, prev);
                    (BLOCKS[block] || []).forEach(r => { reactors[r] ||= { offline: true, over: {}, comment: '', catalyst: '' }; });
                    const c = { id: condId(block, no), block, no, source: 'auto', touched: true, values, reactors,
                        auto: Object.keys(values), note: d.note || '', lines: d.lines };
                    state.conditions.push(c);
                    prev = { d, c };
                    added.push(`${block} C${no} (${shortText(d.start)} →${d.end ? ' ' + shortText(d.end) : ''}, ${d.T} °C, ${d.P} barg)`);
                    return;
                }
                // fill the blank values of the existing condition that overlaps this one most
                let best = null, overlap = 0;
                existing.forEach(c => {
                    const s = parseDate(c.values.start), e = parseDate(c.values.end) || new Date(8.64e15);
                    if (!s) return;
                    const o = Math.min(e, de) - Math.max(s, ds);
                    if (o > overlap) { overlap = o; best = c; }
                });
                if (!best) return;
                prev = { d, c: best };
                // the data disagrees with a value the DOE already has: say so, never overwrite it
                const dDur = Math.min(de, new Date()) - ds;
                const tDoe = num(best.values.T), pDoe = num(best.values.P);
                if (overlap > 0.5 * dDur && ((tDoe !== null && d.T !== null && Math.abs(tDoe - d.T) > 1) || (pDoe !== null && d.P !== null && Math.abs(pDoe - d.P) > 0.3))) {
                    differs.push(`${block} C${best.no}: the operating data shows ${d.T} °C / ${d.P} barg from ${shortText(d.start)}${d.end ? ` to ${shortText(d.end)}` : ''}, the DOE has ${best.values.T} °C / ${best.values.P} barg`);
                }
                const { values } = detectedValues(d);
                const done = [];
                ['T', 'P', 'h2', 'gas', 'liquid', 'n2'].forEach(f => {
                    if (blank(best.values[f]) && !blank(values[f])) { best.values[f] = values[f]; done.push(f); }
                });
                if (done.length) {
                    best.touched = true;
                    (best.auto ||= []).push(...done);
                    filled.push(`${block} C${best.no}: ${done.join(', ')}`);
                }
            });
        });
        sortConditions(state.conditions);
        return { added, filled, differs };
    }

    // only when the user presses "Detect conditions" (Advanced)
    async function autofill(source) {
        if (!source) throw new Error('No operating data: import the export(s) on Online Analysis first, or give the folder of exports.');
        const state = current();
        const before = JSON.stringify({ ...state, undo: undefined });
        const detected = await infer(source);
        const result = mergeDetected(state, detected);
        state.autoSig = `${source}|${detected.lines}|${detected.last}`;
        state.undo = (result.added.length || result.filled.length) ? before : state.undo;
        apply(state);
        return { ...result, detected };
    }
    function undo() {
        const state = current();
        if (!state.undo) return false;
        apply(JSON.parse(state.undo));
        return true;
    }

    // ------------------------------------------------------------------ styles
    const css = `.doe-ed{margin:12px 0 18px;padding:0 17px}
.doe-ed-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 12px;border:1px solid var(--border-subtle,#d6cbb8);border-radius:8px;background:#fffaf0;font-size:12.5px;position:relative}
.doe-ed-title{font-weight:700;color:var(--c-ink,#071a2d)}.doe-ed-sum{flex:1;min-width:200px;color:var(--c-slate,#344253)}
.doe-ed .btn{padding:5px 11px;font-size:12px}.doe-ed .btn.on{background:var(--c-ink,#071a2d);color:#fff;border-color:var(--c-ink,#071a2d)}
.doe-pop{position:absolute;right:12px;top:calc(100% + 4px);z-index:30;background:#fff;border:1px solid #d6cbb8;border-radius:8px;box-shadow:0 10px 28px rgba(7,26,45,.16);padding:10px 12px;min-width:290px;font-size:12.5px}
.doe-pop[hidden]{display:none}.doe-pop h5{margin:0 0 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#6f746f}
.doe-pop label{display:flex;gap:8px;align-items:center;padding:3px 0;cursor:pointer}.doe-pop label small{color:#8a8f96;margin-left:auto;padding-left:8px}
.doe-pop .own{display:flex;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid #eee5d6}.doe-pop .own input{flex:1;padding:5px 7px;border:1px solid #d8c9b3;border-radius:5px;font:inherit;font-size:12px}
.doe-pop .x{border:0;background:none;color:#a63f32;cursor:pointer;margin-left:auto}
.doe-adv{margin-top:8px;padding:10px 12px;border:1px dashed #c9bfae;border-radius:8px;background:#fbf8f2;font-size:12.5px;color:#344253}
.doe-adv[hidden]{display:none}.doe-adv .row{display:flex;gap:8px;margin-top:6px}.doe-adv input{flex:1;padding:6px 8px;border:1px solid #d8c9b3;border-radius:5px;font:inherit;font-size:12px}
.doe-ed-msg{margin-top:8px;padding:7px 12px;border-radius:6px;font-size:12.5px;background:#f2f7ef;border:1px solid #c9d8c5;border-left:4px solid #4f7d43}.doe-ed-msg.err{background:#fbeeee;border-color:#e0bcbc;border-left-color:#a63f32}
.doe-ed-help{font-size:12px;color:#6f746f;margin:7px 2px 0}
.doe-block{margin-top:14px}.doe-block-head{display:flex;gap:10px;align-items:center;margin:0 0 6px}.doe-block-head b{font-size:13.5px;color:var(--c-ink,#071a2d)}
.doe-block-head small{color:#6f746f}.doe-block-head .btn{margin-left:auto}
.doe-ed-wrap{overflow-x:auto;border:1px solid #e7ddcb;border-radius:8px}
.doe-ed-table{border-collapse:collapse;width:max-content;min-width:0;font-size:12px}
/* the page's global table rules right-align / centre cells by position (the rowspan cell shifts them): set every cell */
#doeEditor .doe-ed-table th,#doeEditor .doe-ed-table td{text-align:left!important;vertical-align:middle;position:static}
#doeEditor .doe-ed-table td.cond,#doeEditor .doe-ed-table td.doe-toggle-cell,#doeEditor .doe-ed-table th:first-child,#doeEditor .doe-ed-table th:last-child{text-align:center!important}
#doeEditor .doe-ed-table td.doe-reactor{padding-left:10px;min-width:96px}
.doe-ed-table th{background:#f4ecdd;color:#344253;padding:7px 6px;text-align:left;font-weight:700;font-size:11px;letter-spacing:.02em;white-space:nowrap;border-bottom:1px solid #e0d4bf}
.doe-ed-table td{padding:3px 4px;border-bottom:1px solid #f0e8da;vertical-align:middle}.doe-ed-table tr.cond-first td{border-top:1px solid #d8c9b3}
.doe-ed-table input,.doe-ed-table select{width:74px;box-sizing:border-box;padding:4px 5px;border:1px solid #e0d6c5;border-radius:4px;background:#fff;font:inherit;font-size:12px}
.doe-ed-table input[type=datetime-local]{width:176px}.doe-ed-table input.cmt{width:190px}.doe-ed-table select{width:168px}
#doeEditor .doe-ed-table td:last-child{position:sticky;right:0;background:#fffaf0;box-shadow:-6px 0 8px -6px rgba(7,26,45,.15)}
#doeEditor .doe-ed-table th:last-child{position:sticky;right:0}
.doe-matrix-toggle{margin:4px 17px 14px}#doePanel.doe-matrix-closed .doe-matrix{display:none!important}
.doe-ed-table input.inherit{color:#8a8f96;background:#fbf9f5;border-color:#efe7da}
.doe-ed-table input.over,.doe-ed-table select.over{background:#fde9d6;border-color:#e0a46c}.doe-ed-table input.auto{color:#1d4f91;font-style:italic}
.doe-ed-table .miss{border-color:#d78a80;box-shadow:inset 0 0 0 1px #f2c7c1}
.doe-ed-table tr.off td{opacity:.45}.doe-ed-table tr.off td.doe-toggle-cell{opacity:1}
.doe-ed-table .cond{font-weight:700;white-space:nowrap;background:#faf5ec;text-align:center;border-right:1px solid #efe6d6}
.doe-ed-table .cond small{display:block;font-weight:400;color:#6f746f}.doe-badge{display:inline-block;padding:1px 6px;border-radius:9px;font-size:10px;font-weight:700;margin-top:3px}
.doe-badge.file{background:#ece6da;color:#5a6068}.doe-badge.edited{background:#fde9d6;color:#8a4a12}.doe-badge.manual{background:#dbe7f6;color:#1d4f91}.doe-badge.auto{background:#e1efdc;color:#2f6b52}
.doe-toggle{border:1px solid #c9d8c5;border-radius:12px;padding:2px 9px;font-size:11px;font-weight:700;cursor:pointer;background:#eef6ea;color:#2f6b52;white-space:nowrap}
.doe-toggle.offline{background:#f1f1f1;color:#6f746f;border-color:#ddd}.doe-del{border:0;background:none;color:#b0897f;cursor:pointer;font-size:12px;padding:0 2px}.doe-del:hover{color:#a63f32}
.doe-reactor{white-space:nowrap;font-weight:700}.doe-reactor small{display:block;font-weight:400;color:#8a8f96;font-size:10.5px}
.doe-caution-back{position:fixed;inset:0;background:rgba(7,26,45,.45);z-index:9998;display:flex;align-items:center;justify-content:center}
.doe-caution{background:#fffaf0;border-radius:10px;max-width:560px;width:calc(100% - 40px);padding:18px 20px;box-shadow:0 12px 40px rgba(0,0,0,.3);font-size:13px;color:#071a2d}
.doe-caution h3{margin:0 0 8px;font-size:16px}.doe-caution ul{margin:6px 0 10px 18px;padding:0;max-height:180px;overflow:auto}.doe-caution .row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px}`;
    function addCss() { if (!document.getElementById('ilsDoeCss')) document.head.insertAdjacentHTML('beforeend', `<style id="ilsDoeCss">${css}</style>`); }

    // ------------------------------------------------------------------ editor UI (Run Plan → DOE tab)
    let host = null;
    let message = null;
    let openMore = false, openAdv = false;
    function sourcePath() {
        const online = readJson('dhaOnlineState');
        const merged = readJson(process() === 'reforming' ? 'ils_reforming_operating_source' : 'ils_online_source');
        return merged?.source || online?.path || '';
    }
    function visibleFields(state, rp) {
        const extras = EXTRA_FIELDS(rp).filter(f => (state.extras || []).includes(f.key));
        const custom = (state.custom || []).filter(n => (state.extras || []).includes(`x:${n}`)).map(n => ({ key: `x:${n}`, label: n, text: true }));
        return [...FIELDS(), ...extras, ...custom, { key: 'comment', label: 'Comment', text: true }];
    }
    function cellHtml(state, c, r, f, leadR, off) {
        const attrs = `data-c="${esc(c.id)}" data-r="${r}" data-f="${esc(f.key)}"${off ? ' disabled' : ''}`;
        const raw = value(c, r, f.key);
        const cls = inputClass(state, c, r, f, leadR);
        if (f.select) {
            const rp = runPlan();
            const opts = [...new Set([...catalystOptions(rp), raw].filter(Boolean))];
            const plan = planCatalyst(rp, r);
            return `<select class="${cls}" ${attrs} title="${esc(plan ? `Plan: ${plan}` : 'No catalyst on the Plan for this reactor')}">`
                + `<option value=""${raw ? '' : ' selected'}>—</option>`
                + opts.map(o => `<option value="${esc(o)}"${o === raw ? ' selected' : ''}>${esc(o)}${o === plan ? ' (Plan)' : ''}</option>`).join('')
                + '</select>';
        }
        if (f.key === 'comment') return `<input class="${cls}" type="text" ${attrs} value="${esc(raw)}" placeholder="Comment" title="Comment for ${r} in this condition (DOE Remarks)">`;
        const val = f.date ? inputText(raw) : (raw ?? '');
        const isLead = r === leadR;
        const own = !isLead && Object.prototype.hasOwnProperty.call(c.reactors[r]?.over || {}, f.key);
        return `<input class="${cls}" ${f.date ? 'type="datetime-local"' : f.text ? 'type="text"' : 'type="text" inputmode="decimal"'} ${attrs} value="${esc(val)}" title="${isLead ? `Block value (all reactors of ${c.block})` : own ? `${r} only — clear to use the block value` : 'Block value — type to change it for this reactor only'}">`;
    }
    function render() {
        if (!host) return;
        const state = current();
        const rp = runPlan();
        const role = roles(rp);
        const fields = visibleFields(state, rp);
        const live = state.conditions.filter(c => !c.deleted);
        const edits = live.filter(c => c.touched).length;
        const extras = EXTRA_FIELDS(rp);
        let html = `<div class="doe-ed-bar"><span class="doe-ed-title">DOE editor</span><span class="doe-ed-sum">${sumHtml(state)}</span>
            <button type="button" class="btn secondary${openMore ? ' on' : ''}" id="doeMoreBtn" title="Show more columns, or add a field of your own">+ More fields</button>
            <button type="button" class="btn secondary${openAdv ? ' on' : ''}" id="doeAdvBtn" title="Advanced: read conditions from the operating data">Advanced ${openAdv ? '▴' : '▾'}</button>
            ${(state.fileRows || []).length || edits ? '<button type="button" class="btn secondary" id="doeReset" title="Drop every change made here and use the DOE of the Run Plan workbook">Reset to file</button>' : ''}
            <div class="doe-pop" id="doeMore"${openMore ? '' : ' hidden'}><h5>Show columns</h5>
            ${extras.map(f => `<label><input type="checkbox" data-extra="${f.key}"${state.extras.includes(f.key) ? ' checked' : ''}> ${esc(f.label)}${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</label>`).join('')}
            ${state.custom.length ? '<h5 style="margin-top:8px">Your fields</h5>' : ''}
            ${state.custom.map(n => `<label><input type="checkbox" data-extra="x:${esc(n)}"${state.extras.includes(`x:${n}`) ? ' checked' : ''}> ${esc(n)}<button type="button" class="x" data-drop="${esc(n)}" title="Remove the field ${esc(n)} and its values">✕</button></label>`).join('')}
            <div class="own"><input id="doeOwnName" placeholder="New field, e.g. Catalyst batch" maxlength="40"><button type="button" class="btn secondary" id="doeOwnAdd">Add</button></div></div></div>`;
        html += `<div class="doe-adv" id="doeAdv"${openAdv ? '' : ' hidden'}><b>Conditions from the operating data</b> — reads temperature, pressure and flows of each block from the operating exports and adds the conditions the DOE does not have yet (blank values are filled; nothing typed is overwritten). Runs only when you press Detect.
            <div class="row"><input id="doeSrc" placeholder="Folder of the operating exports (.txt) or one .txt" value="${esc(sourcePath())}"><button type="button" class="btn primary" id="doeSrcGo">Detect conditions</button>
            ${state.undo ? '<button type="button" class="btn secondary" id="doeUndo">Undo last detection</button>' : ''}</div></div>`;
        if (message) html += `<div class="doe-ed-msg${message.err ? ' err' : ''}">${message.html}</div>`;
        html += '<p class="doe-ed-help">Type a condition once in the first online reactor of a block — every reactor of the block takes it. A value typed in another reactor is for that reactor only (orange). Use the switch on the right when a reactor was offline.</p>';
        Object.entries(BLOCKS).forEach(([block, reactors]) => {
            const conds = live.filter(c => c.block === block);
            const active = reactors.filter(r => /catalyst|inert/i.test(role[r]));
            html += `<section class="doe-block"><div class="doe-block-head"><b>${block}</b><small>${reactors[0]}–${reactors[3]}${active.length ? ` · active on Plan: ${active.join(', ')}` : ''}</small>
                <button type="button" class="btn secondary doe-add" data-block="${block}">+ Add condition</button></div>`;
            if (!conds.length) { html += '<div class="doe-ed-help">No conditions in this block.</div></section>'; return; }
            html += `<div class="doe-ed-wrap"><table class="doe-ed-table"><thead><tr><th>Cond.</th><th>Reactor</th>${fields.map(f => `<th>${esc(f.label)}</th>`).join('')}<th>Reactor</th></tr></thead><tbody>`;
            conds.forEach(c => {
                const leadR = lead(c);
                const badge = c.source === 'auto' ? '<span class="doe-badge auto">from data</span>'
                    : c.source === 'manual' ? '<span class="doe-badge manual">added here</span>'
                    : c.touched ? '<span class="doe-badge edited">edited</span>' : '<span class="doe-badge file">file</span>';
                reactors.forEach((r, i) => {
                    const off = !online(c, r);
                    const sub = /not used/i.test(role[r]) ? 'not used on Plan' : (r === leadR && !off ? 'block value' : '');
                    html += `<tr class="${i === 0 ? 'cond-first' : ''}${off ? ' off' : ''}">`;
                    if (i === 0) html += `<td class="cond" rowspan="${reactors.length}">C${esc(c.no)}<button type="button" class="doe-del" data-del="${esc(c.id)}" title="Delete condition ${esc(c.no)} of ${block}">✕</button><br>${badge}${c.lines ? `<small>${c.lines} lines</small>` : ''}${c.note ? `<small title="${esc(c.note)}">⚠ data pause</small>` : ''}</td>`;
                    html += `<td class="doe-reactor">${r}${sub ? `<small>${sub}</small>` : ''}</td>`;
                    fields.forEach(f => { html += `<td>${cellHtml(state, c, r, f, leadR, off)}</td>`; });
                    html += `<td class="doe-toggle-cell"><button type="button" class="doe-toggle${off ? ' offline' : ''}" data-c="${esc(c.id)}" data-r="${r}" title="${off ? 'Offline in this condition: click to bring it online' : 'Online: click if the reactor was offline in this condition'}">${off ? 'Offline' : 'Online'}</button></td></tr>`;
                });
            });
            html += '</tbody></table></div></section>';
        });
        host.innerHTML = html;
    }

    function find(state, id) { return state.conditions.find(c => c.id === id); }
    function onChange(e) {
        const el = e.target;
        if (el.matches('input[data-extra]')) return toggleExtra(el.dataset.extra, el.checked);
        if (!el.matches('[data-c][data-f]')) return;
        const state = current();
        const c = find(state, el.dataset.c);
        if (!c) return;
        const f = el.dataset.f, r = el.dataset.r;
        let v = el.value.trim();
        if (el.type === 'datetime-local') v = v ? isoText(parseDate(v)) : '';
        else if (el.getAttribute('inputmode') === 'decimal') v = v.replace(',', '.');
        const reactor = (c.reactors[r] ||= { offline: false, over: {} });
        if (f === 'comment') reactor.comment = v;
        else if (f === 'catalyst') reactor.catalyst = v === planCatalyst(runPlan(), r) ? '' : v;
        else if (r === lead(c)) {
            c.values[f] = v;
            Object.values(c.reactors).forEach(x => { if (x.over && String(x.over[f]) === String(v)) delete x.over[f]; });
        } else if (v === '' || String(v) === String(c.values[f] ?? '')) delete reactor.over[f];
        else reactor.over[f] = v;
        c.touched = true;
        c.auto = (c.auto || []).filter(k => k !== f);
        if (c.source === 'auto') c.source = 'manual';
        message = null;
        apply(state);
        refresh(state);                       // in place: a click on the next cell is not lost
        if (e.type === 'keydown') {           // Enter: the same field of the next reactor
            const inputs = [...host.querySelectorAll(`[data-f="${CSS.escape(f)}"]`)];
            const i = inputs.indexOf(el);
            inputs.slice(i + 1).find(x => !x.disabled)?.focus();
        }
    }
    function inputClass(state, c, r, f, leadR) {
        if (OWN.includes(f.key)) {
            const own = f.key === 'catalyst' && !!c.reactors[r]?.catalyst;
            return [f.key === 'comment' ? 'cmt' : '', own ? 'over' : ''].join(' ').trim();
        }
        const own = r !== leadR && Object.prototype.hasOwnProperty.call(c.reactors[r]?.over || {}, f.key);
        const miss = online(c, r) && required(state, c, f) && blank(value(c, r, f.key));
        return [r === leadR ? 'lead' : own ? 'over' : 'inherit', (c.auto || []).includes(f.key) && !own ? 'auto' : '', miss ? 'miss' : ''].join(' ').trim();
    }
    function sumHtml(state) {
        const comp = completeness();
        const live = state.conditions.filter(c => !c.deleted);
        const edits = live.filter(c => c.touched).length;
        const sum = live.length
            ? (comp.ok ? `<b style="color:#2f6b52">Complete</b> · ${live.length} condition(s)` : `<b style="color:#a63f32">${comp.problems.length} to fill</b> (red outline) · ${live.length} condition(s)`)
            : 'No conditions yet: load the Run Plan workbook or add them below.';
        return sum + (edits ? ` · ${edits} edited here` : '');
    }
    function refresh(state) {
        const rp = runPlan();
        const fields = Object.fromEntries(visibleFields(state, rp).map(f => [f.key, f]));
        host.querySelectorAll('[data-c][data-f]').forEach(el => {
            const c = find(state, el.dataset.c);
            const f = fields[el.dataset.f];
            if (!c || !f) return;
            const raw = value(c, el.dataset.r, f.key);
            const text = el.type === 'datetime-local' ? inputText(raw) : (raw ?? '');
            if (el !== document.activeElement && el.value !== String(text)) el.value = text;
            el.className = inputClass(state, c, el.dataset.r, f, lead(c));
        });
        const sum = host.querySelector('.doe-ed-sum');
        if (sum) sum.innerHTML = sumHtml(state);
    }
    function toggleExtra(key, on) {
        const state = current();
        state.extras = (state.extras || []).filter(k => k !== key);
        if (on) state.extras.push(key);
        save(state);
        render();
    }
    async function onClick(e) {
        const el = e.target.closest('button');
        if (!el || !host.contains(el)) return;
        const state = current();
        if (el.matches('.doe-toggle')) {
            const c = find(state, el.dataset.c);
            const x = (c.reactors[el.dataset.r] ||= { offline: false, over: {} });
            const wasLead = lead(c) === el.dataset.r;
            x.offline = !x.offline;
            if (wasLead && x.offline) {        // the next online reactor becomes the lead: it keeps the block values
                const next = lead(c);
                if (next && c.reactors[next]) c.reactors[next].over = {};
            }
            c.touched = true;
            apply(state); render();
        } else if (el.matches('.doe-del')) {
            const c = find(state, el.dataset.del);
            if (!c || !confirm(`Delete condition ${c.no} of ${c.block}?`)) return;
            if (c.source === 'file') { c.deleted = true; c.touched = true; } else state.conditions = state.conditions.filter(x => x !== c);
            apply(state); render();
        } else if (el.matches('.doe-add')) {
            const block = el.dataset.block;
            const list = state.conditions.filter(c => c.block === block && !c.deleted);
            const last = list[list.length - 1];
            const no = String(Math.max(0, ...state.conditions.filter(c => c.block === block).map(c => Number(c.no) || 0)) + 1);
            const reactors = {};
            BLOCKS[block].forEach(r => {
                const role = roles(runPlan())[r];
                reactors[r] = last ? { offline: !!last.reactors[r]?.offline, over: { ...(last.reactors[r]?.over || {}) }, comment: '', catalyst: last.reactors[r]?.catalyst || '' }
                    : { offline: /not used/i.test(role) || (role === '' ? false : !/catalyst|inert/i.test(role)), over: {}, comment: '', catalyst: '' };
                delete reactors[r].over.start; delete reactors[r].over.end;
            });
            const values = last ? { ...last.values, start: last.values.end || '', end: '' } : { start: '', end: '', T: '', P: '', h2: '', gas: '', liquid: '', n2: '' };
            state.conditions.push({ id: condId(block, no), block, no, source: 'manual', touched: true, values, reactors, auto: [] });
            sortConditions(state.conditions);
            apply(state); render();
            host.querySelector(`[data-c="${condId(block, no)}"][data-f="${last?.values.end ? 'T' : 'start'}"]:not([disabled])`)?.focus();
        } else if (el.id === 'doeReset') {
            if (!confirm('Drop every change made in the DOE editor and use the DOE of the Run Plan workbook?')) return;
            const fresh = emptyState();
            fresh.fileRows = state.fileRows || [];
            fresh.conditions = sortConditions(fromRows(fresh.fileRows));
            fresh.extras = state.extras; fresh.custom = state.custom;
            message = { html: 'DOE reset to the Run Plan workbook.' };
            apply(fresh); render();
        } else if (el.id === 'doeMoreBtn') {
            openMore = !openMore; render();
            if (openMore) $('#doeOwnName')?.focus();
        } else if (el.id === 'doeAdvBtn') {
            openAdv = !openAdv; render();
        } else if (el.id === 'doeOwnAdd') {
            const name = ($('#doeOwnName')?.value || '').trim().replace(/\s+/g, ' ');
            if (!name) return;
            const taken = [...(runPlan()?.doeData?.columns || DEFAULT_COLUMNS), ...state.custom].some(n => n.toLowerCase() === name.toLowerCase());
            if (taken) { message = { html: `There is already a column named “${esc(name)}”.`, err: true }; render(); return; }
            state.custom.push(name);
            state.extras.push(`x:${name}`);
            apply(state); render();
        } else if (el.dataset.drop) {
            const name = el.dataset.drop;
            if (!confirm(`Remove the field “${name}” and the values typed in it?`)) return;
            state.custom = state.custom.filter(n => n !== name);
            state.extras = state.extras.filter(k => k !== `x:${name}`);
            state.conditions.forEach(c => {
                delete c.values[`x:${name}`];
                Object.values(c.reactors).forEach(x => { if (x.over) delete x.over[`x:${name}`]; });
            });
            apply(state); render();
        } else if (el.id === 'doeUndo') {
            undo(); message = { html: 'The last detection was undone.' }; render();
        } else if (el.id === 'doeSrcGo') {
            await detect($('#doeSrc').value.trim());
        }
    }
    async function detect(source) {
        message = { html: 'Reading the conditions from the operating data…' };
        render();
        try {
            const res = await autofill(source);
            message = { html: summaryHtml(res) };
        } catch (err) {
            message = { html: esc(err.message), err: true };
        }
        render();
    }
    function summaryHtml(res) {
        const parts = [];
        if (res.added?.length) parts.push(`<b>Added:</b> ${res.added.map(esc).join('; ')}`);
        if (res.filled?.length) parts.push(`<b>Filled:</b> ${res.filled.map(esc).join('; ')}`);
        if (!parts.length) parts.push('The DOE already has every condition found in the operating data.');
        if (res.differs?.length) parts.push(`<b style="color:#a63f32">Check:</b> ${res.differs.map(esc).join('; ')} — a condition change missing from the DOE? Add it with “+ Add condition”.`);
        const d = res.detected;
        if (d) parts.push(`<span style="color:#6f746f">${d.lines} operating lines, ${esc(shortText(d.first))} → ${esc(shortText(d.last))}${d.has_liquid ? '' : ' (no liquid flows in the export: liquid left blank)'}</span>`);
        return parts.join('<br>');
    }

    function mountEditor() {
        const panel = document.getElementById('doePanel');
        if (!panel || host) return;
        addCss();
        host = document.createElement('div');
        host.className = 'doe-ed';
        host.id = 'doeEditor';
        (panel.querySelector('.card-head') || panel.firstElementChild).insertAdjacentElement('afterend', host);
        host.addEventListener('change', onChange);
        host.addEventListener('click', onClick);
        host.addEventListener('keydown', e => {
            if (e.key !== 'Enter') return;
            if (e.target.id === 'doeOwnName') { e.preventDefault(); $('#doeOwnAdd')?.click(); return; }
            if (e.target.matches('input[data-c]')) { e.preventDefault(); onChange(e); }
        });
        document.addEventListener('click', e => {        // a click outside closes the "More fields" menu
            if (openMore && !e.target.closest('#doeMore, #doeMoreBtn')) { openMore = false; render(); }
        });
        render();
        document.getElementById('tabDoe')?.addEventListener('click', () => render());
        // the calculated DOE table below the editor (all columns, as every page uses it) is shown on request
        const matrix = [...panel.querySelectorAll('#doeImportStatus, #doeSummary, .table-wrap'), ...panel.querySelectorAll('.card-head .table-actions')];
        matrix.forEach(el => el.classList.add('doe-matrix'));
        const toggle = document.createElement('div');
        toggle.className = 'doe-matrix-toggle';
        toggle.innerHTML = '<button type="button" class="btn secondary" id="doeMatrixBtn"></button>';
        host.insertAdjacentElement('afterend', toggle);
        const KEY = 'ils_doe_matrix_open';
        const set = open => {
            panel.classList.toggle('doe-matrix-closed', !open);
            toggle.querySelector('button').textContent = open ? 'Hide the calculated DOE table ▴' : 'Show the calculated DOE table (all columns) ▾';
            try { localStorage.setItem(KEY, open ? '1' : '0'); } catch (e) { }
        };
        let open = false;
        try { open = localStorage.getItem(KEY) === '1'; } catch (e) { }
        set(open);
        toggle.querySelector('button').onclick = () => { open = !open; set(open); };
    }

    // run_plan.js calls this after a Run Plan workbook was loaded (doeData = the file's DOE)
    function onFileLoaded() {
        const rp = runPlan();
        let state = load() || emptyState();
        state.run = runNumber(); state.process = process();
        state = reconcile(state, (rp?.doeData?.rows || []).slice());
        if (state.conditions.some(c => c.touched) || state.custom.length) apply(state); else save(state);
        render();
    }

    // ------------------------------------------------------------------ caution: leaving the Run Plan page with an incomplete DOE
    function caution(href) {
        const comp = completeness();
        if (comp.ok) return false;
        const back = document.createElement('div');
        back.className = 'doe-caution-back';
        back.innerHTML = `<div class="doe-caution" role="dialog" aria-modal="true" aria-labelledby="doeCautionTitle">
            <h3 id="doeCautionTitle">⚠ The DOE is not complete</h3>
            <div>The conditions (dates, temperature, pressure, flows) are used for the condition of every sample, the time on
            stream and the calculations. Fill the DOE now, or continue and fill it later.</div>
            <ul>${comp.problems.slice(0, 12).map(p => `<li>${esc(p)}</li>`).join('')}${comp.problems.length > 12 ? `<li>… ${comp.problems.length - 12} more</li>` : ''}</ul>
            <div class="row"><button type="button" class="btn secondary" data-a="cancel">Cancel</button>
            <button type="button" class="btn secondary" data-a="go">Continue without the DOE</button>
            <button type="button" class="btn primary" data-a="fill">Fill the DOE</button></div></div>`;
        document.body.appendChild(back);
        const close = () => back.remove();
        back.addEventListener('click', e => {
            const a = e.target.closest('button')?.dataset.a || (e.target === back ? 'cancel' : null);
            if (!a) return;
            close();
            if (a === 'go') window.location.assign(href);
            if (a === 'fill') {
                if (typeof switchSubtab === 'function') switchSubtab('doe');    // eslint-disable-line no-undef
                render();
                document.getElementById('doeEditor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                setTimeout(() => (host?.querySelector('.miss:not([disabled])') || host?.querySelector('.doe-add'))?.focus(), 400);
            }
        });
        back.querySelector('[data-a="fill"]').focus();
        return true;
    }
    function guardLeaving() {
        document.addEventListener('click', e => {
            const a = e.target.closest('a[href]');
            if (!a || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
            const href = a.getAttribute('href') || '';
            // Next → Offline Analysis, or the menu's Offline entry
            if (!(a.id === 'ilsNextBtn' || /\/frontend\/index\.html(\?|#|$)/.test(href))) return;
            if (!runNumber()) return;
            if (caution(a.href)) e.preventDefault();
        }, true);
    }

    window.ILSDoe = { current, completeness, buildRows, apply, autofill, undo, infer, mergeDetected, fromRows, reconcile,
        onFileLoaded, render, caution };

    document.addEventListener('DOMContentLoaded', () => {
        if (!document.getElementById('doePanel')) return;
        mountEditor();
        guardLeaving();
    });
})();
