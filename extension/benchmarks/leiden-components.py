"""Replay Leiden in isolated benchmark tooling, never in the extension host."""

import ctypes
import json
import os
import random
import sys
import time
from collections import defaultdict

import igraph


def peak_kib():
    if os.name != "nt":
        import resource

        value = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return value // 1024 if sys.platform == "darwin" else value
    from ctypes import wintypes

    class Counters(ctypes.Structure):
        _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD)] + [
            (name, ctypes.c_size_t)
            for name in (
                "PeakWorkingSetSize", "WorkingSetSize", "QuotaPeakPagedPoolUsage",
                "QuotaPagedPoolUsage", "QuotaPeakNonPagedPoolUsage", "QuotaNonPagedPoolUsage",
                "PagefileUsage", "PeakPagefileUsage",
            )
        ]

    memory = Counters()
    memory.cb = ctypes.sizeof(memory)
    if not ctypes.windll.psapi.GetProcessMemoryInfo(
        ctypes.c_void_p(-1), ctypes.byref(memory), memory.cb
    ):
        return None
    return memory.PeakWorkingSetSize // 1024


if __name__ == "__main__":
    payload = json.load(sys.stdin)
    projection = payload["projection"]
    runtimes = defaultdict(list)
    for unit in projection["units"]:
        runtimes[unit["runtime"]].append(unit["path"])
    outputs = {}
    for seed in payload["seeds"]:
        started = time.perf_counter()
        igraph.set_random_number_generator(random.Random(seed))
        groups = []
        for paths in runtimes.values():
            index = {path: i for i, path in enumerate(paths)}
            links = [item for item in projection["links"] if item["a"] in index]
            if not links:
                groups.extend([path] for path in paths)
                continue
            graph = igraph.Graph(n=len(paths), edges=[(index[e["a"]], index[e["b"]]) for e in links])
            community = graph.community_leiden(
                objective_function="modularity", weights=[e["weight"] for e in links],
                resolution=payload["resolution"], n_iterations=4,
            )
            groups.extend([paths[index] for index in group] for group in community)
        outputs[seed] = {"groups": groups, "algorithmMs": (time.perf_counter() - started) * 1000}
    print(json.dumps({"seeds": outputs, "peakKiB": peak_kib(), "igraph": igraph.__version__}))
