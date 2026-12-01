"""OneDrive / SharePoint synced folder for Isomerization and General_MB (6.10.0; 6.14.0: sub-folders, merged exports).

Same idea as the Reforming sync (backend/reforming/sync_source.py): a SharePoint folder is synced to this PC by
OneDrive and the dashboard reads the synced copy from disk (it never calls SharePoint itself). One folder per process,
saved in config/sync_sources.json (a process without its own folder uses the other process's folder). In the folder and
its sub-folders (up to SEARCH_DEPTH levels) the dashboard finds:

- DHA reports (.XLS) for Offline Analysis: the folder itself, else the sub-folder holding the most .XLS files;
- the online GC / process exports (.txt) for Online Analysis: the folder holding the most exports (a .txt whose header
  has "Date/Time"), ZMB / blank-run exports left out. Several exports → the folder is given and the Online page merges
  them (newest data, one line per record); one export → that file;
- General_MB: the ZMB export: the newest .txt whose name contains "ZMB" or "blank";
- the Run Plan: the newest .xlsx whose name contains "RunPlan" / "Run Plan" / "Run_Plan", else the newest .xlsx that
  has the sheets "Plan" and "DOE".

Each item comes with a signature of its files (name, size, modification time) so the page can tell when new data arrived.
"""

import hashlib
import json
import os
import re
import zipfile
from datetime import datetime
from pathlib import Path

BASE = Path(__file__).resolve().parents[2]
CONFIG_FILE = BASE / "config" / "sync_sources.json"
PROCESSES = ("isomerization", "general_mb")
OPERATING_FILE = "Operating Data.txt"
_ZMB = re.compile(r"zmb|blank", re.IGNORECASE)
_RUN_PLAN = re.compile(r"run[\s_-]*plan", re.IGNORECASE)
SEARCH_DEPTH = 3                     # sub-folder levels searched below the synced folder
SKIP_DIRS = {"operating_merged", "__pycache__", "node_modules"}


def _process(process):
    process = str(process or "").strip().lower()
    if process not in PROCESSES:
        raise ValueError(f"Unknown process for the synced folder: {process or '(none)'}")
    return process


def _read_config():
    try:
        data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_folder(process, folder):
    process = _process(process)
    folder = str(folder or "").strip().strip('"')
    if folder and not Path(folder).is_dir():
        raise ValueError(f"Folder not found: {folder}")
    config = _read_config()
    config[process] = folder
    CONFIG_FILE.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_FILE.write_text(json.dumps(config, indent=2), encoding="utf-8")
    return folder


def _visible(paths):
    return [p for p in paths if p.is_file() and not p.name.startswith(("~$", "."))]


def folders(root, depth=SEARCH_DEPTH):
    """root and its sub-folders down to `depth` levels (hidden / merged-output folders skipped)."""
    out, level = [root], [root]
    for _ in range(depth):
        nxt = []
        for folder in level:
            try:
                nxt += sorted(p for p in folder.iterdir() if p.is_dir() and not p.name.startswith((".", "~"))
                              and p.name not in SKIP_DIRS)
            except OSError:
                continue
        out += nxt
        level = nxt
    return out


def _files(folder, suffixes):
    try:
        return _visible(p for p in folder.iterdir() if p.suffix.lower() in suffixes)
    except OSError:
        return []


def _xls_files(folder):
    return _files(folder, (".xls",))


def _dha_folder(folder):
    """The folder itself if it holds .XLS files, else the sub-folder (any level) with the most."""
    best, count = folder, len(_xls_files(folder))
    if count:
        return best
    for child in folders(folder)[1:]:
        n = len(_xls_files(child))
        if n > count:
            best, count = child, n
    return best


def _newest(files):
    return max(files, key=lambda p: p.stat().st_mtime) if files else None


def _texts(folder):
    return _files(folder, (".txt",))


def is_export(path):
    """A GC / operating export: tab-separated .txt whose first line has a "Date/Time" column."""
    try:
        with open(path, "rb") as handle:
            head = handle.readline(20000).decode("cp1252", errors="replace")
    except OSError:
        return False
    return "\t" in head and any(c.strip().strip('"') == "Date/Time" for c in head.split("\t"))


def export_files(folder, zmb=False):
    """Exports (.txt) of one folder; zmb=True → only ZMB / blank-run exports, else without them."""
    return [p for p in _texts(folder) if bool(_ZMB.search(p.name)) == zmb and is_export(p)]


def export_folder(root):
    """(folder, [exports]) — the folder (root or a sub-folder) holding the most operating / GC exports."""
    best, files = None, []
    for folder in folders(root):
        found = export_files(folder)
        if len(found) > len(files) or (found and len(found) == len(files) and _newest(found).stat().st_mtime > _newest(files).stat().st_mtime):
            best, files = folder, found
    return best, sorted(files, key=lambda p: (p.stat().st_mtime, p.name))


def _online_source(root):
    """The Online Analysis source: one export → the file, several → their folder (the page merges them)."""
    folder, files = export_folder(root)
    if not files:
        return None, []
    if len(files) == 1:
        return files[0], files
    return folder, files


def _zmb_file(folder):
    return _newest([p for f in folders(folder) for p in export_files(f, zmb=True)])


def _sheet_names(path):
    """Sheet names of an .xlsx without opening it in openpyxl (reads xl/workbook.xml only)."""
    try:
        with zipfile.ZipFile(path) as archive:
            text = archive.read("xl/workbook.xml").decode("utf-8", errors="replace")
    except (OSError, KeyError, zipfile.BadZipFile):
        return []
    return re.findall(r'<(?:\w+:)?sheet\b[^>]*\bname="([^"]+)"', text)


def is_run_plan(path):
    names = {n.strip().lower() for n in _sheet_names(path)}
    return {"plan", "doe"} <= names


def run_plan_file(folder):
    """Newest Run Plan in the folder or its sub-folders: a RunPlan*.xlsx, else any .xlsx with sheets Plan and DOE
    (also used by the Reforming sync)."""
    books = [p for f in folders(folder) for p in _files(f, (".xlsx", ".xlsm"))]
    named = [p for p in books if _RUN_PLAN.search(p.stem) and is_run_plan(p)] or [p for p in books if _RUN_PLAN.search(p.stem)]
    return _newest(named) or _newest([p for p in books if is_run_plan(p)])


def _stamp(path):
    return datetime.fromtimestamp(path.stat().st_mtime).strftime("%d/%m/%Y %H:%M")


def _signature(files):
    digest = hashlib.sha1()
    for path in files:
        st = path.stat()
        digest.update(f"{path.name}|{st.st_size}|{int(st.st_mtime)};".encode("utf-8"))
    return digest.hexdigest()[:16]


def _file_entry(prefix, path, files=None):
    files = files or ([path] if path else [])
    newest = _newest(files)
    return {
        f"{prefix}_file": str(path) if path else "",
        f"{prefix}_modified": _stamp(newest) if newest else "",
        f"{prefix}_signature": _signature(files) if files else "",
        f"{prefix}_count": len(files),
    }


def sync_status(process):
    process = _process(process)
    config = _read_config()
    configured = config.get(process, "")
    shared = "" if configured else next((config.get(p) for p in PROCESSES if p != process and config.get(p)), "")
    folder_text = configured or shared
    status = {"process": process, "configured_folder": configured, "found": False, "folder": folder_text,
              "shared_from": next((p for p in PROCESSES if shared and config.get(p) == shared), "")}
    if not folder_text:
        status["message"] = ("No synced folder set yet. Sync the SharePoint folder with OneDrive "
                             "(Add shortcut / Sync), then click 'Change folder' and paste its path.")
        return status
    folder = Path(folder_text)
    if not folder.is_dir():
        status["message"] = f"Synced folder not found: {folder_text}"
        return status

    dha_folder = _dha_folder(folder)
    dha_files = sorted(_xls_files(dha_folder), key=lambda p: p.name)
    latest = dha_files[-1] if dha_files else None
    status.update({
        "found": True,
        "dha_folder": str(dha_folder) if dha_files else "",
        "dha_count": len(dha_files),
        "dha_latest_file": latest.name if latest else "",
        "dha_latest_modified": _stamp(latest) if latest else "",
        "dha_signature": _signature(dha_files) if dha_files else "",
    })
    status.update(_file_entry("online", *_online_source(folder)))
    status.update(_file_entry("zmb", _zmb_file(folder) if process == "general_mb" else None))
    status.update(_file_entry("run_plan", run_plan_file(folder)))
    status["looked_for"] = LOOKED_FOR
    return status


# what the page says when an item is missing (6.14.0)
LOOKED_FOR = {
    "run_plan": "a Run Plan (.xlsx named RunPlan…, or any .xlsx with the sheets Plan and DOE)",
    "online": "a GC / operating export (.txt with a Date/Time column)",
    "zmb": "a ZMB / blank-run export (.txt with ZMB or blank in its name)",
    "dha": "DHA reports (.XLS)",
}
