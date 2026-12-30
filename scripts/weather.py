"""Writes src/thermal/weather.json, one average day per season for each weather station.

Run with: uv run --no-project scripts/weather.py
"""

import io
import json
import math
import urllib.request
import zipfile
from pathlib import Path

BASE = "https://climate.onebuilding.org/WMO_Region_2_Asia/"
STATIONS = [
    ("seiyun", "Seiyun, Yemen", "YEM_Yemen/YEM_HD_Seiyun.AP.413960_TMYx.2011-2025"),
    ("thumrait", "Thumrait, Oman", "OMN_Oman/ZU_Dhofar/OMN_ZU_Thumrait.AB.413140_TMYx.2007-2021"),
    ("sharurah", "Sharurah, Saudi Arabia", "SAU_Saudi_Arabia/NJ_Najran/SAU_NJ_Sharurah.AP.411360_TMYx.2011-2025"),
]
MONTHS = {"summer": 6, "spring": 3, "winter": 12}
COLUMNS = {"air": 6, "infrared": 12, "wind": 21}
SUNLIGHT = {"beam": 14, "diffuse": 15}


def read_epw(path: str) -> list[list[str]]:
    with urllib.request.urlopen(f"{BASE}{path}.zip", timeout=60) as response:
        archive = zipfile.ZipFile(io.BytesIO(response.read()))
    name = next(n for n in archive.namelist() if n.endswith(".epw"))
    return [line.split(",") for line in archive.read(name).decode("latin1").splitlines()]


def average_day(rows: list[list[str]], shift: float) -> dict[str, list[float]]:
    """Means for each hour of solar time, at half past. The file uses clock time."""

    def moved(values: list[float], by: float) -> list[float]:
        def value(hour: int) -> float:
            clock = hour - by
            low = math.floor(clock)
            return values[low % 24] + (values[(low + 1) % 24] - values[low % 24]) * (clock - low)

        return [round(value(h), 3) for h in range(24)]

    by_hour = [[r for r in rows if int(r[3]) == h + 1] for h in range(24)]
    raw = lambda f: [sum(map(f, group)) / len(group) for group in by_hour]
    mean = lambda f: moved(raw(f), shift)
    day = {name: mean(lambda r, c=column: float(r[c])) for name, column in COLUMNS.items()}
    day["vapour"] = mean(lambda r: 610.94 * math.exp(17.625 * float(r[7]) / (float(r[7]) + 243.04)))
    # Sunlight in these files is up to half an hour out from the longitude, so centre it on solar noon.
    beam = raw(lambda r: float(r[SUNLIGHT["beam"]]))
    noon = sum(v * (h + 0.5) for h, v in enumerate(beam)) / sum(beam)
    for name, column in SUNLIGHT.items():
        day[name] = moved(raw(lambda r, c=column: float(r[c])), 12 - noon)
    # Direction is kept as the average wind vector, whose length is not the average speed.
    turn = lambda r: math.radians(float(r[20]))
    day["fromEast"] = mean(lambda r: float(r[21]) * math.sin(turn(r)))
    day["fromNorth"] = mean(lambda r: float(r[21]) * math.cos(turn(r)))
    return day


stations = []
for key, name, path in STATIONS:
    lines = read_epw(path)
    longitude, zone = float(lines[0][7]), float(lines[0][8])
    shift = longitude / 15 - zone
    stations.append(
        {
            "id": key,
            "name": name,
            "period": path.rsplit(".", 1)[1],
            "seasons": {s: average_day([r for r in lines[8:] if int(r[1]) == m], shift) for s, m in MONTHS.items()},
        }
    )

target = Path(__file__).parent.parent / "src/thermal/weather.json"
target.write_text(json.dumps(stations, indent=1) + "\n", encoding="utf-8", newline="\n")
print(target, target.stat().st_size)
