#!/usr/bin/env python3
"""Generated multi-device ZKTeco agent bundle template."""
from __future__ import annotations

import base64
import configparser
import concurrent.futures
import importlib.util
import json
import logging
import os
import signal
import socket
import subprocess
import sys
import time
import threading
from queue import Empty, SimpleQueue
from pathlib import Path

DEVICES = json.loads(base64.b64decode("__DEVICE_CONFIGS_B64__").decode("utf-8"))
AGENT_SOURCE = base64.b64decode("__AGENT_SOURCE_B64__").decode("utf-8")
PORT = 4370
PROBE_TIMEOUT = 2
RETRY_SECONDS = 30
LOG = logging.getLogger("zkteco-multi-agent")


def data_root() -> Path:
    local_app_data = os.environ.get("LOCALAPPDATA")
    return Path(local_app_data) / "ZKTeco Attendance Agent" if local_app_data else Path.home() / ".zkteco-attendance-agent"


def device_folder(device: dict) -> Path:
    return data_root() / str(device["id"])


def prepare_device(device: dict) -> tuple[Path, Path]:
    folder = device_folder(device)
    folder.mkdir(parents=True, exist_ok=True)
    agent_path = data_root() / "agent.py"
    agent_path.parent.mkdir(parents=True, exist_ok=True)
    agent_path.write_text(AGENT_SOURCE, encoding="utf-8")

    config = configparser.ConfigParser()
    config["agent"] = {
        "device_ip": str(device["device_ip"]),
        "device_port": str(device.get("device_port", PORT)),
        "device_password": str(device.get("device_password", 0)),
        "timeout_seconds": "10",
        "serial": str(device["serial"]),
        "sync_url": str(device["sync_url"]),
        "device_key": str(device["device_key"]),
        "interval_seconds": "300",
        "queue_db": str(folder / "agent_queue.sqlite3"),
        "state_file": str(folder / "state.json"),
    }
    config_path = folder / "agent_config.ini"
    with config_path.open("w", encoding="utf-8") as stream:
        config.write(stream)
    return agent_path, config_path


def probe(device: dict) -> bool:
    try:
        with socket.create_connection((str(device["device_ip"]), int(device.get("device_port", PORT))), timeout=PROBE_TIMEOUT):
            return True
    except OSError:
        return False


def ensure_dependencies() -> bool:
    missing = [name for name in ("zk", "requests") if importlib.util.find_spec(name) is None]
    if not missing:
        return True
    LOG.info("Installing required Python packages: %s", ", ".join(missing))
    result = subprocess.run([
        sys.executable, "-m", "pip", "install", "pyzk>=0.9.0", "requests>=2.31.0", "tzdata>=2024.1",
    ], check=False)
    return result.returncode == 0 and all(importlib.util.find_spec(name) is not None for name in ("zk", "requests"))


STAGES = {
    "checking": "فحص الشبكة", "offline": "خارج الشبكة", "starting": "بدء التشغيل",
    "reading": "قراءة البصمات", "uploading": "رفع الحركات", "synced": "تمت المزامنة",
    "failed": "تعذرت المزامنة", "stopped": "توقف الوكيل",
}
ISSUES = {"offline", "failed", "stopped"}


def forward_events(process, device_id, events):
    with process.stdout as stream:
        for line in stream:
            try:
                event = json.loads(line)
                stage = event["stage"]
                if stage not in STAGES:
                    continue
                counts = None
                if stage == "synced":
                    counts = tuple(int(event[k]) for k in ("inserted", "duplicates", "unmatched"))
                events.put((device_id, stage, counts, time.strftime("%H:%M:%S")))
            except (KeyError, TypeError, ValueError):
                continue


def supervise(stop, events=None) -> int:
    def notify(device_id, stage):
        if events is not None:
            events.put((device_id, stage, None, None))

    if not DEVICES:
        LOG.error("No devices are configured in this bundle.")
        return 2
    if not ensure_dependencies():
        LOG.error("Could not install dependencies. Run: python -m pip install pyzk requests tzdata")
        return 2

    LOG.info("Starting agents for %d configured device(s). Unavailable devices will be skipped and retried.", len(DEVICES))
    processes: dict[str, subprocess.Popen] = {}
    next_probe: dict[str, float] = {str(device["id"]): 0 for device in DEVICES}
    last_unavailable_log: dict[str, float] = {}

    try:
        while not stop.is_set():
            now = time.monotonic()
            for device_id, process in list(processes.items()):
                if process.poll() is not None:
                    LOG.warning("Device agent stopped with exit code %s. Retrying.", process.returncode)
                    notify(device_id, "stopped")
                    processes.pop(device_id)
            candidates = [device for device in DEVICES
                          if str(device["id"]) not in processes
                          and now >= next_probe[str(device["id"])]]
            with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, min(16, len(candidates)))) as pool:
                checks = list(pool.map(probe, candidates)) if candidates else []

            for device, available in zip(candidates, checks):
                device_id = str(device["id"])
                if stop.is_set():
                    break
                if not available:
                    notify(device_id, "offline")
                    if now - last_unavailable_log.get(device_id, 0) >= RETRY_SECONDS:
                        LOG.info("Skipping unavailable device %s (%s); retrying in %s seconds.", device["name"], device["device_ip"], RETRY_SECONDS)
                        last_unavailable_log[device_id] = now
                    next_probe[device_id] = now + RETRY_SECONDS
                    continue
                agent_path, config_path = prepare_device(device)
                options = {}
                if events is not None:
                    options = dict(stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
                                   encoding="utf-8", errors="replace",
                                   env=dict(os.environ, ZKTECO_DASHBOARD="1"),
                                   creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                process = subprocess.Popen([sys.executable, str(agent_path), str(config_path)],
                                           cwd=device_folder(device), **options)
                processes[device_id] = process
                if events is not None:
                    notify(device_id, "starting")
                    threading.Thread(target=forward_events, args=(process, device_id, events), daemon=True).start()
                LOG.info("Started agent for %s (%s).", device["name"], device["device_ip"])
                next_probe[device_id] = now + RETRY_SECONDS

            stop.wait(5)
    finally:
        LOG.info("Stopping all device agents.")
        active = [process for process in processes.values() if process.poll() is None]
        for process in active:
            process.terminate()
        deadline = time.monotonic() + 10
        for process in active:
            try:
                process.wait(timeout=max(0, deadline - time.monotonic()))
            except subprocess.TimeoutExpired:
                process.kill()
        for process in active:
            if process.poll() is None:
                process.wait()
    return 0


class Dashboard:
    def __init__(self, root, stop, events):
        import tkinter as tk
        from tkinter import ttk

        self.root, self.stop, self.events = root, stop, events
        self.rows = {str(d["id"]): [d["name"], d["device_ip"], "checking", "—", ("—",) * 3] for d in DEVICES}
        self.finished = False
        root.title("مزامنة الحضور  |  ZKTeco")
        root.geometry("1060x640")
        root.minsize(860, 480)
        root.configure(bg="#f1f5f8")
        root.option_add("*Font", "{Segoe UI} 11")
        header = tk.Frame(root, bg="#102f3b", padx=24, pady=16)
        header.pack(fill="x")
        tk.Label(header, text="ZKTeco  /  LAN", bg="#102f3b", fg="#74e3cf",
                 font=("Segoe UI", 13, "bold")).pack(side="left")
        tk.Label(header, text="مزامنة أجهزة الحضور", bg="#102f3b", fg="white",
                 font=("Segoe UI", 19, "bold")).pack(side="right")

        cards = tk.Frame(root, bg="#f1f5f8")
        cards.pack(fill="x", padx=18, pady=16)
        self.totals = []
        for label, color in [("إجمالي الأجهزة", "#24465a"), ("مزامنة ناجحة", "#007963"),
                             ("قيد العمل", "#2265a0"), ("تحتاج متابعة", "#b34a20")]:
            card = tk.Frame(cards, bg="white", highlightthickness=1, highlightbackground="#dce6ec")
            card.pack(side="right", expand=True, fill="both", padx=5)
            tk.Frame(card, bg=color, width=4).pack(side="right", fill="y")
            tk.Label(card, text=label, bg="white", fg="#475e70").pack(anchor="e", padx=14, pady=(9, 0))
            value = tk.Label(card, bg="white", fg=color, font=("Segoe UI", 22, "bold"))
            value.pack(anchor="e", padx=14, pady=(0, 9))
            self.totals.append(value)

        bar = tk.Frame(root, bg="#f1f5f8")
        bar.pack(fill="x", padx=24, pady=(0, 12))
        self.search = tk.StringVar()
        self.issues = tk.BooleanVar()
        tk.Label(bar, text="بحث بالاسم أو العنوان", bg="#f1f5f8", fg="#24465a").pack(side="right")
        tk.Entry(bar, textvariable=self.search, justify="right", relief="flat", width=22,
                 highlightthickness=1, highlightbackground="#c6d6dd").pack(side="right", padx=10, ipady=4)
        tk.Checkbutton(bar, text="تحتاج متابعة فقط", variable=self.issues, command=self.refresh,
                       bg="#f1f5f8", fg="#24465a").pack(side="right")
        tk.Label(bar, text="نتائج آخر مزامنة ناجحة لكل جهاز", bg="#f1f5f8", fg="#526775").pack(side="left")

        bottom = tk.Frame(root, bg="#f1f5f8")
        bottom.pack(side="bottom", fill="x", padx=24, pady=16)
        self.close_button = tk.Button(bottom, text="إيقاف وإغلاق", command=self.close, relief="flat",
                                      bg="#8f3535", fg="white", padx=16, pady=5)
        self.close_button.pack(side="left")
        self.note = tk.Label(bottom, text="جارٍ تهيئة الوكلاء…", bg="#f1f5f8", fg="#375362")
        self.note.pack(side="right")

        table = tk.Frame(root, bg="white")
        table.pack(fill="both", expand=True, padx=24)
        style = ttk.Style(root)
        style.theme_use("clam")
        style.configure("Treeview", font=("Segoe UI", 11), rowheight=42, borderwidth=0)
        style.configure("Treeview.Heading", background="#dfeaf0", foreground="#24465a",
                        font=("Segoe UI", 10, "bold"), padding=8, borderwidth=0)
        style.map("Treeview", background=[("selected", "#235b70")], foreground=[("selected", "white")])
        self.tree = ttk.Treeview(table, columns=tuple(range(7)), show="headings", selectmode="browse")
        scroll = ttk.Scrollbar(table, command=self.tree.yview)
        scroll.pack(side="left", fill="y")
        self.tree.configure(yscrollcommand=scroll.set)
        self.tree.pack(fill="both", expand=True)
        for col, (title, size) in enumerate([("غير مطابق", 90), ("مكرر", 65), ("جديد", 65),
                                             ("آخر نجاح", 100), ("الحالة", 135), ("IP", 130), ("الجهاز", 165)]):
            self.tree.column(col, anchor="e" if col == 6 else "center", width=size, minwidth=size)
            self.tree.heading(col, text=title)
        for tag, fg, bg in [("issue", "#993d19", "#fff3e9"), ("ok", "#076453", "#effaf7"),
                            ("busy", "#28567c", "#f5f9fc")]:
            self.tree.tag_configure(tag, foreground=fg, background=bg)
        self.search.trace_add("write", lambda *_: self.refresh())
        root.protocol("WM_DELETE_WINDOW", self.close)
        self.refresh()
        root.after(250, self.tick)

    def refresh(self):
        term = self.search.get().strip().casefold()
        ok = issues = shown = 0
        for key, (name, ip, stage, stamp, counts) in self.rows.items():
            ok += stage == "synced"
            issues += stage in ISSUES
            if (self.issues.get() and stage not in ISSUES) or term not in f"{name} {ip}".casefold():
                if self.tree.exists(key):
                    self.tree.delete(key)
                continue
            tag = "issue" if stage in ISSUES else "ok" if stage == "synced" else "busy"
            values = (*reversed(counts), stamp, STAGES[stage], ip, name)
            if self.tree.exists(key):
                self.tree.item(key, values=values, tags=(tag,))
            else:
                self.tree.insert("", shown, iid=key, values=values, tags=(tag,))
            shown += 1
        total = len(self.rows)
        for widget, value in zip(self.totals, (total, ok, total - ok - issues, issues)):
            widget.configure(text=str(value))
        if not self.finished and not self.stop.is_set():
            self.note.configure(text=("مزامنة كل ٥ دقائق  •  إعادة فحص الأجهزة غير المتاحة كل ٣٠ ثانية"
                                      if shown else "لا توجد أجهزة مطابقة للبحث أو التصفية"))

    def tick(self):
        changed = False
        while True:
            try:
                key, stage, counts, stamp = self.events.get_nowait()
            except Empty:
                break
            if key is None:
                self.finished = True
                if self.stop.is_set():
                    self.root.destroy()
                    return
                self.note.configure(text=stage, fg="#993d19")
                self.close_button.configure(text="إغلاق")
                for row in self.rows.values():
                    row[2] = "stopped"
                changed = True
                break
            row = self.rows[key]
            changed |= row[2] != stage or counts is not None
            row[2] = stage
            if counts is not None:
                row[3:] = [stamp, counts]
        if changed:
            self.refresh()
        if not self.finished:
            self.root.after(250, self.tick)

    def close(self):
        from tkinter import messagebox
        if self.finished:
            self.root.destroy()
        elif not self.stop.is_set() and messagebox.askyesno(
            "إيقاف المزامنة", "سيؤدي الإغلاق إلى توقف السحب من جميع الأجهزة. هل تريد المتابعة؟", parent=self.root
        ):
            self.stop.set()
            self.close_button.configure(state="disabled")
            self.note.configure(text="جارٍ إيقاف الوكلاء…")


def main() -> int:
    stop = threading.Event()
    events = SimpleQueue()
    root = None
    interactive_windows = os.name == "nt" and (sys.stdout is None or sys.stdout.isatty())
    if "--console" not in sys.argv and ("--gui" in sys.argv or interactive_windows):
        try:
            import tkinter as tk
            root = tk.Tk()
            Dashboard(root, stop, events)
        except Exception:
            LOG.exception("Dashboard unavailable. Continuing in console mode.")
            if root is not None:
                root.destroy()
            root = None

    def request_stop(*_):
        stop.set()

    signal.signal(signal.SIGINT, request_stop)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, request_stop)
    if root is None:
        return supervise(stop)

    result = 1

    def run():
        nonlocal result
        try:
            result = supervise(stop, events)
        except Exception:
            LOG.exception("Agent supervisor failed")
        finally:
            message = "تحقق من إعدادات الأجهزة وتثبيت متطلبات بايثون" if result == 2 else "تعذر تشغيل الوكلاء. راجع سجل التشغيل"
            events.put((None, message, None, None))

    worker = threading.Thread(target=run)
    worker.start()
    try:
        root.mainloop()
    finally:
        stop.set()
        worker.join()
    return result


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    raise SystemExit(main())
