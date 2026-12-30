"""Tells the LessonCloud gateway how a model server and its PC are doing. Standard library only, Python 3.9+.

Copy this file next to your server and answer GET /lessoncloud/status with status(...). See README.md here.
"""

import os
import platform
import subprocess
import threading
import time

_lock = threading.Lock()
_cached = (0.0, None)
_cpu_before = None


def _gpus():
    fields = "name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw"
    try:
        output = subprocess.run(["nvidia-smi", f"--query-gpu={fields}", "--format=csv,noheader,nounits"], capture_output=True,
                                text=True, timeout=5, creationflags=0x08000000 if os.name == "nt" else 0).stdout
    except (OSError, subprocess.SubprocessError):
        return []

    def number(text, divide=1):
        try:
            return round(float(text) / divide, 1)
        except ValueError:
            return None

    rows = [[part.strip() for part in line.split(",")] for line in output.splitlines()]
    return [{"name": r[0], "load": number(r[1]), "used_gb": number(r[2], 1024), "total_gb": number(r[3], 1024),
             "temperature": number(r[4]), "power_w": number(r[5])} for r in rows if len(r) == 6]


def _windows():
    import ctypes

    class Memory(ctypes.Structure):
        _fields_ = [("size", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(name, ctypes.c_ulonglong) for name in (
            "total", "free", "c", "d", "e", "f", "g")]

    memory = Memory(size=ctypes.sizeof(Memory))
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(memory))
    idle, kernel, user = (ctypes.c_ulonglong() for _ in range(3))
    ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user))
    return memory.total, memory.free, idle.value, kernel.value + user.value  # kernel time includes idle time


def _linux():
    with open("/proc/meminfo", encoding="ascii") as file:
        memory = {line.split(":")[0]: int(line.split()[1]) * 1024 for line in file}
    with open("/proc/stat", encoding="ascii") as file:
        times = [int(value) for value in file.readline().split()[1:]]
    return memory["MemTotal"], memory["MemAvailable"], times[3] + times[4], sum(times)


def system():
    """Readings of this PC, taken at most every two seconds."""
    global _cached, _cpu_before
    with _lock:
        if _cached[1] is not None and time.monotonic() - _cached[0] < 2:
            return _cached[1]
        data = {"host": platform.node(), "os": platform.platform(), "cpu": None, "ram": None, "gpus": _gpus()}
        try:
            total, free, idle, spent = _windows() if os.name == "nt" else _linux()
            data["ram"] = {"used_gb": round((total - free) / 2**30, 1), "total_gb": round(total / 2**30, 1)}
            if _cpu_before and spent > _cpu_before[1]:
                data["cpu"] = round(100 * (1 - (idle - _cpu_before[0]) / (spent - _cpu_before[1])))
            _cpu_before = (idle, spent)
        except (OSError, KeyError, ValueError):
            pass  # another system: the GPU readings are still useful
        _cached = (time.monotonic(), data)
        return data


def status(models, slots=1, active=0, queued=0, api="openai"):
    """The whole answer. `models` is a list like [{"id": "my-model", "kind": "text", "loaded": True}]."""
    return {"lessoncloud": 1, "api": api, "models": models, "slots": slots, "active": active, "queued": queued, "system": system()}


if __name__ == "__main__":
    import json

    system()
    time.sleep(2.1)
    print(json.dumps(status([{"id": "example", "kind": "text", "loaded": True}]), indent=2))
