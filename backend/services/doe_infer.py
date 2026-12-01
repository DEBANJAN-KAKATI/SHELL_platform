"""DOE conditions read from the operating data (6.14.0) — used to fill the DOE when the Run Plan's DOE is empty or ends
before the data does (Online Analysis → auto-fill, Run Plan → DOE editor → "Detect from operating data").

The rig writes every set value of both reactor blocks on every operating line (one line every ~25 min):

  block      temperature    pressure      per reactor r (k = 1-4 inside the block)
  Block-1    10i1TIC02      10i1PIC01     gas feed 01i14FIC0r (NmL/h), N2 dilution 10i1FIC0k (NmL/h), liquid 02i2FIC0r (g/h)
  Block-2    10i2TIC02      10i2PIC01     gas feed 01i14FIC0r (NmL/h), N2 dilution 10i2FIC0k (NmL/h), liquid 02i2FIC0r (g/h)

A condition is a stretch of lines in which the block's temperature, pressure, N2 and liquid flows stay at one level:

1. values that a locale-damaged export made 10^k times too large (e.g. 699.797 barg for 6.99797, 200.112 g/h for
   2.00112) are scaled back to the run's median of that tag (`_rescale`); a value still more than OUTLIER_FACTOR times away
   from the median of its neighbours is not used. A reactor whose liquid (N2) flow is below ON_LEVEL in most lines of the
   run is never fed: its sensor noise (±0.7 g/h) is ignored;
2. walking through the lines in time order, a line joins the current stretch when every signal is within its tolerance
   (TOLERANCE) of the stretch's median; a line that differs is
     - a blip when the line after it is back at the stretch's level (left out),
     - the start of a new stretch when the line after it agrees with it,
     - else a transition (ramp) line;
3. stretches with fewer than MIN_LINES lines are transitions too; neighbouring stretches at the same level are joined
   (a blip or a pause in the data does not start a new condition);
4. only stretches with liquid feed on (a reactor online, see 6) are conditions, when the export has liquid flows;
5. start = the first line after the previous condition (the ramp belongs to the new condition, as in the DOE template:
   the next condition starts when the previous one ends); for the first condition the first line of the ramp with feed on;
   end = the next condition's start, or the last line before a pause in the data longer than GAP_H; the last condition
   is open (no end, still running);
6. values = medians of the stretch: temperature to 0.5 °C, pressure to 0.1 bar, flows rounded; H2 g/h = gas NmL/h / 1000 /
   MOLAR_VOLUME × H2_MOLAR_MASS (the template's Plan C29 / C30); a reactor is online when its liquid is ≥ ON_LEVEL in
   ≥ ON_SHARE of the lines, or (exports without liquid flows) its gas ≥ GAS_ON NmL/h; no flow columns → online unknown.
"""
import statistics
from datetime import datetime

from backend.reforming.operating_merge import merge

BLOCKS = {
    "Block-1": {"reactors": [1, 2, 3, 4], "T": "10i1TIC02", "P": "10i1PIC01", "N2": "10i1FIC0{k}"},
    "Block-2": {"reactors": [5, 6, 7, 8], "T": "10i2TIC02", "P": "10i2PIC01", "N2": "10i2FIC0{k}"},
}
GAS_TAG = "01i14FIC0{r}"
LIQUID_TAG = "02i2FIC0{r}"
TOLERANCE = {"T": 1.0, "P": 0.3}          # absolute (°C, bar); set-point steps are ≥ 1.5 °C, noise ±0.3 °C
FLOW_TOLERANCE = (0.08, 0.05)             # relative, absolute floor (liquid g/h); N2 uses (0.08, 100 NmL/h)
N2_TOLERANCE = (0.08, 100.0)
OUTLIER_FACTOR = 10.0
ON_LEVEL = {"liq": 0.3, "N2": 100.0}      # g/h, NmL/h: below this a flow counts as off (sensor noise)
ON_SHARE = 0.6                            # a reactor is online in a condition when ≥ 60 % of its lines are on
MIN_LINES = 2
GAS_ON = 50.0                             # NmL/h
GAP_H = 4.0
H2_MOLAR_MASS = 2.0                       # g/mol (template Plan C29)
MOLAR_VOLUME = 24.0410256410256           # L/mol, 22.4 × 293/273 (template Plan C30)


def _num(text):
    try:
        value = float(str(text).strip().replace(",", "."))
    except (TypeError, ValueError):
        return None
    return value if value == value and abs(value) != float("inf") else None


def _time(text):
    for fmt in ("%d.%m.%Y %H:%M:%S", "%d.%m.%Y %H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            return datetime.strptime(str(text).strip(), fmt)
        except ValueError:
            continue
    return None


def _clean(series):
    """Drop values OUTLIER_FACTOR× away from the median of their neighbours (damaged thousands separators)."""
    out = list(series)
    for i, value in enumerate(series):
        if value is None:
            continue
        around = [v for v in series[max(0, i - 3):i] + series[i + 1:i + 4] if v is not None]
        if len(around) < 2:
            continue
        m = statistics.median(around)
        if abs(m) > 1e-9 and abs(value) > 1e-9 and (abs(value) > OUTLIER_FACTOR * abs(m) or abs(value) < abs(m) / OUTLIER_FACTOR) \
                and abs(value - m) > 1.0:
            out[i] = None
    return out


def _rescale(series):
    """Scale back values that are 10^k (k = 1-5) times the series median (decimal point lost in the export)."""
    values = [abs(v) for v in series if v is not None and abs(v) > 1e-9]
    if len(values) < 3:
        return series
    m = statistics.median(values)
    out = []
    for v in series:
        if v is not None and abs(v) > 8 * m:
            best = min(range(1, 6), key=lambda k: abs(__import__("math").log(abs(v) / 10 ** k / m)))
            if 1 / 1.6 <= abs(v) / 10 ** best / m <= 1.6:
                v = v / 10 ** best
        out.append(v)
    return out


def _p75(values):
    values = sorted(v for v in values if v is not None)
    return values[int(0.75 * (len(values) - 1))] if values else None


def _signals(lines, block, have_liquid):
    spec = BLOCKS[block]
    series = {"T": [_num(l.get(spec["T"])) for l in lines], "P": [_num(l.get(spec["P"])) for l in lines]}
    for k, r in enumerate(spec["reactors"], start=1):
        series[f"N2_R{r}"] = [_num(l.get(spec["N2"].format(k=k))) for l in lines]
        series[f"gas_R{r}"] = [_num(l.get(GAS_TAG.format(r=r))) for l in lines]
        if have_liquid:
            series[f"liq_R{r}"] = [_num(l.get(LIQUID_TAG.format(r=r))) for l in lines]
    out = {name: _clean(_rescale(values)) for name, values in series.items()}
    for name in list(out):                # never fed in this run: ignore the noise of the flow sensor
        kind = name.split("_")[0]
        if kind in ON_LEVEL and (_p75(out[name]) or 0) < ON_LEVEL[kind]:
            out[name] = [0.0 if v is not None else None for v in out[name]]
    return out


def _close(name, value, level):
    if value is None or level is None:
        return True                       # a missing value does not break a stretch
    if name in TOLERANCE:
        return abs(value - level) <= TOLERANCE[name]
    kind = name.split("_")[0]
    if kind in ON_LEVEL and value < ON_LEVEL[kind] and level < ON_LEVEL[kind]:
        return True                       # both off
    rel, floor = N2_TOLERANCE if name.startswith("N2_") else FLOW_TOLERANCE
    return abs(value - level) <= max(floor, rel * abs(level))


SEGMENT_SIGNALS = ("T", "P")              # + N2_R* and liq_R* (gas feeds are too noisy to split conditions)


def _segment_names(signals):
    return [n for n in signals if n in SEGMENT_SIGNALS or n.startswith(("N2_", "liq_"))]


def _level(signals, names, idx):
    level = {}
    for name in names:
        values = [signals[name][i] for i in idx if signals[name][i] is not None]
        level[name] = statistics.median(values) if values else None
    return level


def _agrees(signals, names, i, level):
    return all(_close(n, signals[n][i], level[n]) for n in names)


def _stretches(signals, count):
    names = _segment_names(signals)
    stretches, current, transitions = [], [], set()
    i = 0
    while i < count:
        if not current:
            current = [i]
            i += 1
            continue
        level = _level(signals, names, current)
        if _agrees(signals, names, i, level):
            current.append(i)
        elif i + 1 < count and _agrees(signals, names, i + 1, level):
            transitions.add(i)            # blip: the next line is back at the level
        elif i + 1 < count and _agrees(signals, names, i + 1, _level(signals, names, [i])):
            stretches.append(current)
            current = [i]
        else:
            if i + 1 >= count:            # last line, different: a new (running) stretch of one line
                stretches.append(current)
                current = [i]
            else:
                transitions.add(i)
                stretches.append(current)
                current = []
        i += 1
    if current:
        stretches.append(current)
    return stretches


def _same_level(signals, names, a, b):
    la, lb = _level(signals, names, a), _level(signals, names, b)
    return all(_close(n, lb[n], la[n]) for n in names)


def _round(value, step):
    return None if value is None else round(round(value / step) * step, 6)


def infer_conditions(rows):
    """{blocks: {Block-1: [condition…]}, lines, first, last, notes} from the operating rows (dicts of text)."""
    lines = []
    for row in rows:
        when = _time(row.get("Date/Time"))
        if when:
            lines.append((when, row))
    lines.sort(key=lambda item: item[0])
    times = [t for t, _ in lines]
    rows_sorted = [r for _, r in lines]
    have_liquid = any(LIQUID_TAG.format(r=r) in row for row in rows_sorted[:5] for r in range(1, 9))
    result = {"blocks": {}, "lines": len(lines), "first": times[0].strftime("%Y-%m-%d %H:%M:%S") if times else "",
              "last": times[-1].strftime("%Y-%m-%d %H:%M:%S") if times else "", "has_liquid": have_liquid, "notes": []}
    if not lines:
        result["notes"].append("No operating lines with a Date/Time in the data.")
        return result
    for block, spec in BLOCKS.items():
        if not any(_num(r.get(spec["T"])) is not None for r in rows_sorted):
            continue
        signals = _signals(rows_sorted, block, have_liquid)
        names = _segment_names(signals)
        stretches = [s for s in _stretches(signals, len(lines))]
        # join neighbouring stretches at the same level (a blip, a pause or a short wobble in between)
        joined = []
        for s in stretches:
            if joined and _same_level(signals, names, joined[-1], s):
                joined[-1] = joined[-1] + s
            else:
                joined.append(s)
        steady = [s for s in joined if len(s) >= MIN_LINES]
        joined = []
        for s in steady:                  # a short transition between two equal levels: join them again
            if joined and _same_level(signals, names, joined[-1], s):
                joined[-1] = sorted(joined[-1] + s)
            else:
                joined.append(s)

        def share_on(name, idx):
            values = [signals[name][i] for i in idx if signals[name][i] is not None]
            if not values:
                return None
            return sum(1 for v in values if v >= ON_LEVEL.get(name.split("_")[0], GAS_ON)) / len(values)

        def online(r, idx):
            if have_liquid:
                share = share_on(f"liq_R{r}", idx)
            else:
                share = share_on(f"gas_R{r}", idx)
            return None if share is None else share >= ON_SHARE

        def feed_on(idx):
            states = [online(r, idx) for r in spec["reactors"]]
            return any(states) or all(state is None for state in states)

        def line_feed(i):
            return feed_on([i])

        conditions = []
        for s in joined:
            if not feed_on(s):
                continue
            level = _level(signals, list(signals), s)
            first, last = s[0], s[-1]
            if conditions:
                start_i = conditions[-1]["_last"] + 1
            else:
                start_i = first
                while start_i - 1 >= 0 and line_feed(start_i - 1) and not _agrees(signals, names, start_i - 1, _level(signals, names, s)):
                    start_i -= 1          # the ramp after feed cut-in belongs to the first condition
            reactors = {}
            for r in spec["reactors"]:
                gas = level.get(f"gas_R{r}")
                liq = level.get(f"liq_R{r}") if have_liquid else None
                n2 = level.get(f"N2_R{r}")
                state = online(r, s)
                reactors[f"R{r}"] = {
                    "online": state,              # None: the export has no flow of this reactor
                    "gas_nlph": _round(gas / 1000, 0.001) if gas is not None else None,
                    "h2": _round(gas / 1000 / MOLAR_VOLUME * H2_MOLAR_MASS, 0.0001) if gas is not None else None,
                    "liquid": _round(liq, 0.001) if liq is not None else None,
                    "n2": _round(n2 / 1000, 0.01) if n2 is not None else None,
                }
            conditions.append({
                "block": block, "_first": first, "_last": last, "_start": start_i,
                "T": _round(level["T"], 0.5), "P": _round(level["P"], 0.1),
                "lines": len(s), "reactors": reactors,
                "first_line": times[first].strftime("%Y-%m-%d %H:%M:%S"),
                "last_line": times[last].strftime("%Y-%m-%d %H:%M:%S"),
            })
        for n, c in enumerate(conditions):
            c["start"] = times[c["_start"]].strftime("%Y-%m-%d %H:%M:%S")
            if n + 1 < len(conditions):
                nxt = conditions[n + 1]
                pause = max(((times[i + 1] - times[i]).total_seconds() / 3600, i) for i in range(c["_last"], nxt["_start"]))
                if pause[0] > GAP_H:
                    c["end"] = times[pause[1]].strftime("%Y-%m-%d %H:%M:%S")
                    c["note"] = (f"no operating data {times[pause[1]]:%d.%m %H:%M} → {times[pause[1] + 1]:%d.%m %H:%M}: "
                                 "end = the last line before the pause")
                    nxt["start"] = times[pause[1] + 1].strftime("%Y-%m-%d %H:%M:%S")
                    nxt["_start"] = pause[1] + 1
                else:
                    c["end"] = times[nxt["_start"]].strftime("%Y-%m-%d %H:%M:%S")
            else:
                c["end"] = ""            # still running (the data ends inside it)
        for c in conditions:
            for key in ("_first", "_last", "_start"):
                c.pop(key, None)
        result["blocks"][block] = conditions
    return result


def infer_from_source(source):
    """Conditions of a .txt export, a folder of exports or a ';' list (merged first, as on the Online page)."""
    merged = merge(source)
    out = infer_conditions(merged["rows"])
    out["files"] = [f["file"] for f in merged["report"]["files"] if not f.get("skipped")]
    return out
