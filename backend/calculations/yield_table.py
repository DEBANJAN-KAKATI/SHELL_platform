from bisect import bisect_left, bisect_right
from datetime import datetime
from numbers import Number

from backend.calculations.component_category import (
    GAS_COLUMNS,
    INDUSTRIAL_COLUMNS,
)
from backend.calculations.isomerization_reference import (
    CARBON_FRACTION,
    CONVERSIONS,
    GAS_COMPONENTS,
    MOLAR_VOLUME,
    SAMPLE_COLUMNS,
    SELECTIVITIES,
    feed_component,
    feed_from_run_plan,
)


DATE_HOUR_TOLERANCE_HOURS = 1
CALCULATED_COLUMNS = ["Gas", "C5+", "H2_Consumption"]
YIELD_TOTAL_COLUMN = "Total"


def _is_valid_number(value):
    if value is None or isinstance(value, bool):
        return False
    if isinstance(value, Number):
        return value == value and value not in (float("inf"), float("-inf"))
    try:
        number = float(str(value).strip())
    except (TypeError, ValueError):
        return False
    return number == number and number not in (float("inf"), float("-inf"))


def _normalize_reactor(val):
    if val is None:
        return ""
    s = str(val).strip()
    if not s or s in ("0", "0.0", "None", "nan"):
        return ""
    if s.upper().startswith("R"):
        sub = s[1:].strip()
        if sub in ("1", "2", "3", "4", "5", "6", "7", "8"):
            return "R" + sub
        return s.upper()
    if s in ("1", "2", "3", "4", "5", "6", "7", "8"):
        return f"R{s}"
    try:
        f = float(s)
        if f.is_integer() and 1 <= int(f) <= 8:
            return f"R{int(f)}"
    except ValueError:
        pass
    return s


def _output_columns(carbon_rows, carbon_columns=None):
    columns = list(carbon_columns or [])
    if not columns and carbon_rows:
        columns = list(carbon_rows[0].keys())
    try:
        start = columns.index("DateTime")
    except ValueError:
        return []
    base_cols = [
        col
        for col in columns[start:]
        if col not in CALCULATED_COLUMNS
        and col != YIELD_TOTAL_COLUMN
        and col not in ("TOS(h)", "Reactor", "Active Reactor", "Sampled_reactor")
    ]
    if "DateTime" in base_cols:
        dt_idx = base_cols.index("DateTime")
        base_cols.insert(dt_idx + 1, "TOS(h)")
        base_cols.insert(dt_idx + 2, "Reactor")
    else:
        base_cols.insert(0, "Reactor")
        base_cols.insert(0, "TOS(h)")
    if _is_industrial(base_cols):
        # Total follows the last grouping column (C8+)
        end_idx = max(
            idx for idx, col in enumerate(base_cols) if col in INDUSTRIAL_COLUMNS
        )
    else:
        end_idx = next(
            (
                idx
                for idx, col in enumerate(base_cols)
                if col.strip().lower() in ("n-octane", "noctane", "n_octane", "octane")
            ),
            None,
        )
    base_cols.insert(
        end_idx + 1 if end_idx is not None else len(base_cols), YIELD_TOTAL_COLUMN
    )
    return base_cols + CALCULATED_COLUMNS + SAMPLE_COLUMNS


def _is_industrial(columns):
    """True for Table-2 rows in the industrial format (C8+ exists only there)."""
    return "C8+" in columns


def _parse_datetime(value):
    if value is None or str(value).strip() == "":
        return None
    text = str(value).strip().replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(text.replace(" ", "T"))
    except ValueError:
        for pattern in (
            "%d-%m-%Y %H:%M:%S",
            "%d-%m-%Y %H:%M",
            "%d/%m/%Y %H:%M:%S",
            "%d/%m/%Y %H:%M",
            "%d.%m.%Y %H:%M:%S",
            "%d.%m.%Y %H:%M",
            "%Y-%m-%d %H:%M:%S",
            "%Y-%m-%d %H:%M",
        ):
            try:
                return datetime.strptime(str(value).strip(), pattern)
            except ValueError:
                continue
    return None


def _find_gas_columns(columns):
    if _is_industrial(columns):
        return [col for col in columns if col in GAS_COLUMNS]
    target_names = {"c3 & below", "propane", "i-butane", "isobutane", "n-butane"}
    return [col for col in columns if col.strip().lower() in target_names]


def _find_c3_to_noctane_columns(columns, numeric_columns):
    if _is_industrial(columns):
        return [col for col in columns if col in INDUSTRIAL_COLUMNS and col in numeric_columns]

    # Older saved runs: C3 & Below .. n-Octane
    start_idx = None
    end_idx = None
    for idx, col in enumerate(columns):
        cl = col.strip().lower()
        if start_idx is None and cl == "c3 & below":
            start_idx = idx
        if cl in ("n-octane", "noctane", "n_octane", "octane"):
            end_idx = idx

    # If "c3 & below" not found by name, start from first numeric column
    if start_idx is None:
        for idx, col in enumerate(columns):
            if col in numeric_columns:
                start_idx = idx
                break

    if start_idx is None:
        return []

    if end_idx is not None and end_idx >= start_idx:
        candidate_cols = columns[start_idx : end_idx + 1]
    else:
        candidate_cols = columns[start_idx:]

    return [c for c in candidate_cols if c in numeric_columns]


def calculate_yield_table(carbon_rows, base_rows, carbon_columns=None, run_plan=None, properties_rows=None):
    """Yield table (wof%) of the DHA samples as the isomerization workbook's Reactor sheets (6.13.0, see
    backend/calculations/isomerization_reference.py): wof_c = wt_c · C_feed / Carbon_naphtha, Gas, C5+, H2 consumption,
    conversions, selectivities; with the sample's GC line (Base table, ±1 h, same reactor first) also the naphtha
    balance (H2 / naphtha out, naphtha feed, H2 inlet, LHSV, H2/Naphtha), returned as `base_updates` for that line.

    run_plan: the saved Run Plan payload (feedRows, feedTables, planData); properties_rows: Offline Table-3 rows
    (Molecular Weight of each sample, matched by UID, else DateTime)."""
    feed = feed_from_run_plan(run_plan)
    properties = _properties_index(properties_rows)
    base_updates = []
    carbon_rows = sorted(
        carbon_rows or [],
        key=lambda row: (
            parsed.timestamp()
            if (parsed := _parse_datetime(row.get("DateTime")))
            else float("inf")
        ),
    )
    base_rows = list(base_rows or [])
    columns = _output_columns(carbon_rows, carbon_columns)
    if not columns:
        return {"columns": [], "rows": [], "record_count": 0}

    base_timeline = []
    for base_row in base_rows:
        date_time = base_row.get("DateTime", base_row.get("Date/Time", ""))
        parsed = _parse_datetime(date_time)
        if parsed is not None:
            base_timeline.append((parsed.timestamp(), base_row))
    base_timeline.sort(key=lambda entry: entry[0])
    base_times = [timestamp for timestamp, row in base_timeline]
    tolerance_seconds = DATE_HOUR_TOLERANCE_HOURS * 3600

    numeric_columns = [
        column
        for column in columns
        if column
        not in (
            "DateTime",
            "TOS(h)",
            "Component",
            "Active Reactor",
            "Reactor",
            "Sampled_reactor",
            YIELD_TOTAL_COLUMN,
            *CALCULATED_COLUMNS,
            *SAMPLE_COLUMNS,
        )
    ]
    gas_cols = _find_gas_columns(numeric_columns)
    range_cols = _find_c3_to_noctane_columns(columns, numeric_columns)

    result_rows = []
    for carbon_row in carbon_rows:
        result = {column: carbon_row.get(column, "") for column in columns}
        date_time = carbon_row.get("DateTime", "")
        parsed = _parse_datetime(date_time)
        reactor_val = _normalize_reactor(
            carbon_row.get("Reactor")
            or carbon_row.get("Active Reactor")
            or carbon_row.get("Sampled_reactor")
        )
        matching = []
        if parsed is not None:
            timestamp = parsed.timestamp()
            start = bisect_left(base_times, timestamp - tolerance_seconds)
            end = bisect_right(base_times, timestamp + tolerance_seconds)
            candidates = base_timeline[start:end]
            source_reactors = {
                _normalize_reactor(value)
                for value in reactor_val.split(",")
                if value.strip()
            }

            def candidate_rank(entry):
                base_time, base_row = entry
                base_reactor = (
                    base_row.get("Reactor")
                    or base_row.get("Active Reactor")
                    or base_row.get("Sampled_reactor")
                    or ""
                )
                base_reactors = {
                    _normalize_reactor(value)
                    for value in str(base_reactor).split(",")
                    if value.strip()
                }
                return (
                    bool(source_reactors) and source_reactors.isdisjoint(base_reactors),
                    abs(base_time - timestamp),
                    base_time,
                )

            matching = [
                row for base_time, row in sorted(candidates, key=candidate_rank)
            ]
        if reactor_val:
            result["Reactor"] = reactor_val
        elif matching:
            b_reactor = _normalize_reactor(
                matching[0].get("Reactor")
                or matching[0].get("Active Reactor")
                or matching[0].get("Sampled_reactor")
            )
            result["Reactor"] = b_reactor or ""
        else:
            result["Reactor"] = ""

        base_row = matching[0] if matching else None
        sample = _sample_values(carbon_row, numeric_columns, feed, properties, base_row, result.get("Reactor", ""))
        for column in numeric_columns:
            result[column] = sample["wof"].get(column, "")
        for column in (YIELD_TOTAL_COLUMN, *CALCULATED_COLUMNS, *SAMPLE_COLUMNS):
            result[column] = sample["values"].get(column, "")
        result["_row_error"] = sample["error"]
        if base_row is not None and sample["base"]:
            base_updates.append({"DateTime": base_row.get("DateTime", base_row.get("Date/Time", "")),
                                 "Reactor": base_row.get("Reactor", base_row.get("Sampled_reactor", "")), **sample["base"]})
        result_rows.append(result)

    # Calculate cumulative TOS(h): starts with zero, then (n+1)dateTime - nth DateTime + nth TOS(h)
    cumulative_tos = 0.0
    prev_dt = None
    for idx, row in enumerate(result_rows):
        dt_val = row.get("DateTime")
        curr_dt = _parse_datetime(dt_val)
        if idx == 0:
            row["TOS(h)"] = 0.0
            prev_dt = curr_dt
        else:
            if curr_dt is not None and prev_dt is not None:
                diff_hours = (curr_dt - prev_dt).total_seconds() / 3600.0
                cumulative_tos += diff_hours
                row["TOS(h)"] = round(cumulative_tos, 2)
                prev_dt = curr_dt
            elif curr_dt is not None and prev_dt is None:
                row["TOS(h)"] = round(cumulative_tos, 2)
                prev_dt = curr_dt
            else:
                row["TOS(h)"] = None

    return {"columns": columns, "rows": result_rows, "record_count": len(result_rows), "base_updates": base_updates,
            "feed": {"carbon": feed["carbon"], "mw": feed["mw"], "density": feed["density"],
                     **{name: feed_component(feed, name) for name in CONVERSIONS.values()}}}


# ---------------------------------------------------------------- per-sample values (6.13.0)
def _properties_index(rows):
    index = {}
    for row in rows or []:
        for key in (str(row.get("UID") or "").strip(), str(row.get("DateTime") or "").strip()):
            if key:
                index.setdefault(key, row)
    return index


def _f(value):
    return float(value) if _is_valid_number(value) else None


def _sample_values(carbon_row, components, feed, properties, base_row, reactor):
    """wof of every component, the calculated columns and the naphtha balance of one DHA sample."""
    error_text = lambda text: f"ERROR: {text}"
    wt, bad = {}, []
    for column in components:
        value = carbon_row.get(column, "")
        if value in (None, ""):
            continue
        if _is_valid_number(value):
            wt[column] = float(value)
        else:
            bad.append(column)
    out = {"wof": {}, "values": {}, "base": {}, "error": ""}
    if not wt and not bad:
        return out
    missing = [c for c in wt if c not in CARBON_FRACTION]
    c_feed = feed.get("carbon")
    if bad:
        reason = error_text("Invalid source value")
    elif missing:
        reason = error_text(f"no carbon fraction for {', '.join(missing)} (isomerization_reference.CARBON_FRACTION)")
    elif not c_feed:
        reason = error_text("feed Carbon wt% missing in the Run Plan (Feed)")
    else:
        reason = ""
    carbon = sum(CARBON_FRACTION[c] * v for c, v in wt.items()) if not missing else None
    if not reason and not carbon:
        reason = error_text("carbon of the sample is 0")
    if reason:
        for column in list(wt) + bad:
            out["wof"][column] = reason
        for column in (YIELD_TOTAL_COLUMN, *CALCULATED_COLUMNS, *SAMPLE_COLUMNS):
            out["values"][column] = reason
        if carbon:
            out["values"]["Carbon_naphtha [wt%]"] = carbon
        out["error"] = reason
        return out

    ratio = c_feed / carbon                                   # naphtha_out / naphtha_feed (sheet rows 31 / 32)
    wof = {c: v * ratio for c, v in wt.items()}
    out["wof"] = wof
    total = sum(wof.values())
    gas = sum(wof.get(c, 0.0) for c in GAS_COMPONENTS)
    v = out["values"]
    v.update({YIELD_TOTAL_COLUMN: total, "Gas": gas, "C5+": total - gas, "H2_Consumption": total - 100.0,
              "Carbon_naphtha [wt%]": carbon, "Naphtha_out/Naphtha_in": ratio})
    for column, name in CONVERSIONS.items():
        fed = feed_component(feed, name)
        v[column] = 100.0 * (fed - wof.get(name, 0.0)) / fed if fed else ""
    for column, (parts, converted) in SELECTIVITIES.items():
        fed = feed_component(feed, converted)
        consumed = fed - wof.get(converted, 0.0) if fed else None
        v[column] = 100.0 * sum(wof.get(p, 0.0) for p in parts) / consumed if consumed else ""

    # Naphtha balance of the sample's GC line (sheet rows 20-33, 104)
    if base_row is None:
        no_line = error_text("no GC line within ±1 h (Base table)")
        for column in ("H2_out [g/h]", "Naphtha_out [g/h]", "Naphtha_in [g/h]", "H2_in [g/h]", "LHSV [1/h]",
                       "H2/Naphtha (Rx inlet, mol)"):
            v[column] = no_line
        return out
    n2, h2v, n2v = _f(base_row.get("N2[SLPH]")), _f(base_row.get("ESTD_H2")), _f(base_row.get("ESTD_N2"))
    prop = properties.get(str(carbon_row.get("UID") or "").strip()) or properties.get(str(carbon_row.get("DateTime") or "").strip()) or {}
    mw = _f(prop.get("Molecular Weight"))
    if None in (n2, h2v, n2v) or not n2v:
        reason = error_text("N2 flow or ESTD_H2 / ESTD_N2 missing on the GC line")
        for column in ("H2_out [g/h]", "Naphtha_out [g/h]", "Naphtha_in [g/h]", "H2_in [g/h]", "LHSV [1/h]",
                       "H2/Naphtha (Rx inlet, mol)"):
            v[column] = reason
        return out
    naphtha_pct = 100.0 - h2v - n2v
    total_flow = n2 / (n2v / 100.0)
    h2_out = total_flow * h2v / 100.0 * MOLAR_VOLUME * 2.0
    v["H2_out [g/h]"] = h2_out
    if naphtha_pct <= 0:
        # e.g. a bypass / H2-rich injection read as a reactor line: the workbook leaves such a column blank
        reason = error_text(f"no naphtha on the GC line (H2 + N2 = {h2v + n2v:.2f} vol%)")
        for column in ("Naphtha_out [g/h]", "Naphtha_in [g/h]", "H2_in [g/h]", "LHSV [1/h]", "H2/Naphtha (Rx inlet, mol)"):
            v[column] = reason
        return out
    if mw is None:
        reason = error_text("no Molecular Weight for this DHA sample (Offline Table-3)")
        for column in ("Naphtha_out [g/h]", "Naphtha_in [g/h]", "H2_in [g/h]", "LHSV [1/h]", "H2/Naphtha (Rx inlet, mol)"):
            v[column] = reason
        return out
    naphtha_out = total_flow * naphtha_pct / 100.0 * MOLAR_VOLUME * mw
    naphtha_feed = naphtha_out / ratio                       # = naphtha_out · carbon_naphtha / C_feed
    h2_in = h2_out + naphtha_feed * (total - 100.0) / 100.0
    v.update({"Naphtha_out [g/h]": naphtha_out, "Naphtha_in [g/h]": naphtha_feed, "H2_in [g/h]": h2_in})
    volume = (feed.get("catalyst_volume") or {}).get(_normalize_reactor(reactor) or "")
    density = feed.get("density")
    v["LHSV [1/h]"] = (naphtha_feed / density / volume if density and volume
                       else error_text("feed density or catalyst volume of the reactor missing in the Run Plan"))
    v["H2/Naphtha (Rx inlet, mol)"] = ((h2_in / 2.0) / (naphtha_feed / feed["mw"]) if feed.get("mw") and naphtha_feed
                                       else error_text("feed Molecular Weight missing in the Run Plan"))
    out["base"] = {"Naphtha_out": naphtha_out, "Carbon_out": naphtha_out * carbon / 100.0, "Naphtha_in": naphtha_feed,
                   "Naphtha/H2": naphtha_pct * mw / (h2v * 2.0) if h2v else None, "MW_DHA": mw, "Carbon_naphtha": carbon}
    return out
