"""Isomerization reference values and formulas (6.13.0) — the ONE place to change them.

Source: the team's isomerization workbook (Rheinland catalyst screening, Sep 2026), sheets "Reactor1" … "Reactor8".
Every per-sample value of the Yield table and the naphtha balance of the Base table follows those sheets:

  sheet row                          dashboard
  28  Carbon_Naphtha (Rx effluent)   carbon_naphtha = Σ CARBON_FRACTION[c] · wt_c          (DHA wt% of the sample)
  30  H2 (Rx effluent), g/h          h2_out        = N2 / (N2%/100) · H2%/100 · MOLAR_VOLUME · 2
  31  Naphtha (Rx effluent), g/h     naphtha_out   = N2 / (N2%/100) · naphtha%/100 · MOLAR_VOLUME · MW_DHA
  32  Naphtha (Feed Rate), g/h       naphtha_feed  = naphtha_out · carbon_naphtha / C_feed
  33  Naphtha/H2 (Rx effluent)       naphtha_h2    = naphtha% · MW_DHA / (H2% · 2)
  58-76  component wof%              wof_c         = wt_c · naphtha_out / naphtha_feed  ( = wt_c · C_feed / carbon_naphtha )
  77  Total wof%                     total         = Σ wof_c
  79  Gas (C1-C4)                    gas           = Σ wof over GAS_COMPONENTS
  80  C5+                            c5            = total − gas
  81  H2 consumption                 h2_consumption= total − 100
  84-86  n-Cx conversion             100 · (feed_nCx − wof_nCx) / feed_nCx
  88-100 selectivities               100 · wof_i / (feed_nCx − wof_nCx)   (CONVERSIONS / SELECTIVITIES below)
  104 H2 flow (Rx inlet), g/h        h2_in         = h2_out + naphtha_feed · h2_consumption / 100
  20  LHSV, 1/h                      lhsv          = naphtha_feed / feed density / catalyst volume
  21  H2/Naphtha, mol                h2_naphtha    = (h2_in / 2) / (naphtha_feed / feed MW)

N2 = N2 dilution flow (NLPH) of the line (export tag 10i1FIC0r / 10i2FIC0r ÷ 1000), H2% / N2% = ESTD_H2 / ESTD_N2 of the
GC line (the sheet uses ESTD, not the area calibration), naphtha% = 100 − H2% − N2%, MW_DHA = the sample's DHA molecular
weight, C_feed / feed MW / density = Run Plan Feed, catalyst volume = Run Plan Plan "Catalyst volume" of the reactor.
"""

MOLAR_VOLUME = 0.0416          # mol per NL (the sheets' 0.0416)

# Carbon mass fraction of each reported component (sheet column C, rows 37-55). The carbon-range groups of the Offline
# Table-2 take the factor of the sheet's matching "Unidentified" row: everything lighter than C6 that is not reported by
# name is the sheet's "Unidentified(<C3)" (factor 0.8).
CARBON_FRACTION = {
    "Propane": 0.8182, "i-Butane": 0.8266, "n-Butane": 0.8266, "i-Pentane": 0.8324, "n-Pentane": 0.8324,
    "2,2-Dimethylbutane": 0.8354, "2,3-Dimethylbutane": 0.8354, "2-Methylpentane": 0.8354, "3-Methylpentane": 0.8354,
    "n-Hexane": 0.8354, "Methylcyclopentane": 0.8555, "2-Methylhexane": 0.8384, "3-Methylhexane": 0.8384,
    "n-Heptane": 0.8384, "n-Octane": 0.8409,
    "C3 & Below": 0.8, "C3-C4": 0.8, "C4-C5": 0.8, "C5-C6": 0.8,          # sheet "Unidentified(<C3)"
    "C6-C7": 0.8369, "C7-C8": 0.8397, "C8+": 0.8409,                        # sheet "Unidentified(C6-C7)", (C7-C8), (C8+)
}

# Gas (C1-C4) = Propane + i-Butane + n-Butane + Unidentified(<C3)  (sheet row 79)
GAS_COMPONENTS = ["C3 & Below", "C3-C4", "Propane", "i-Butane", "n-Butane", "C4-C5", "C5-C6"]

# Conversion of each feed n-paraffin (sheet rows 84-86): column name -> (component, Run Plan feed component)
CONVERSIONS = {
    "n-C6 conversion": "n-Hexane",
    "n-C7 conversion": "n-Heptane",
    "n-C8 conversion": "n-Octane",
}

# Selectivities (sheet rows 88-100): column -> (product components, converted n-paraffin). A total column sums its parts.
SELECTIVITIES = {
    "2,2-Dimethylbutane selectivity": (["2,2-Dimethylbutane"], "n-Hexane"),
    "2,3-Dimethylbutane selectivity": (["2,3-Dimethylbutane"], "n-Hexane"),
    "2-Methylpentane selectivity": (["2-Methylpentane"], "n-Hexane"),
    "3-Methylpentane selectivity": (["3-Methylpentane"], "n-Hexane"),
    "i-C6 selectivity": (["2,2-Dimethylbutane", "2,3-Dimethylbutane", "2-Methylpentane", "3-Methylpentane"], "n-Hexane"),
    "2-Methylhexane selectivity": (["2-Methylhexane"], "n-Heptane"),
    "3-Methylhexane selectivity": (["3-Methylhexane"], "n-Heptane"),
    "C6-C7 selectivity": (["C6-C7"], "n-Heptane"),
    "i-C7 selectivity": (["2-Methylhexane", "3-Methylhexane", "C6-C7"], "n-Heptane"),
    "i-C8 selectivity": (["C7-C8"], "n-Octane"),
}

# Per-sample columns added after Total / Gas / C5+ / H2_Consumption (in this order)
SAMPLE_COLUMNS = ["Carbon_naphtha [wt%]", "Naphtha_out/Naphtha_in", *CONVERSIONS, *SELECTIVITIES,
                  "H2_out [g/h]", "Naphtha_out [g/h]", "Naphtha_in [g/h]", "H2_in [g/h]", "LHSV [1/h]",
                  "H2/Naphtha (Rx inlet, mol)"]


def _num(value):
    try:
        number = float(str(value).strip())
    except (TypeError, ValueError):
        return None
    return number if number == number and number not in (float("inf"), float("-inf")) else None


def _key(text):
    return "".join(ch for ch in str(text or "").lower() if ch.isalnum())


def feed_from_run_plan(run_plan):
    """{carbon, mw, density, components {name: wt%}, catalyst_volume {R1: ml}} from the saved Run Plan payload
    (runPlanDashboardState: feedRows, feedTables, planData)."""
    run_plan = run_plan or {}
    rows = run_plan.get("feedRows") or []
    props = {}
    for row in ((run_plan.get("feedTables") or {}).get("properties") or {}).get("rows") or []:
        props.setdefault(_key(row.get("label")), row.get("value"))
    for row in rows:
        props.setdefault(_key(row.get("component")), row.get("value"))
    density = next((v for k, v in props.items() if k.startswith("density")), None)
    components = {}
    liquid = ((run_plan.get("feedTables") or {}).get("liquid") or {}).get("rows") or []
    for row in liquid:
        if _num(row.get("weight")) is not None:
            components[row.get("component")] = _num(row.get("weight"))
    for row in rows:
        if row.get("group") not in ("Property", None, "") and _num(row.get("value")) is not None:
            components.setdefault(row.get("component"), _num(row.get("value")))
    volume = next((r for r in ((run_plan.get("planData") or {}).get("rows") or [])
                   if _key(r.get("parameter")) == "catalystvolume"), {})
    return {
        "carbon": _num(props.get("carbon")), "mw": _num(props.get("molecularweight")), "density": _num(density),
        "components": components,
        "catalyst_volume": {f"R{n}": _num(volume.get(f"r{n}")) for n in range(1, 9)},
    }


def feed_component(feed, name):
    target = _key(name)
    for component, value in ((feed or {}).get("components") or {}).items():
        if _key(component) == target:
            return value
    return None
