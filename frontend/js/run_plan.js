const $ = s => document.querySelector(s);

let activeSubtab = 'feed';
let feedRows = [];
let planData = { objective: '', rows: [] };
let doeData = { columns: [], rows: [] };
let summary = null;
// Universal Run Plan template: Feed as 4 tables (properties, liquid, group-type, gas); DOE Step 0 on the Pre-run tab.
let feedTables = null;
let feedShowEmpty = false;

const showError = (m = '') => {
    const el = $('#runPlanError');
    if (!el) return;
    el.textContent = m;
    el.classList.toggle('show', !!m);
};

const fmt = v => {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number' && Number.isFinite(v)) {
        return Number.isInteger(v) ? String(v) : v.toFixed(2);
    }
    const num = Number(v);
    if (!isNaN(num) && String(v).trim() !== '' && !String(v).includes('-') && !String(v).includes(':')) {
        return Number.isInteger(num) ? String(num) : num.toFixed(2);
    }
    return String(v);
};

const doeValue = (row, label) => row[label] ?? row[Object.keys(row).find(key => key.replace(/\n/g, ' ').trim() === label)] ?? '';

async function getJson(r) {
    const t = await r.text();
    try {
        return JSON.parse(t);
    } catch {
        throw new Error('Server returned an invalid response. Check backend connection.');
    }
}

function updateKpis(s) {
    if (!s) return;
    if ($('#kpiFeed')) $('#kpiFeed').textContent = s.feed_count ?? feedRows.length;
    if ($('#kpiPlan')) $('#kpiPlan').textContent = s.plan_count ?? planData.rows.length;
    if ($('#kpiDoe')) $('#kpiDoe').textContent = s.doe_count ?? doeData.rows.length;
    if ($('#kpiReactors')) $('#kpiReactors').textContent = s.active_reactors?.length ?? s.reactor_count ?? 8;
}

function updateReactorFilterOptions(reactors) {
    const sel = $('#doeReactorFilter');
    if (!sel) return;
    const current = sel.value;
    const list = Array.isArray(reactors) && reactors.length ? reactors : ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8'];
    sel.innerHTML = '<option value="">All Reactors</option>' + list.map(r => `<option value="${r}">Reactor: ${r}</option>`).join('');
    if (list.includes(current)) sel.value = current;
}

function updateConditionFilterOptions() {
    const sel = $('#doeConditionFilter');
    if (!sel) return;
    const current = sel.value;
    const conditions = [...new Set(doeData.rows.map(row => String(doeValue(row, 'Condition No.') ?? '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    sel.replaceChildren(new Option('All Conditions', ''));
    conditions.forEach(condition => sel.add(new Option(`Condition ${condition}`, condition)));
    if (conditions.includes(current)) sel.value = current;
}

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hasValue = v => v !== null && v !== undefined && String(v).trim() !== '';
const fmtAmount = v => {
    const n = Number(v);
    if (!hasValue(v) || !Number.isFinite(n)) return esc(v);
    return n.toLocaleString(undefined, { maximumFractionDigits: 3 });
};
const TYPE_CLASS = { 'n-p': 'np', 'i-p': 'ip', 'n': 'n', 'a': 'a', 'o': 'o', 'ol': 'o' };

function checkBadge(check, total, unit) {
    if (!hasValue(total) || Number(total) === 0) return '<span class="rp-badge muted">no values</span>';
    const ok = String(check).toUpperCase() === 'OK';
    return `<span class="rp-badge ${ok ? 'ok' : 'warn'}">${fmtAmount(total)} ${esc(unit)} · ${ok ? 'OK' : esc(check || 'check')}</span>`;
}

function barCell(value, max, color = '') {
    const n = Number(value);
    const width = hasValue(value) && Number.isFinite(n) && n > 0 && max > 0 ? Math.max(2, Math.min(100, n / max * 100)) : 0;
    return `<td class="rp-num">${hasValue(value) ? fmtAmount(value) : '<span class="rp-dash">—</span>'}${width ? `<span class="rp-bar"><i style="width:${width.toFixed(1)}%${color ? `;background:${color}` : ''}"></i></span>` : ''}</td>`;
}

const isNumeric = v => hasValue(v) && Number.isFinite(Number(String(v).trim()));
const unitText = u => (hasValue(u) && u !== '--' ? esc(u) : '');

// 6.14.1: compact Feed layout — the text properties (ID, description, basis) as one identity line, the numbers in one
// strip, and tables that collapse to a single line when they have no values.
function renderFeedTemplate(q) {
    const t = feedTables;
    const keep = (value, ...text) => (feedShowEmpty || hasValue(value)) && (!q || text.join(' ').toLowerCase().includes(q));

    const props = (t.properties?.rows || []).filter(p => keep(p.value, p.label, p.value, p.unit));
    const textProps = props.filter(p => hasValue(p.value) && !isNumeric(p.value));
    const numProps = props.filter(p => !textProps.includes(p));
    const idProp = textProps.find(p => /\bid\b|sample id|sl id/i.test(p.label));
    const descProp = textProps.find(p => /descr|name|feed$/i.test(p.label) && p !== idProp);
    const chips = textProps.filter(p => p !== idProp && p !== descProp);
    const identity = (idProp || descProp || chips.length) ? `<div class="rp-feed-id">
            ${idProp ? `<span class="rp-feed-code" title="${esc(idProp.label)}">${esc(idProp.value)}</span>` : ''}
            ${descProp ? `<span class="rp-feed-desc" title="${esc(descProp.label)}">${esc(descProp.value)}</span>` : ''}
            ${chips.map(p => `<span class="rp-tag"${p.note ? ` title="${esc(p.note)}"` : ''}>${esc(p.label)}: <b>${esc(p.value)}</b></span>`).join('')}
        </div>` : '';
    const stats = numProps.length ? `<div class="rp-stats">${numProps.map(p => `
            <div class="rp-stat${hasValue(p.value) ? '' : ' empty'}"${p.note ? ` title="${esc(p.note)}"` : ''}>
                <span>${esc(p.label)}</span>
                <b>${hasValue(p.value) ? fmtAmount(p.value) : '—'}${unitText(p.unit) ? `<small>${unitText(p.unit)}</small>` : ''}</b>
            </div>`).join('')}</div>` : '';
    $('#feedProps').innerHTML = identity || stats ? identity + stats : '<div class="rp-empty">No feed properties match.</div>';

    // a table without values is one slim line ("Show empty rows" shows the full template)
    const slim = (eyebrow, title, unit, text) => `<header class="slim"><div><span class="eyebrow">${eyebrow}</span><h4>${esc(title)} <small>(${esc(unit)})</small></h4></div><span class="rp-badge muted">${text}</span></header>`;

    // Liquid components
    const liquid = (t.liquid?.rows || []).filter(r => (r.component || feedShowEmpty) && keep(r.weight, r.component, r.type, r.carbon_no));
    const liquidFilled = liquid.some(r => hasValue(r.weight));
    const maxLiquid = Math.max(0, ...liquid.map(r => Number(r.weight)).filter(Number.isFinite));
    $('#feedLiquid').classList.toggle('is-slim', !liquidFilled && !feedShowEmpty);
    $('#feedLiquid').innerHTML = !liquidFilled && !feedShowEmpty
        ? slim('LIQUID FEED', t.liquid?.title || 'Liquid components', t.liquid?.unit || 'wt%', 'no values in the Run Plan')
        : `<header><div><span class="eyebrow">LIQUID FEED</span><h4>${esc(t.liquid?.title || 'Liquid components')} <small>(${esc(t.liquid?.unit || 'wt%')})</small></h4></div>
            ${checkBadge(t.liquid?.check, t.liquid?.total, t.liquid?.unit || 'wt%')}</header>
        <div class="rp-scroll"><table class="rp-table">
            <thead><tr><th>Component</th><th>C#</th><th>Type</th><th class="rp-num">${esc(t.liquid?.unit || 'wt%')}</th><th class="rp-num">MW</th></tr></thead>
            <tbody>${liquid.map(r => `<tr>
                <td>${esc(r.component) || '<span class="rp-dash">(free row)</span>'}</td>
                <td class="rp-muted">${esc(r.carbon_no)}</td>
                <td>${hasValue(r.type) ? `<span class="rp-type t-${TYPE_CLASS[String(r.type).toLowerCase()] || 'x'}">${esc(r.type)}</span>` : ''}</td>
                ${barCell(r.weight, maxLiquid)}
                <td class="rp-num rp-muted">${fmtAmount(r.mw)}</td></tr>`).join('') || '<tr><td colspan="5" class="rp-empty">No liquid components with a weight.</td></tr>'}</tbody>
        </table></div>`;

    // Group-type summary: one stacked bar + compact rows
    const groups = (t.groups?.rows || []).filter(g => (g.group || feedShowEmpty) && keep(g.weight, g.group));
    const groupsFilled = groups.filter(g => hasValue(g.weight) && Number(g.weight) > 0);
    const maxGroup = Math.max(0, ...groups.map(g => Number(g.weight)).filter(Number.isFinite));
    const palette = ['#1d4ed8', '#047857', '#b45309', '#6d28d9', '#be185d', '#0e7490', '#64748b', '#a16207'];
    const total = groupsFilled.reduce((a, g) => a + Number(g.weight), 0);
    $('#feedGroups').classList.toggle('is-slim', !groupsFilled.length && !feedShowEmpty);
    $('#feedGroups').innerHTML = !groupsFilled.length && !feedShowEmpty
        ? slim('LIQUID FEED', t.groups?.title || 'Group-type summary', t.groups?.unit || 'wt%', 'no values in the Run Plan')
        : `<header><div><span class="eyebrow">LIQUID FEED</span><h4>${esc(t.groups?.title || 'Group-type summary')} <small>(${esc(t.groups?.unit || 'wt%')})</small></h4></div>
            ${checkBadge(t.groups?.check, t.groups?.total, t.groups?.unit || 'wt%')}</header>
        ${total > 0 ? `<div class="rp-stack">${groupsFilled.map((g, i) => `<i style="width:${(Number(g.weight) / total * 100).toFixed(2)}%;background:${palette[i % palette.length]}" title="${esc(g.group)}: ${fmtAmount(g.weight)}"></i>`).join('')}</div>` : ''}
        <table class="rp-table">
            <tbody>${groups.map(g => {
                const i = groupsFilled.indexOf(g);
                return `<tr><td>${i >= 0 ? `<span class="rp-dot" style="background:${palette[i % palette.length]}"></span>` : '<span class="rp-dot"></span>'}${esc(g.group) || '<span class="rp-dash">(free row)</span>'}</td>${barCell(g.weight, maxGroup, i >= 0 ? palette[i % palette.length] : '')}</tr>`;
            }).join('') || '<tr><td colspan="2" class="rp-empty">No group-type values.</td></tr>'}</tbody>
        </table>`;

    // Gas feed composition + gas feed settings
    const gas = (t.gas?.rows || []).filter(g => (g.component || feedShowEmpty) && keep(g.value, g.component));
    const gasFilled = gas.some(g => hasValue(g.value));
    const maxGas = Math.max(0, ...gas.map(g => Number(g.value)).filter(Number.isFinite));
    const settings = (t.gas?.settings || []).filter(x => keep(x.value, x.label, x.value));
    $('#feedGas').classList.toggle('is-slim', !gasFilled && !settings.length && !feedShowEmpty);
    $('#feedGas').innerHTML = !gasFilled && !settings.length && !feedShowEmpty
        ? slim('GAS FEED', t.gas?.title || 'Gas feed composition', t.gas?.unit || 'mol%', 'no values in the Run Plan')
        : `<header><div><span class="eyebrow">GAS FEED</span><h4>${esc(t.gas?.title || 'Gas feed composition')} <small>(${esc(t.gas?.unit || 'mol%')})</small></h4></div>
            ${checkBadge(t.gas?.check, t.gas?.total, t.gas?.unit || 'mol%')}</header>
        ${settings.length ? `<div class="rp-settings">${settings.map(x => `<span class="rp-tag"${x.note ? ` title="${esc(x.note)}"` : ''}>${esc(x.label)}: <b>${hasValue(x.value) ? fmtAmount(x.value) : '—'}${unitText(x.unit) ? ` ${unitText(x.unit)}` : ''}</b></span>`).join('')}</div>` : ''}
        <table class="rp-table">
            <tbody>${gas.map(g => `<tr><td>${esc(g.component) || '<span class="rp-dash">(free row)</span>'}</td>${barCell(g.value, maxGas)}${hasValue(g.check) && String(g.check).toUpperCase() !== 'OK' ? `<td class="rp-muted">${esc(g.check)}</td>` : ''}</tr>`).join('')
                || '<tr><td colspan="2" class="rp-empty">No gas composition values.</td></tr>'}</tbody>
        </table>`;
    // the liquid card spans the left column only when it has a table
    $('#feedGrid')?.classList.toggle('no-liquid', !liquidFilled && !feedShowEmpty);

    const filled = rows => rows.filter(r => hasValue(r.weight ?? r.value)).length;
    if ($('#feedSummary')) {
        $('#feedSummary').textContent = `${filled(t.properties?.rows || [])} feed properties · ${filled(t.liquid?.rows || [])} liquid components · `
            + `${filled(t.groups?.rows || [])} group types · ${filled(t.gas?.rows || [])} gas components`
            + (feedShowEmpty ? ' · showing empty rows' : ' · empty rows hidden') + (q ? ` · matching "${q}"` : '');
    }
}

function renderFeed() {
    const q = ($('#feedSearch')?.value || '').toLowerCase().trim();
    const template = !!feedTables;
    if ($('#feedTemplate')) $('#feedTemplate').hidden = !template;
    if ($('#feedLegacy')) $('#feedLegacy').hidden = template;
    if ($('#feedShowEmptyWrap')) $('#feedShowEmptyWrap').hidden = !template;
    if (template) return renderFeedTemplate(q);
    let rows = feedRows;
    if (q) {
        rows = rows.filter(r => Object.values(r).join(' ').toLowerCase().includes(q));
    }
    const tbody = $('#feedTbody');
    if (!tbody) return;
    tbody.innerHTML = rows.map(r => `
        <tr>
            <td style="text-align: left; font-weight: 600; padding-left: 16px;">${r.component || ''}</td>
            <td style="text-align: center;">${fmt(r.carbon_no)}</td>
            <td style="text-align: center;">${r.group || ''}</td>
            <td style="text-align: center;">${r.unit || ''}</td>
            <td style="text-align: center; font-weight: 600;">${fmt(r.value)}</td>
        </tr>
    `).join('');
    if ($('#feedEmpty')) $('#feedEmpty').style.display = rows.length ? 'none' : 'block';
    if ($('#feedSummary')) {
        $('#feedSummary').textContent = q 
            ? `Showing ${rows.length} of ${feedRows.length} feed entries matching "${q}"`
            : `Showing all ${feedRows.length} feed components and properties`;
    }
}

function renderPlan() {
    const objText = planData.objective || '';
    if ($('#planObjectiveText')) {
        $('#planObjectiveText').textContent = objText || 'No objective statement found in selected workbook.';
    }

    const q = ($('#planSearch')?.value || '').toLowerCase().trim();
    let rows = planData.rows || [];
    if (q) {
        rows = rows.filter(r => Object.values(r).join(' ').toLowerCase().includes(q));
    }
    const tbody = $('#planTbody');
    if (!tbody) return;
    tbody.innerHTML = rows.map(r => `
        <tr>
            <td style="text-align: left; font-weight: 600; padding-left: 16px;">${r.parameter || ''}</td>
            <td style="text-align: center; color: var(--slate);">${r.units || '--'}</td>
            <td style="text-align: center;">${fmt(r.r1)}</td>
            <td style="text-align: center;">${fmt(r.r2)}</td>
            <td style="text-align: center;">${fmt(r.r3)}</td>
            <td style="text-align: center;">${fmt(r.r4)}</td>
            <td style="text-align: center;">${fmt(r.r5)}</td>
            <td style="text-align: center;">${fmt(r.r6)}</td>
            <td style="text-align: center;">${fmt(r.r7)}</td>
            <td style="text-align: center;">${fmt(r.r8)}</td>
        </tr>
    `).join('');
    if ($('#planEmpty')) $('#planEmpty').style.display = rows.length ? 'none' : 'block';
    if ($('#planSummary')) {
        $('#planSummary').textContent = q
            ? `Showing ${rows.length} of ${planData.rows.length} parameters matching "${q}"`
            : `Loading configuration across Reactors R1 to R8 (${planData.rows.length} parameters)`;
    }
}

function updateDoeImportStatus() {
    const status = $('#doeImportStatus');
    if (!status) return;
    status.style.color = '';
    const rows = doeData.rows || [];
    if (!rows.length) {
        status.textContent = summary ? 'Import completed: no DOE rows found.' : 'No DOE data imported.';
        return;
    }
    const optional = new Set(['Remarks', 'Catalyst']);       // free-text columns are not "missing"
    const columns = (doeData.columns || []).filter(column => !optional.has(column));
    const missingColumns = new Set();
    rows.forEach(row => {
        columns.forEach(column => {
            const value = row[column];
            if (value === null || value === undefined || String(value).trim() === '') {
                missingColumns.add(column);
            }
        });
    });
    status.style.color = missingColumns.size ? '#b91c1c' : '';
    status.textContent = missingColumns.size
        ? `\u26A0 Missing: ${[...missingColumns].join(', ')}.`
        : 'Import completed: no missing DOE values.';
    if (missingColumns.has('End Date')) {
        const today = new Date();
        const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        status.textContent += ` Assumption: blank End Date = today (${date}), end of day.`;
    }
}

function renderDoePlanned() {
    const planned = doeData.planned || {};
    const parts = [];
    if (hasValue(planned.block_1_h)) parts.push(`Planned hours: Block-1 ${fmtAmount(planned.block_1_h)} h`);
    if (hasValue(planned.block_2_h)) parts.push(`Block-2 ${fmtAmount(planned.block_2_h)} h`);
    if (hasValue(planned.run_end)) parts.push(`Run end ${esc(planned.run_end)}`);
    if ($('#doeBar')) $('#doeBar').hidden = !parts.length;
    if ($('#doePlanned')) $('#doePlanned').textContent = parts.join(' · ');
}

// ---------------------------------------------------------------- Pre-run tab (DOE Step 0)
const PRERUN_COLOURS = ['#5B9BD5', '#ED7D31', '#FFC000', '#A5A5A5', '#70AD47', '#8E6FB5', '#2E9C9C', '#C05050'];
let prerunCharts = [];

const prerunColour = (phases, phase) => PRERUN_COLOURS[Math.max(0, (phases || []).indexOf(phase)) % PRERUN_COLOURS.length];

function prerunCell(column, value, phases) {
    if (value === '' || value === null || value === undefined) return '<span class="rp-dash">–</span>';
    if (/^phase$/i.test(column)) {
        return `<span class="rp-phase"><i style="background:${prerunColour(phases, value)}"></i>${esc(value)}</span>`;
    }
    if (/date, time/i.test(column)) return esc(String(value).replace(/:00$/, ''));
    return esc(fmt(value));
}

function renderPrerun() {
    const pre = doeData.pretreatment || {};
    const profile = pre.profile || null;
    const phases = profile?.phases || [];
    const rows = pre.rows || [];
    // columns as in the Run Plan up to Remarks
    const all = pre.columns || [];
    const stop = all.findIndex(c => /^remarks/i.test(c));
    const cols = stop >= 0 ? all.slice(0, stop + 1) : all;

    if ($('#prerunTitle')) $('#prerunTitle').textContent = pre.title ? pre.title.replace(/^step 0\s*[–-]\s*/i, '') : 'Pre-run';
    const totals = (pre.totals || []).filter(t => hasValue(t.value));
    if ($('#prerunTotals')) {
        $('#prerunTotals').innerHTML = totals.map(t =>
            `<span class="rp-badge">${esc(String(t.label).replace(/\s*total\s*\(h\)\s*$/i, ''))}: ${fmtAmount(t.value)} h</span>`).join('');
    }
    if ($('#prerunSummary')) {
        $('#prerunSummary').textContent = !all.length
            ? (summary ? 'This Run Plan has no pre-run (DOE Step 0) table.' : 'Load a Run Plan Excel file to view the pre-run.')
            : `${rows.length} step${rows.length === 1 ? '' : 's'}`
              + (profile?.blocks?.length ? ` · ${profile.blocks.map(b => `${b.label}: feed cut-in at ${fmtAmount(b.feed_cut_in_h ?? b.total_h)} h`).join(' · ')}` : '');
    }
    $('#prerunHead').innerHTML = cols.map(c => `<th>${esc(c)}</th>`).join('');
    $('#prerunBody').innerHTML = rows.map(r => `<tr>${cols.map(c =>
        `<td class="${/^remarks/i.test(c) ? 'rp-remarks' : ''}">${prerunCell(c, r[c], phases)}</td>`).join('')}</tr>`).join('');
    if ($('#prerunEmpty')) $('#prerunEmpty').style.display = rows.length ? 'none' : 'block';
    drawPrerunCharts(profile);
}

function drawPrerunCharts(profile) {
    prerunCharts.forEach(c => c.destroy());
    prerunCharts = [];
    const box = $('#prerunCharts');
    if (!box) return;
    const blocks = profile?.blocks || [];
    box.innerHTML = blocks.map((b, i) => `
        <section class="rp-card rp-prerun-chart">
            <header><div><div class="eyebrow">PRE-RUN PROFILE</div><h4>${esc(b.label)} <small>${fmtAmount(b.total_h)} h</small></h4></div></header>
            <div class="rp-chart-box"><canvas id="prerunChart${i}"></canvas></div>
        </section>`).join('');
    if (!blocks.length || typeof Chart === 'undefined') return;
    const toXY = line => {
        let lastX = 0;
        return line.map(p => (p ? ((lastX = p[0]), { x: p[0], y: p[1] }) : { x: lastX, y: null }));
    };
    blocks.forEach((b, i) => {
        const temps = b.temperature || {};
        const order = [...(profile.phases || []).filter(ph => temps[ph]), ...Object.keys(temps).filter(ph => !(profile.phases || []).includes(ph))];
        const datasets = order.map(phase => [phase, temps[phase]]).map(([phase, line]) => ({
            label: phase, data: toXY(line), yAxisID: 'y', showLine: true, spanGaps: false,
            borderColor: prerunColour(profile.phases, phase), backgroundColor: prerunColour(profile.phases, phase),
            borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4, tension: 0,
        }));
        if ((b.right || []).length) {
            datasets.push({
                label: profile.right_axis, data: toXY(b.right), yAxisID: 'y1', showLine: true,
                borderColor: '#404040', backgroundColor: '#404040', borderDash: [6, 4], borderWidth: 1.8,
                pointRadius: 0, pointHoverRadius: 4, tension: 0,
            });
        }
        const ctx = document.getElementById(`prerunChart${i}`);
        prerunCharts.push(new Chart(ctx, {
            type: 'scatter',
            data: { datasets },
            options: {
                responsive: true, maintainAspectRatio: false, animation: false,
                interaction: { mode: 'nearest', intersect: false },
                plugins: {
                    legend: { position: 'top', labels: { usePointStyle: true, pointStyle: 'line', boxWidth: 28 } },
                    tooltip: { callbacks: { label: c => `${c.dataset.label}: ${fmtAmount(c.parsed.y)} at ${fmtAmount(c.parsed.x)} h` } },
                },
                scales: {
                    x: { type: 'linear', min: 0, title: { display: true, text: 'Time, hrs' } },
                    y: { min: 0, title: { display: true, text: 'Temperature, °C' } },
                    y1: { position: 'right', min: 0, grid: { drawOnChartArea: false }, display: (b.right || []).length > 0,
                          title: { display: true, text: profile.right_axis } },
                },
            },
        }));
    });
}

function renderDoe() {
    updateDoeImportStatus();
    renderDoePlanned();
    const conditionFilter = $('#doeConditionFilter')?.value || '';
    const reactorFilter = $('#doeReactorFilter')?.value || '';
    const cols = doeData.columns || [];
    doeData.rows = sortDateTimeRows(doeData.rows || [], 'Start Date');
    let rows = doeData.rows;

    if (reactorFilter) {
        rows = rows.filter(r => String(doeValue(r, 'Reactor ID') || '').trim() === reactorFilter);
    }
    if (conditionFilter) {
        rows = rows.filter(r => String(doeValue(r, 'Condition No.') ?? '').trim() === conditionFilter);
    }

    const thead = $('#doeThead');
    const tbody = $('#doeTbody');
    if (!thead || !tbody) return;

    thead.innerHTML = cols.map((c, i) => {
        const isLast = i === cols.length - 1;
        return `<th style="text-align: ${isLast ? 'left; padding-left: 16px;' : 'center'};">${c}</th>`;
    }).join('');

    tbody.innerHTML = rows.map(r => `
        <tr>
            ${cols.map((c, i) => {
                const val = r[c] ?? '';
                const isHighlight = c === 'Reactor ID';
                const isLast = i === cols.length - 1;
                return `<td style="text-align: ${isLast ? 'left; padding-left: 16px;' : 'center'}; ${isHighlight ? 'font-weight: 700; color: var(--burnt);' : ''}">${fmt(val)}</td>`;
            }).join('')}
        </tr>
    `).join('');


    if ($('#doeEmpty')) $('#doeEmpty').style.display = rows.length ? 'none' : 'block';
    if ($('#doeSummary')) {
        const filterParts = [];
        if (reactorFilter) filterParts.push(`Reactor: ${reactorFilter}`);
        if (conditionFilter) filterParts.push(`Condition: ${conditionFilter}`);
        $('#doeSummary').textContent = filterParts.length
            ? `Showing ${rows.length} of ${doeData.rows.length} conditions (${filterParts.join(' · ')})`
            : `Showing all ${doeData.rows.length} conditions across condition blocks`;
    }
}

function switchSubtab(name) {
    activeSubtab = name;
    document.querySelectorAll('.table-tabs .table-tab').forEach(btn => {
        const on = btn.dataset.subtab === name;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', String(on));
    });

    if ($('#feedPanel')) $('#feedPanel').hidden = name !== 'feed';
    if ($('#planPanel')) $('#planPanel').hidden = name !== 'plan';
    if ($('#doePanel')) $('#doePanel').hidden = name !== 'doe';
    if ($('#prerunPanel')) $('#prerunPanel').hidden = name !== 'prerun';

    if (name === 'feed') renderFeed();
    else if (name === 'plan') renderPlan();
    else if (name === 'doe') renderDoe();
    else if (name === 'prerun') renderPrerun();

    saveState();
}

function saveState() {
    try {
        const state = {
            activeSubtab,
            process: window.ILSProcess?.get?.() || 'isomerization',
            filePath: $('#runPlanFile')?.value || '',
            feedRows,
            feedTables,
            feedShowEmpty,
            planData,
            doeData,
            summary,
            feedSearch: $('#feedSearch')?.value || '',
            planSearch: $('#planSearch')?.value || '',
            doeCondition: $('#doeConditionFilter')?.value || '',
            doeReactor: $('#doeReactorFilter')?.value || '',
        };
        sessionStorage.setItem('runPlanDashboardState', JSON.stringify(state));
        if (Array.isArray(feedRows) && feedRows.length) {
            sessionStorage.setItem('ils_feed_properties', JSON.stringify(feedRows));
        }
    } catch (e) {}
}

function restoreState() {
    try {
        const raw = sessionStorage.getItem('runPlanDashboardState');
        if (!raw) return false;
        const saved = JSON.parse(raw);
        // A Run Plan loaded under another process is not restored (switching the process clears it).
        if (saved && (!saved.process || saved.process === (window.ILSProcess?.get?.() || 'isomerization'))) {
            if (saved.filePath && $('#runPlanFile')) $('#runPlanFile').value = saved.filePath;
            if (Array.isArray(saved.feedRows)) feedRows = saved.feedRows;
            feedTables = saved.feedTables || null;
            feedShowEmpty = !!saved.feedShowEmpty;
            if (saved.planData) planData = saved.planData;
            if (saved.doeData) doeData = saved.doeData;
            updateConditionFilterOptions();
            if (saved.summary) {
                summary = saved.summary;
                updateKpis(summary);
                updateReactorFilterOptions(summary.reactors);
            }
            if (saved.feedSearch && $('#feedSearch')) $('#feedSearch').value = saved.feedSearch;
            if (saved.planSearch && $('#planSearch')) $('#planSearch').value = saved.planSearch;
            if (saved.doeCondition && $('#doeConditionFilter')) $('#doeConditionFilter').value = saved.doeCondition;
            if (saved.doeReactor && $('#doeReactorFilter')) $('#doeReactorFilter').value = saved.doeReactor;
            if (saved.activeSubtab) activeSubtab = saved.activeSubtab;
            updateDoeImportStatus();
            return true;
        }
    } catch (e) {
        sessionStorage.removeItem('runPlanDashboardState');
    }
    return false;
}

async function processFile(path) {
    const runNum = (document.getElementById('runNumberInput')?.value || sessionStorage.getItem('ils_run_number') || localStorage.getItem('ils_run_number') || '').trim();
    if (!runNum) {
        showError("Please enter run number to start with");
        const runInput = document.getElementById('runNumberInput');
        if (runInput) {
            runInput.focus();
            runInput.classList.add('input-attention');
            setTimeout(() => runInput.classList.remove('input-attention'), 1500);
        }
        return;
    }
    if (!path) {
        showError('Please specify a Run Plan Excel file path.');
        return;
    }
    showError();
    const btn = $('#runPlanProcess');
    const oldText = btn ? btn.textContent : '';
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Processing...';
    }
    if ($('#runPlanStatus')) $('#runPlanStatus').textContent = 'Loading...';

    try {
        const resp = await fetch('/api/process-run-plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path }),
        });
        const d = await getJson(resp);
        if (!resp.ok) throw new Error(d.error || 'Failed to process Run Plan workbook.');

        feedRows = d.feed?.rows || [];
        feedTables = d.feed?.tables || null;
        planData = {
            objective: d.plan?.objective || '',
            info: d.plan?.info || [],
            rows: d.plan?.rows || [],
        };
        doeData = {
            columns: d.doe?.columns || [],
            rows: d.doe?.rows || [],
            pretreatment: d.doe?.pretreatment || null,
            planned: d.doe?.planned || null,
        };
        updateConditionFilterOptions();
        summary = {
            ...d.summary,
            plan_count: planData.rows.length,
        };
        updateDoeImportStatus();
        // 6.14.0: conditions edited / added in the DOE editor stay when the workbook is loaded again
        window.ILSDoe?.onFileLoaded?.();

        updateKpis(summary);
        updateReactorFilterOptions(summary.reactors);
        if ($('#runPlanStatus')) $('#runPlanStatus').textContent = 'Run Plan Loaded';

        switchSubtab(activeSubtab);
        saveState();
    } catch (err) {
        showError(err.message);
        if ($('#runPlanStatus')) $('#runPlanStatus').textContent = 'Failed';
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = oldText;
        }
    }
}

async function init() {
    const hasRestored = restoreState();
    try {
        const r = await fetch('/api/settings');
        const s = await getJson(r);
        if (!hasRestored && s.default_run_plan_file && $('#runPlanFile')) {
            $('#runPlanFile').value = s.default_run_plan_file;
        }
    } catch (e) {}

    // Sub-tab button bindings
    document.querySelectorAll('.table-tabs .table-tab').forEach(tabBtn => {
        tabBtn.onclick = () => switchSubtab(tabBtn.dataset.subtab);
    });

    // Browse button
    const browseBtn = $('#runPlanBrowse');
    if (browseBtn) {
        browseBtn.onclick = async () => {
            if (browseBtn.disabled) return;
            showError();
            const old = browseBtn.textContent;
            browseBtn.disabled = true;
            browseBtn.textContent = 'Browsing...';
            try {
                const cur = $('#runPlanFile')?.value || '';
                const r = await fetch('/api/browse-run-plan-file', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ initial_file: cur }),
                });
                const d = await getJson(r);
                if (!r.ok) throw new Error(d.error || 'Browsing failed');
                if (!d.cancelled && d.path && $('#runPlanFile')) {
                    $('#runPlanFile').value = d.path;
                    saveState();
                }
            } catch (err) {
                showError(err.message);
            } finally {
                browseBtn.disabled = false;
                browseBtn.textContent = old;
            }
        };
    }

    // Process button
    const procBtn = $('#runPlanProcess');
    if (procBtn) {
        procBtn.onclick = () => {
            const path = $('#runPlanFile')?.value?.trim();
            processFile(path);
        };
    }

    // Live search bindings
    if ($('#feedSearch')) $('#feedSearch').oninput = () => { renderFeed(); saveState(); };
    if ($('#planSearch')) $('#planSearch').oninput = () => { renderPlan(); saveState(); };
    if ($('#doeConditionFilter')) $('#doeConditionFilter').onchange = () => { renderDoe(); saveState(); };
    if ($('#doeReactorFilter')) $('#doeReactorFilter').onchange = () => { renderDoe(); saveState(); };
    if ($('#feedShowEmpty')) {
        $('#feedShowEmpty').checked = feedShowEmpty;
        $('#feedShowEmpty').onchange = () => { feedShowEmpty = $('#feedShowEmpty').checked; renderFeed(); saveState(); };
    }

    // Initial render
    switchSubtab(activeSubtab);

    // Auto-process if file path exists, data not restored, and Run Number is set
    const initRunNum = (document.getElementById('runNumberInput')?.value || sessionStorage.getItem('ils_run_number') || localStorage.getItem('ils_run_number') || '').trim();
    if (!hasRestored && $('#runPlanFile')?.value && initRunNum) {
        processFile($('#runPlanFile').value.trim());
    }
}

document.addEventListener('DOMContentLoaded', init);
