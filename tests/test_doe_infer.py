"""6.14.0: DOE conditions read from the operating data (backend/services/doe_infer.py).

Synthetic exports with the tags of the rig (both blocks, one line every 2 h) reproduce what the run-19 exports show:
a ramp after the feed cut-in, set-point steps of 1.5-7 °C, a locale-damaged pressure (699.8 for 6.998) and liquid flow
(200.1 for 2.001), the noise of a reactor that is never fed, a single odd line and a pause of the data; plus the R08
General_MB export of the repository (no liquid flow tags).
"""
from datetime import datetime, timedelta
from pathlib import Path

import pytest

from backend.services.doe_infer import _rescale, infer_conditions, infer_from_source

FIXTURE = Path(__file__).parent / "fixtures" / "online" / "Result_R08-Ci-S4-27-Oct-24_1_3.txt"
T0 = datetime(2026, 11, 18, 8, 0, 0)


def line(hours, t1, t2, liquid2=1.8, liquid6=1.8, p1="7.00521", noise5=0.0):
    when = T0 + timedelta(hours=hours)
    row = {"Date/Time": when.strftime("%d.%m.%Y %H:%M:%S"), "GC Date/Time": (when + timedelta(minutes=100)).strftime("%d.%m.%Y %H:%M:%S"),
           "Sampled_reactor": "0", "10i1TIC02": str(t1), "10i2TIC02": str(t2), "10i1PIC01": p1, "10i2PIC01": "6.9981"}
    for r in range(1, 9):
        row[f"01i14FIC0{r}"] = "800.5" if r in (2, 6) else "0"
        row[f"02i2FIC0{r}"] = str(liquid2 if r == 2 else liquid6 if r == 6 else (noise5 if r == 5 else -0.03))
    for k in range(1, 5):
        row[f"10i1FIC0{k}"] = "3500.2" if k == 2 else "0"
        row[f"10i2FIC0{k}"] = "3000.1" if k == 2 else "0"
    return row


def run19_like():
    rows = [line(h, 400, 400, liquid2=0, liquid6=0) for h in (0, 2, 4)]               # pre-run, no feed
    rows += [line(6, 420, 420, liquid2="200.112", liquid6=2.0)]                         # feed cut-in, ramp, damaged liquid
    rows += [line(8, 470, 470, liquid2=2.0, liquid6=2.0)]
    rows += [line(h, 490, 490, liquid2=2.0, liquid6=2.0) for h in (10, 12, 14, 16)]
    rows += [line(18, 490, 490, liquid2=2.0, liquid6=2.0, p1="699.797")]               # damaged pressure
    rows += [line(h, 497, 494, noise5=(0.6 if h == 24 else -0.7 if h == 26 else 0.1)) for h in (20, 22, 24, 26, 28)]
    rows += [line(30, 520, 494)]                                                        # one odd line, back next line
    rows += [line(h, 497, 494) for h in (32, 34)]
    rows += [line(h, 498.5, 497) for h in (36, 38, 40)]                                 # 1.5 °C step on Block-1
    rows += [line(h, 490, 490) for h in (100, 102, 104)]                                # after a 60 h pause
    return rows


@pytest.fixture(scope="module")
def result():
    return infer_conditions(run19_like())


def summary(conditions):
    return [(c["start"][5:16], c["end"][5:16], c["T"], c["P"]) for c in conditions]


def test_conditions_of_block_1(result):
    assert summary(result["blocks"]["Block-1"]) == [
        ("11-18 14:00", "11-19 04:00", 490.0, 7.0),        # starts at the first fed line (cut-in ramp belongs to it)
        ("11-19 04:00", "11-19 20:00", 497.0, 7.0),        # the 520 °C blip is not a condition
        ("11-19 20:00", "11-20 00:00", 498.5, 7.0),        # 1.5 °C step; ends before the pause
        ("11-22 12:00", "", 490.0, 7.0),                   # after the pause, still running
    ]
    assert result["blocks"]["Block-1"][2]["note"].startswith("no operating data 20.11 00:00 → 22.11 12:00")


def test_values_flows_and_online_reactors(result):
    first, second = result["blocks"]["Block-1"][:2]
    r2 = first["reactors"]["R2"]
    assert r2["online"] is True and r2["liquid"] == pytest.approx(2.0) and r2["n2"] == pytest.approx(3.5)
    assert r2["h2"] == pytest.approx(0.8005 / 24.0410256410256 * 2, abs=1e-4)
    assert first["reactors"]["R1"]["online"] is False and second["reactors"]["R2"]["liquid"] == pytest.approx(1.8)
    # Block-2: R5's sensor noise (-0.7 … 0.6 g/h) neither splits a condition nor makes R5 online
    block2 = result["blocks"]["Block-2"]
    assert [c["T"] for c in block2] == [490.0, 494.0, 497.0, 490.0]
    assert all(c["reactors"]["R5"]["online"] is False for c in block2)
    assert all(c["reactors"]["R6"]["online"] is True for c in block2)


def test_damaged_values_are_scaled_back():
    assert _rescale([7.0, 7.01, 699.797, 6.99]) == pytest.approx([7.0, 7.01, 6.99797, 6.99])
    assert _rescale([2.0, 1.8, 200.112, 19.992, 1.8]) == pytest.approx([2.0, 1.8, 2.00112, 1.9992, 1.8])
    assert _rescale([490, 491, 497]) == [490, 491, 497]


def test_r08_export_without_liquid_flows():
    out = infer_from_source(str(FIXTURE))
    assert out["has_liquid"] is False and out["lines"] == 168
    block1 = out["blocks"]["Block-1"]
    assert [(c["T"], c["P"], c["end"] == "") for c in block1] == [(200.0, 5.0, False), (250.0, 5.0, True)]
    assert block1[1]["start"] == "2024-10-25 11:14:06"
    assert block1[0]["reactors"]["R1"]["online"] is True and block1[0]["reactors"]["R2"]["online"] is False
    # Block-2: the shutdown at the end (no gas, 0 barg) is not a condition
    assert [(c["T"], c["P"]) for c in out["blocks"]["Block-2"]] == [(250.0, 5.0)]


def test_folder_of_exports_is_merged_first(tmp_path):
    rows = run19_like()
    columns = list(rows[0])
    def write(name, part):
        (tmp_path / name).write_bytes("\r\n".join("\t".join(r[c] for c in columns) for r in [dict(zip(columns, columns))] + part).encode("cp1252"))
    write("Result_1.txt", rows[:12])
    write("Result_2.txt", rows[8:])                     # overlapping exports
    out = infer_from_source(str(tmp_path))
    assert out["lines"] == len(rows) and summary(out["blocks"]["Block-1"]) == summary(infer_conditions(rows)["blocks"]["Block-1"])
