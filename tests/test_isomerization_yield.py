"""6.13.0: Isomerization yield table = the isomerization workbook's Reactor sheets (Rheinland, Sep 2026).

tests/fixtures/isomerization/rheinland_reactor_sheets.json holds, for all 66 sample columns of the sheets Reactor1-8, the
inputs (DHA wt% of the 19 components, DHA molecular weight, ESTD H2 / N2, N2 dilution flow) and the sheet's results.
Every sample goes through backend.calculations.yield_table.calculate_yield_table exactly as the Calculation page sends it.
"""
import json
from pathlib import Path

import pytest

from backend.calculations.yield_table import calculate_yield_table

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "isomerization" / "rheinland_reactor_sheets.json").read_text())
FEED = FIXTURE["feed"]
RUN_PLAN = {
    "feedRows": [{"component": "Carbon", "group": "Property", "value": FEED["carbon"]},
                 {"component": "Hydrogen", "group": "Property", "value": 100 - FEED["carbon"]},
                 {"component": "Molecular Weight", "group": "Property", "value": FEED["mw"]},
                 {"component": "Density @ 15 °C", "group": "Property", "value": FEED["density"]},
                 {"component": "n-Hexane", "group": "n-P", "value": FEED["n-Hexane"]},
                 {"component": "n-Heptane", "group": "n-P", "value": FEED["n-Heptane"]},
                 {"component": "n-Octane", "group": "n-P", "value": FEED["n-Octane"]}],
    "planData": {"rows": [{"parameter": "Catalyst volume", **{f"r{n}": FIXTURE["catalyst_volume_ml"] for n in range(1, 9)}}]},
}
COLUMNS = ["File Name", "UID", "DateTime", "Active Reactor", *FIXTURE["samples"][0]["wt"].keys()]


def run(samples):
    carbon_rows = [{"UID": f"S{i}", "DateTime": s["datetime"], "Active Reactor": s["reactor"],
                    **{c: v for c, v in s["wt"].items()}, "C3-C4": 0, "C4-C5": 0, "C5-C6": 0} for i, s in enumerate(samples)]
    base_rows = [{"DateTime": s["datetime"], "Reactor": s["reactor"], "N2[SLPH]": s["n2_flow"],
                  "ESTD_H2": s["h2"], "ESTD_N2": s["n2"]} for s in samples]
    properties = [{"UID": f"S{i}", "Molecular Weight": s["mw"]} for i, s in enumerate(samples)]
    return calculate_yield_table(carbon_rows, base_rows, COLUMNS + ["C3-C4", "C4-C5", "C5-C6"], RUN_PLAN, properties)


@pytest.fixture(scope="module")
def result():
    return run(FIXTURE["samples"])


KEYS = {"Total": "wof_total", "Gas": "gas", "C5+": "c5", "H2_Consumption": "h2_cons", "n-C6 conversion": "conv_c6",
        "n-C7 conversion": "conv_c7", "n-C8 conversion": "conv_c8", "2,2-Dimethylbutane selectivity": "sel_22dmb",
        "i-C6 selectivity": "sel_ic6", "2-Methylhexane selectivity": "sel_2mh", "C6-C7 selectivity": "sel_c6c7",
        "i-C7 selectivity": "sel_ic7", "i-C8 selectivity": "sel_ic8", "Carbon_naphtha [wt%]": "carbon",
        "H2_out [g/h]": "h2_out", "Naphtha_out [g/h]": "naphtha_out", "Naphtha_in [g/h]": "naphtha_feed",
        "H2_in [g/h]": "h2_in", "LHSV [1/h]": "lhsv", "H2/Naphtha (Rx inlet, mol)": "h2_naphtha"}


def test_every_sheet_value_of_all_66_samples(result):
    rows = {(r["DateTime"], r["Reactor"]): r for r in result["rows"]}
    first = {}
    for sample in FIXTURE["samples"]:
        first.setdefault(sample["reactor"], sample["datetime"])
    checked = 0
    for sample in FIXTURE["samples"]:
        row = rows[(sample["datetime"], sample["reactor"])]
        # Workbook exception (not copied, as in the Reforming sheets): the first column of every Reactor sheet uses
        # 273/293/22.4 = 0.041595 mol/NL instead of 0.0416 for the H2 / naphtha flows (0.012 %)
        rel = 1.3e-4 if sample["datetime"] == first[sample["reactor"]] else 1e-9
        if sample["h2"] + sample["n2"] >= 100:
            # a line with no naphtha (H2 + N2 >= 100 vol%): the sheet leaves its yields blank and shows negative flows;
            # the dashboard names the reason in the naphtha balance cells
            assert row["Naphtha_out [g/h]"].startswith("ERROR: no naphtha on the GC line")
            continue
        for column, key in KEYS.items():
            expected = sample["expected"][key]
            if sample["reactor"] == "R8" and key == "sel_ic6":
                continue     # workbook error: Reactor8 rows 89-91 divide by rows 47-49 instead of n-Hexane (row 46)
            if rel > 1e-9 and key in ("h2_in", "h2_naphtha"):
                continue     # the first column has no H2 consumption (yield rows blank), so its H2 inlet = H2 out
            if key == "conv_c6" and isinstance(expected, (int, float)):
                # Workbook error (row 84): =100*(H32*$C$8-H31*H67)/($C$8*H32) multiplies naphtha out by the n-hexane
                # wof% (row 67) instead of its wt% (row 46, as rows 85 / 86 do for n-C7 / n-C8), so the out/feed ratio
                # is applied twice. The dashboard uses the consistent formula; the sheet value is exactly the other one.
                ratio = row["Naphtha_out/Naphtha_in"]
                fed = FEED["n-Hexane"]
                assert expected == pytest.approx(100 * (1 - ratio * row["n-Hexane"] / fed), rel=1e-9)
                assert row[column] == pytest.approx(100 * (fed - row["n-Hexane"]) / fed, rel=1e-12)
                checked += 1
                continue
            if isinstance(expected, (int, float)):
                assert row[column] == pytest.approx(expected, rel=rel, abs=1e-9), (sample["reactor"], sample["datetime"], column)
                checked += 1
        for component, expected in sample["expected"]["wof"].items():
            assert row[component] == pytest.approx(expected, rel=1e-9, abs=1e-12), (sample["datetime"], component)
            checked += 1
    assert checked > 2000


def test_naphtha_balance_goes_back_to_the_base_line(result):
    updates = {(u["DateTime"], u["Reactor"]): u for u in result["base_updates"]}
    sample = FIXTURE["samples"][10]
    update = updates[(sample["datetime"], sample["reactor"])]
    assert update["Naphtha_in"] == pytest.approx(sample["expected"]["naphtha_feed"], rel=1e-12)
    assert update["Naphtha/H2"] == pytest.approx(sample["expected"]["naphtha_h2"], rel=1e-12)
    assert update["Carbon_out"] == pytest.approx(sample["expected"]["naphtha_out"] * sample["expected"]["carbon"] / 100, rel=1e-12)
    # the identity of the old Base table (Naphtha_in = Naphtha_out) is gone: here ~0.1 % of H2 is consumed
    assert update["Naphtha_in"] != pytest.approx(update["Naphtha_out"], rel=1e-6)


def test_missing_inputs_are_explicit_errors():
    sample = dict(FIXTURE["samples"][0])
    out = calculate_yield_table(
        [{"UID": "S", "DateTime": sample["datetime"], **sample["wt"]}], [], COLUMNS, {"feedRows": []}, [])
    row = out["rows"][0]
    assert row["n-Hexane"].startswith("ERROR: feed Carbon")
    ok = run([sample])["rows"][0]
    out = calculate_yield_table([{"UID": "S", "DateTime": sample["datetime"], **sample["wt"], "C3-C4": 0, "C4-C5": 0, "C5-C6": 0}],
                                [], COLUMNS + ["C3-C4", "C4-C5", "C5-C6"], RUN_PLAN, [])
    row = out["rows"][0]
    assert row["n-Hexane"] == pytest.approx(ok["n-Hexane"])                    # wof needs no GC line
    assert row["LHSV [1/h]"].startswith("ERROR: no GC line")
