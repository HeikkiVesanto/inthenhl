"""Build the NHL dataset from complete NHL feeds. Python 3.12 stdlib only."""

import argparse, concurrent.futures, datetime, hashlib, json, math, os, pathlib, re, subprocess, tempfile, unicodedata, zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = ROOT / "public" / "data"
API = "https://api-web.nhle.com/v1/"
COUNTRIES = {
    "FIN": ("Finland", "Finns", "finns"),
    "SWE": ("Sweden", "Swedes", "swedes"),
    "CZE": ("Czechia", "Czechs", "czechs"),
    "SVK": ("Slovakia", "Slovaks", "slovaks"),
    "RUS": ("Russia", "Russians", "russians"),
    "CHE": ("Switzerland", "Swiss", "swiss"),
    "DEU": ("Germany", "Germans", "germans"),
    "AUT": ("Austria", "Austrians", "austrians"),
    "DNK": ("Denmark", "Danes", "danes"),
    "NOR": ("Norway", "Norwegians", "norwegians"),
    "LVA": ("Latvia", "Latvians", "latvians"),
    "BLR": ("Belarus", "Belarusians", "belarusians"),
    "FRA": ("France", "French", "french"),
    "GBR": ("United Kingdom", "British", "british"),
    "SVN": ("Slovenia", "Slovenians", "slovenians"),
    "AUS": ("Australia", "Australians", "australians"),
    "NLD": ("Netherlands", "Dutch", "dutch"),
    "KAZ": ("Kazakhstan", "Kazakhs", "kazakhs"),
    "POL": ("Poland", "Poles", "poles"),
    "JPN": ("Japan", "Japanese", "japanese"),
    "UKR": ("Ukraine", "Ukrainians", "ukrainians"),
    "CAN": ("Canada", "Canadians", "canadians"),
    "USA": ("United States", "Americans", "americans"),
}
ISO2 = {
    "FIN": "FI",
    "SWE": "SE",
    "CZE": "CZ",
    "SVK": "SK",
    "RUS": "RU",
    "CHE": "CH",
    "DEU": "DE",
    "AUT": "AT",
    "DNK": "DK",
    "NOR": "NO",
    "LVA": "LV",
    "BLR": "BY",
    "FRA": "FR",
    "GBR": "GB",
    "SVN": "SI",
    "AUS": "AU",
    "NLD": "NL",
    "KAZ": "KZ",
    "POL": "PL",
    "JPN": "JP",
    "UKR": "UA",
    "CAN": "CA",
    "USA": "US",
}


def read(path, default):
    return (
        json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else default
    )


def fetch(path):
    p = subprocess.run(
        [
            "curl",
            "-fsSL",
            "--retry",
            "3",
            "--retry-all-errors",
            "--max-time",
            "30",
            API + path,
        ],
        capture_output=True,
        check=True,
    )
    return json.loads(p.stdout)


def norm(s):
    return "".join(
        c
        for c in unicodedata.normalize("NFKD", s.casefold())
        if not unicodedata.combining(c)
    ).strip()


def key(city, region, country):
    return "|".join(map(norm, (city, region, country)))


def text(v):
    return v.get("default", "") if isinstance(v, dict) else (v or "")


def profile(values, pid, roster=False):
    """Normalize untrusted roster or retained profile fields to safe values."""
    values = values if isinstance(values, dict) else {}
    image = values.get("headshot")
    # Restrict both the host and image path, including the player ID.
    pattern = r"https://assets\.nhle\.com/mugs/nhl/[0-9]{8}/[A-Z]{3}/" + str(pid) + r"\.png"
    if not isinstance(image, str) or not re.fullmatch(pattern, image):
        image = None
    def measurement(name, lower, upper):
        value = values.get(name)
        return value if type(value) in (int, float) and math.isfinite(value) and lower <= value <= upper else None
    birth = values.get("birthDate")
    try:
        birth = datetime.date.fromisoformat(birth).isoformat() if isinstance(birth, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", birth) else None
    except ValueError:
        birth = None
    draft = values.get("draft")
    if not isinstance(draft, dict):
        draft = None
    else:
        draft = {k: v if type(v := draft.get(k)) is int and v > 0 else None for k in ("year", "round", "overallPick")} | ({"teamAbbrev": values["draft"].get("teamAbbrev")} if isinstance(values["draft"].get("teamAbbrev"), str) and re.fullmatch(r"[A-Z]{3}", values["draft"]["teamAbbrev"]) else {})
        if all(draft[k] is None for k in ("year", "round", "overallPick")):
            draft = None
    return {
        "birthDate": birth, "shootsCatches": values.get("shootsCatches") if values.get("shootsCatches") in ("L", "R") else None, "draft": draft,
        "headshot": image,
        "heightCm": measurement("heightInCentimeters" if roster else "heightCm", 120, 250),
        "weightKg": measurement("weightInKilograms" if roster else "weightKg", 35, 200),
    }


def stamp():
    return (
        datetime.datetime.now(datetime.timezone.utc)
        .isoformat(timespec="seconds")
        .replace("+00:00", "Z")
    )


def geoindex(path):
    result = {}
    with zipfile.ZipFile(path) as z, z.open("cities500.txt") as f:
        for row in f:
            a = row.decode("utf-8").rstrip("\n").split("\t")
            if len(a) < 19:
                continue
            item = (int(a[14] or 0), [float(a[5]), float(a[4])], a[10], a[0])
            for name in set([a[1], a[2]] + a[3].split(",")):
                if name:
                    matches = result.setdefault((a[8], norm(name)), [])
                    if item not in matches:
                        matches.append(item)
    return result


def route(a, b):
    def vec(p):
        x, y = map(math.radians, p)
        return (math.cos(y) * math.cos(x), math.cos(y) * math.sin(x), math.sin(y))

    u, v = vec(a), vec(b)
    angle = math.acos(max(-1, min(1, sum(x * y for x, y in zip(u, v)))))
    pts = []
    for i in range(41):
        t = i / 40
        if abs(math.sin(angle)) < 1e-10:
            w = [(1 - t) * x + t * y for x, y in zip(u, v)]
        else:
            w = [
                (math.sin((1 - t) * angle) * x + math.sin(t * angle) * y)
                / math.sin(angle)
                for x, y in zip(u, v)
            ]
        pts.append(
            [
                math.degrees(math.atan2(w[1], w[0])),
                math.degrees(math.atan2(w[2], math.hypot(w[0], w[1]))),
            ]
        )
    lines = [[pts[0]]]
    for p in pts[1:]:
        q = lines[-1][-1]
        if abs(p[0] - q[0]) > 180:
            adjusted = p[0] + (-360 if p[0] > q[0] else 360)
            edge = 180 if q[0] > 0 else -180
            t = (edge - q[0]) / (adjusted - q[0])
            lat = q[1] + t * (p[1] - q[1])
            lines[-1].append([edge, lat])
            lines.append([[-edge, lat], p])
        else:
            lines[-1].append(p)
    return {"type": "MultiLineString", "coordinates": lines}


def valid_coordinates(value, context, allow_null=False):
    if value is None and allow_null:
        return
    if (
        not isinstance(value, (list, tuple))
        or len(value) != 2
        or any(
            isinstance(v, bool)
            or not isinstance(v, (int, float))
            or not math.isfinite(v)
            for v in value
        )
        or not -180 <= value[0] <= 180
        or not -90 <= value[1] <= 90
    ):
        raise ValueError("Invalid coordinates: " + context)


def override_expired(override):
    until = override.get("validUntil")
    if until is None:
        return False
    try:
        return datetime.datetime.now(
            datetime.timezone.utc
        ).date() > datetime.date.fromisoformat(until)
    except (TypeError, ValueError):
        raise ValueError("Invalid override validUntil") from None


def apply_birthplace_overrides(players, overrides):
    if not isinstance(overrides, dict) or not isinstance(overrides.get("places", {}), dict):
        raise ValueError("Invalid birthplace overrides file")
    places = overrides.get("places", {})
    for place, entry in places.items():
        if not isinstance(entry, dict) or any(not isinstance(entry.get(field), str) for field in ("city", "region", "country")):
            raise ValueError("Invalid birthplace metadata: " + place)
        if place != key(entry["city"], entry["region"], entry["country"]):
            raise ValueError("Birthplace key does not match metadata: " + place)
        coords = entry.get("coordinates")
        valid_coordinates(coords, "birthplace override " + place, allow_null=True)
        if coords is not None and (not isinstance(entry.get("source"), str) or not entry["source"].startswith(("https://", "http://"))):
            raise ValueError("Birthplace override requires a source URL: " + place)
    for player in players:
        entry = places.get(key(player["birthCity"], player.get("birthStateProvince", ""), player["birthCountry"]))
        if entry and entry.get("coordinates") is not None:
            player["birthplace"] = list(entry["coordinates"])
            player["birthplaceSource"] = entry["source"]


def quality_review(dataset, overrides):
    # Keep authored entries intact; append placeholders for newly unresolved places.
    result = json.loads(json.dumps(overrides))
    places = result.setdefault("places", {})
    unmapped = []
    for player in dataset["players"]:
        if player["birthplace"] is not None:
            continue
        place = key(player["birthCity"], player.get("birthStateProvince", ""), player["birthCountry"])
        places.setdefault(place, {"city": player["birthCity"], "region": player.get("birthStateProvince", ""), "country": player["birthCountry"], "coordinates": None, "source": ""})
        unmapped.append({"playerId": player["id"], "name": player["name"], "placeKey": place})
    report = {
        "unmappedBirthplaces": unmapped,
        "unverifiedNationalities": [{"playerId": p["id"], "name": p["name"], "fallbackNationality": p["nationality"], "sourceUrl": p["sourceUrl"]} for p in dataset["players"] if p["nationalityBasis"] == "birth-country"],
        "retainedPlayers": [{"playerId": p["id"], "name": p["name"], "lastKnownTeam": p["team"]} for p in dataset["players"] if p["rosterSource"] == "retained"],
    }
    return result, report


def build(feeds, arenas, overrides, old, cache, index=None, bios=None, place_overrides=None, stats=None):
    bios = bios or {}
    for team, arena in arenas.items():
        valid_coordinates(arena.get("coordinates"), "arena " + team)
    for place, entry in cache.items():
        valid_coordinates(entry.get("coordinates"), "cache " + place)
    for pid, override in overrides.get("players", {}).items():
        if "player" in override:
            valid_coordinates(
                override["player"].get("birthplace"), "override " + pid, allow_null=True
            )
    for player in old.get("players", []):
        valid_coordinates(player.get("birthplace"), "retained player", allow_null=True)
    expired = [
        pid
        for pid, override in overrides.get("players", {}).items()
        if override_expired(override)
    ]
    standings = feeds["standings"]
    rows = standings.get("standings", [])
    codes = [text(x.get("teamAbbrev")) for x in rows]
    if len(codes) != 32 or len(set(codes)) != 32 or set(codes) != set(arenas):
        raise ValueError("Incomplete standings or unknown team")
    seasons = {x.get("seasonId") for x in rows}
    if len(seasons) != 1 or not isinstance(next(iter(seasons)), int):
        raise ValueError("Invalid season")
    teams = []
    players = {}
    previous = {p["id"]: p for p in old.get("players", [])}
    archived = {p["id"]: p for p in old.get("archivedPlayers", [])}
    known = {**archived, **previous}
    now = stamp()
    exclusions = overrides.get("exclusions", {})
    manual = overrides.get("players", {})
    for k, v in {**manual, **exclusions}.items():
        if not v.get("source"):
            raise ValueError("Override missing source: " + k)
    for row in rows:
        code = text(row["teamAbbrev"])
        arena = arenas[code]
        teams.append(
            {
                "id": code,
                "name": text(row["teamName"]),
                "city": text(row["placeName"]),
                **arena,
            }
        )
        roster = feeds[code]
        groups = ["forwards", "defensemen", "goalies"]
        if any(not isinstance(roster.get(g), list) for g in groups):
            raise ValueError("Incomplete roster " + code)
        entries = sum((roster[g] for g in groups), [])
        old_count = sum(
            p["team"] == code and p.get("rosterSource") == "current-roster"
            for p in previous.values()
        )
        if len(entries) < 15 or (old_count >= 15 and len(entries) < old_count * 0.65):
            raise ValueError("Suspicious roster collapse " + code)
        for p in entries:
            pid = p.get("id")
            pos = p.get("positionCode")
            city = text(p.get("birthCity"))
            country = p.get("birthCountry", "")
            region = text(p.get("birthStateProvince"))
            if (
                not isinstance(pid, int)
                or pos not in ["C", "L", "R", "D", "G"]
                or not city
                or not country
            ):
                raise ValueError("Malformed player in " + code)
            if pid in players:
                raise ValueError("Duplicate player across rosters: " + str(pid))
            ov = manual.get(str(pid), {})
            birthkey = key(city, region, country)
            status = ov.get("rosterStatus") if str(pid) not in expired else None
            if ov.get("player") and ov["player"].get("team") != code:
                status = None
            if birthkey not in cache and index:
                candidates = index.get((ISO2.get(country, ""), norm(city)), [])
                # Ambiguous cities without an exact region code are deliberately left unmapped.
                same = [x for x in candidates if region and norm(x[2]) == norm(region)]
                chosen = same or candidates
                chosen.sort(reverse=True)
                confident = len(chosen) == 1 or (
                    not region
                    and len(chosen) > 1
                    and chosen[0][0] > max(5000, chosen[1][0] * 5)
                )
                if confident:
                    c = chosen[0]
                    cache[birthkey] = {
                        "coordinates": c[1],
                        "source": "https://www.geonames.org/" + c[3],
                        "method": "geonames-city",
                    }
            coords = cache.get(birthkey, {}).get("coordinates")
            bio = bios.get(pid, {})
            nationality = ov.get("nationality") or (bio.get("nationalityCode") if isinstance(bio, dict) else bio) or country
            player = {
                "id": pid,
                "name": (
                    text(p.get("firstName")) + " " + text(p.get("lastName"))
                ).strip(),
                "position": pos,
                "number": p.get("sweaterNumber"),
                "nationality": nationality,
                "nationalityBasis": "verified"
                if ov.get("nationality")
                else ("nhl-nationality" if bios.get(pid) else "birth-country"),
                "birthCity": city,
                "birthCountry": country,
                "birthStateProvince": region,
                "birthplace": coords,
                "team": code,
                "league": "NHL",
                "nhlAffiliate": None,
                "rosterStatus": status or "UNKNOWN",
                "rosterSource": "override" if status else "current-roster",
                "lastSeen": now,
                "sourceUrl": API + "roster/" + code + "/current",
                "profile": profile({**p, **({"draft": {"year": bio.get("draftYear"), "round": bio.get("draftRound"), "overallPick": bio.get("draftOverall")}, "birthDate": bio.get("birthDate") or p.get("birthDate"), "shootsCatches": bio.get("shootsCatches") or p.get("shootsCatches")} if isinstance(bio, dict) else {})}, pid, roster=True),
            }
            if not player["name"] or player["rosterStatus"] not in [
                "ACTIVE",
                "IR",
                "LTIR",
                "INACTIVE",
                "UNKNOWN",
            ]:
                raise ValueError("Invalid player")
            if ov.get("source"):
                player["overrideSource"] = ov["source"]
            players[pid] = player
    # Overrides may bootstrap known injured players. Complete records are required.
    for k, ov in manual.items():
        pid = int(k)
        if (
            pid not in players
            and k not in exclusions
            and k not in expired
            and ov.get("player")
            and (
                pid not in known
                or known[pid].get("team") == ov["player"].get("team")
            )
        ):
            p = dict(ov["player"])
            p.update(
                id=pid, rosterSource="override", sourceUrl=ov["source"], lastSeen=now
            )
            if p.get("team") not in codes or p.get("rosterStatus") not in (
                "IR",
                "LTIR",
            ):
                raise ValueError("Invalid bootstrap override " + k)
            if k in expired:
                p["rosterStatus"] = "UNKNOWN"
            players[pid] = p
    # Keep a previously observed player active when a current injury source supports it.
    for pid, prior in known.items():
        k = str(pid)
        ov = manual.get(k, {})
        if (pid not in players and k not in exclusions and k not in expired
                and ov.get("rosterStatus") in ("IR", "LTIR")
                and (not ov.get("player") or ov["player"].get("team") == prior.get("team"))):
            p = dict(prior)
            p.update(rosterStatus=ov["rosterStatus"], rosterSource="override",
                     overrideSource=ov["source"], lastSeen=now)
            players[pid] = p
    for pid, p in previous.items():
        if pid not in players:
            if p.get("nationality") not in ("CAN", "USA"):
                p = dict(p)
                if pid in old.get("observedPlayerIds", []) and old.get("observedAt"):
                    p["lastSeen"] = old["observedAt"]
                archived[pid] = p
            elif str(pid) not in exclusions:
                p = dict(p)
                p.update(rosterStatus="UNKNOWN", rosterSource="retained")
                players[pid] = p
    for pid in players:
        archived.pop(pid, None)
    # Replace even retained or manually bootstrapped statistics with this season's feed.
    for pid, player in players.items():
        player["stats"] = (stats or {}).get(pid)
        player["profile"] = profile(player.get("profile"), pid)
    apply_birthplace_overrides(players.values(), place_overrides or {})
    # Exclusions only apply to absent players; a current NHL roster always wins.
    for pid, p in players.items():
        prior = known.get(pid)
        if prior and {k: v for k, v in p.items() if k != "lastSeen"} == {
            k: v for k, v in prior.items() if k != "lastSeen"
        }:
            p["lastSeen"] = prior["lastSeen"]
    observed = {p["nationality"] for p in players.values()}
    countries = []
    for code in sorted(
        (set(COUNTRIES) | observed) - {"CAN", "USA"}, key=lambda c: (c != "FIN", c)
    ):
        name, label, slug = COUNTRIES.get(code, (code, code, code.lower()))
        countries.append(
            {"code": code, "name": name, "label": label, "slug": slug, "aliases": []}
        )
    playerlist = sorted(players.values(), key=lambda p: p["id"])
    teams.sort(key=lambda t: t["id"])
    quality = {
        "unmappedBirthplaces": sum(p["birthplace"] is None for p in playerlist),
        "unverifiedNationalities": sum(
            p["nationalityBasis"] == "birth-country" for p in playerlist
        ),
        "retainedPlayers": sum(p["rosterSource"] == "retained" for p in playerlist),
        "warnings": [
            "Nationality uses NHL statistics or a sourced override; otherwise birth country is a fallback and may not reflect sporting nationality.",
            "Roster membership does not establish injury status or availability.",
            "International players absent from current rosters are archived unless supported by a current sourced inclusion.",
        ]
        + (
            [
                "Expired player status override requires review: "
                + ", ".join(sorted(expired))
            ]
            if expired
            else []
        ),
    }
    dataset = {
        "schemaVersion": 1,
        "updatedAt": now,
        "season": next(iter(seasons)),
        "players": playerlist,
        "archivedPlayers": sorted(archived.values(), key=lambda p: p["id"]),
        "teams": teams,
        "countries": countries,
        "quality": quality,
    }
    if {k: v for k, v in dataset.items() if k not in ("updatedAt", "observedAt", "observedPlayerIds")} == {
        k: v for k, v in old.items() if k not in ("updatedAt", "observedAt", "observedPlayerIds")
    }:
        dataset["updatedAt"] = old["updatedAt"]
    return dataset


def outputs(dataset):
    features = lambda f: {"type": "FeatureCollection", "features": f}
    arena = {t["id"]: t["coordinates"] for t in dataset["teams"]}
    teams = [
        {
            "type": "Feature",
            "properties": {"team": t["id"]},
            "geometry": {"type": "Point", "coordinates": t["coordinates"]},
        }
        for t in dataset["teams"]
    ]
    births = []
    paths = []
    for p in dataset["players"]:
        if p["birthplace"] is None:
            continue
        prop = {"playerId": p["id"], "team": p["team"]}
        births.append(
            {
                "type": "Feature",
                "properties": prop,
                "geometry": {"type": "Point", "coordinates": p["birthplace"]},
            }
        )
        paths.append(
            {
                "type": "Feature",
                "properties": prop,
                "geometry": route(p["birthplace"], arena[p["team"]]),
            }
        )
    return {
        "dataset.json": dataset,
        "teams.geojson": features(teams),
        "birthplaces.geojson": features(births),
        "connections.geojson": features(paths),
    }


def encode(x):
    return (json.dumps(x, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


def atomic(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def fetch_bios(kind, season):
    # Explicit stable order and strict pagination prevent missing/duplicated IDs.
    base = (
        "https://api.nhle.com/stats/rest/en/"
        + kind
        + "/bios?limit=100&sort=%5B%7B%22property%22%3A%22playerId%22%2C%22direction%22%3A%22ASC%22%7D%5D"
        + "&cayenneExp=seasonId%3D"
        + str(season)
        + "%20and%20gameTypeId%3D2"
    )
    rows = {}
    total = None
    last_id = -1
    while total is None or len(rows) < total:
        url = base + "&start=" + str(len(rows))
        result = json.loads(
            subprocess.run(
                [
                    "curl",
                    "-fsSL",
                    "--retry",
                    "3",
                    "--retry-all-errors",
                    "--max-time",
                    "60",
                    url,
                ],
                capture_output=True,
                check=True,
            ).stdout
        )
        batch, count = result.get("data"), result.get("total")
        if (
            not isinstance(batch, list)
            or not isinstance(count, int)
            or isinstance(count, bool)
            or count < 0
            or (total is not None and count != total)
            or (not batch and count != 0)
        ):
            raise ValueError("Incomplete " + kind + " bios")
        total = count
        for row in batch:
            pid, nationality = row.get("playerId"), row.get("nationalityCode")
            if (
                not isinstance(pid, int)
                or pid <= last_id
                or not isinstance(nationality, str)
                or len(nationality) != 3
                or not nationality.isalpha()
            ):
                raise ValueError("Invalid, duplicate or unsorted bios record")
            rows[pid] = row
            last_id = pid
        if len(rows) > total:
            raise ValueError("Incomplete " + kind + " bios")
    return rows



STAT_FIELDS = ("gamesPlayed", "goals", "assists", "points", "wins", "losses", "otLosses", "gamesStarted", "shutouts", "savePct", "goalsAgainstAverage", "saves", "shotsAgainst", "shots", "shootingPct", "plusMinus", "penaltyMinutes", "pointsPerGame", "timeOnIcePerGame", "ppGoals", "ppPoints", "faceoffWinPct")
COUNT_FIELDS = set(STAT_FIELDS) - {"savePct", "goalsAgainstAverage", "shootingPct", "pointsPerGame", "timeOnIcePerGame", "faceoffWinPct"}

def fetch_stats(kind, season):
    """Fetch one complete, regular-season summary, rejecting unstable pages."""
    base = (
        "https://api.nhle.com/stats/rest/en/" + kind
        + "/summary?limit=100&sort=%5B%7B%22property%22%3A%22playerId%22%2C%22direction%22%3A%22ASC%22%7D%5D"
        + "&cayenneExp=seasonId%3D" + str(season) + "%20and%20gameTypeId%3D2"
    )
    rows, total, last_id = {}, None, -1
    while total is None or len(rows) < total:
        result = json.loads(subprocess.run(
            ["curl", "-fsSL", "--retry", "3", "--retry-all-errors", "--max-time", "60", base + "&start=" + str(len(rows))],
            capture_output=True, check=True,
        ).stdout)
        batch, count = result.get("data"), result.get("total")
        if (not isinstance(batch, list) or type(count) is not int or count < 0
                or (total is not None and count != total)
                or (not batch and count != 0)):
            raise ValueError("Incomplete " + kind + " statistics")
        total = count
        for row in batch:
            if not isinstance(row, dict):
                raise ValueError("Invalid statistics record")
            pid = row.get("playerId")
            if type(pid) is not int or pid <= last_id or row.get("seasonId") != season:
                raise ValueError("Invalid, duplicate, unsorted or wrong-season statistics record")
            values = {field: row.get(field) for field in STAT_FIELDS}
            if any(value is not None and (type(value) not in (int, float) or not math.isfinite(value) or (field != "plusMinus" and value < 0) or (field in COUNT_FIELDS and type(value) is not int)) for field, value in values.items()):
                raise ValueError("Invalid statistics value")
            rows[pid] = {"season": season, **values}
            last_id = pid
        if len(rows) > total:
            raise ValueError("Incomplete " + kind + " statistics")
    return rows



def journey_from_rows(rows):
    """Build season-based stints without claiming intra-season transfer order."""
    fields = ("gamesPlayed", "goals", "assists", "points", "wins", "shutouts", "savePct", "goalsAgainstAverage")
    aliases = {"savePct": "savePctg", "goalsAgainstAverage": "goalsAgainstAvg"}
    national_leagues = re.compile(r"^(WC|WJC|WJ18|OG|Olympic|EHT|4 Nations|World Cup)", re.I)
    national_names = {x[0].casefold() for x in COUNTRIES.values()} | {"czech republic", "russia", "soviet union"}
    grouped = {}
    for index, row in enumerate(rows):
        season, league, name = row["season"], row["leagueAbbrev"], text(row["teamName"])
        kind = row.get("gameTypeId")
        national_name = re.sub(r"\s+(?:Selects\s*)?U\d+.*$", "", name, flags=re.I).casefold()
        if kind not in (2, 3) or (league != "NHL" and (national_leagues.match(league) or league.casefold() in {"tv-pucken", "mmcr", "odm"} or national_name in national_names)):
            continue
        values = {field: row.get(aliases.get(field, field)) for field in fields}
        if any(v is not None and (type(v) not in (int, float) or not math.isfinite(v) or v < 0 or (k not in ("savePct", "goalsAgainstAverage") and type(v) is not int)) for k, v in values.items()):
            raise ValueError("Invalid journey statistics")
        record = grouped.setdefault((name, league, season), {"index": index, 2: [], 3: []})
        if values not in record[kind]:
            record[kind].append(values)
    seasons = {}
    for name, league, season in grouped:
        seasons.setdefault(season, set()).add((name, league))
    by_club = {}
    for (name, league, season), record in grouped.items():
        selected = record[2]
        # Conflicting duplicate rows cannot safely be added or selected.
        values = {field: selected[0][field] if selected and all(r[field] == selected[0][field] for r in selected) else None for field in fields}
        by_club.setdefault((name, league), []).append((season, record["index"], values))
    stints = []
    for (name, league), entries in by_club.items():
        entries.sort()
        runs = []
        for entry in entries:
            if not runs or entry[0] != runs[-1][-1][0] + 10001:
                runs.append([])
            runs[-1].append(entry)
        for run in runs:
            years = [r[0] for r in run]
            identity = hashlib.sha256(json.dumps([name, league, years[0]], ensure_ascii=False).encode()).hexdigest()[:16]
            stop = {"id": identity, "name": name, "league": league, "firstSeason": years[0], "lastSeason": years[-1], "seasons": years}
            for field in fields:
                values = [r[2][field] for r in run]
                stop[field] = (values[0] if len(values) == 1 else None) if field in ("savePct", "goalsAgainstAverage") else (sum(values) if all(v is not None for v in values) else None)
            stop["orderUncertain"] = any(len(seasons[y]) > 1 for y in years)
            stints.append((years[0], run[0][1], stop))
    # A short development stint should precede a longer overlapping NHL stint.
    # This is presentation order, not a claim about exact transfer dates.
    league_order = {"AHL": 0, "NHL": 2}
    club_key = lambda name: re.sub(r"[^a-z0-9]", "", norm(name))
    clubs_by_season = {year: {club_key(name) for name, _ in clubs} for year, clubs in seasons.items()}
    # When ending seasons tie, place the club retained next season second.
    # Match the club name across league changes, without inferring dates.
    continues = lambda stop: club_key(stop["name"]) in clubs_by_season.get(stop["lastSeason"] + 10001, set())
    return [stop for _, _, stop in sorted(stints, key=lambda x: (x[2]["lastSeason"], continues(x[2]), league_order.get(x[2]["league"], 1), x[0], x[1]))]


def career_from_landing(data, pid):
    if not isinstance(data, dict) or data.get("playerId") != pid or not isinstance(data.get("seasonTotals"), list) or not isinstance(data.get("careerTotals"), dict):
        raise ValueError("Invalid player landing")
    totals = data["careerTotals"].get("regularSeason")
    fields = ("gamesPlayed", "goals", "assists", "points", "wins", "shutouts", "savePct", "goalsAgainstAverage")
    if totals is not None:
        if not isinstance(totals, dict):
            raise ValueError("Invalid career totals")
        totals = {field: totals.get({"savePct": "savePctg", "goalsAgainstAverage": "goalsAgainstAvg"}.get(field, field)) for field in fields}
        if any(v is not None and (type(v) not in (int, float) or not math.isfinite(v) or v < 0 or (k not in ("savePct", "goalsAgainstAverage") and type(v) is not int)) for k, v in totals.items()):
            raise ValueError("Invalid career totals")
    seasons, nhl, clubs = set(), {}, {}
    national_leagues = re.compile(r"^(WC|WJC|WJ18|OG|Olympic|EHT|4 Nations|World Cup)", re.I)
    national_names = {x[0].casefold() for x in COUNTRIES.values()} | {"czech republic", "russia", "soviet union"}
    for row in data["seasonTotals"]:
        if not isinstance(row, dict):
            raise ValueError("Invalid career season")
        season, league, name = row.get("season"), row.get("leagueAbbrev"), text(row.get("teamName"))
        if type(season) is not int or season < 19001901 or season % 10000 != season // 10000 + 1 or not isinstance(league, str) or not league or not isinstance(name, str) or not name:
            raise ValueError("Invalid career season")
        game_type = row.get("gameTypeId")
        if game_type not in (2, 3):
            continue
        gp = row.get("gamesPlayed")
        if gp is not None and (type(gp) is not int or gp < 0):
            raise ValueError("Invalid career games played")
        if league == "NHL":
            if game_type == 2 and gp is not None and gp > 0:
                seasons.add(season)
            target, key = nhl, name
        else:
            if national_leagues.match(league) or re.sub(r"\s+U\d+.*$", "", name, flags=re.I).casefold() in national_names:
                continue
            target, key = clubs, (name, league)
        if key not in target:
            target[key] = [season, season]
        else:
            target[key] = [min(target[key][0], season), max(target[key][1], season)]
    return {"nhlSeasons": len(seasons), "firstNhlSeason": min(seasons) if seasons else None, "totals": totals,
            "nhlTeams": [{"name": name, "firstSeason": bounds[0], "lastSeason": bounds[1]} for name, bounds in sorted(nhl.items(), key=lambda item: (item[1][0], item[1][1], item[0]))],
            "otherClubs": [{"name": name, "league": league, "firstSeason": bounds[0], "lastSeason": bounds[1]} for (name, league), bounds in sorted(clubs.items(), key=lambda item: (item[1][0], item[1][1], item[0]))],
            "journey": journey_from_rows(data["seasonTotals"])}


def enrich_careers(state, old):
    players = [p for p in state["players"] if p["nationality"] not in ("CAN", "USA")]
    previous = {p["id"]: p for p in old.get("players", [])}
    archived = {p["id"]: p for p in old.get("archivedPlayers", [])}
    known = {**archived, **previous}
    def request(player):
        try:
            data = fetch("player/" + str(player["id"]) + "/landing")
            career = career_from_landing(data, player["id"])
            return career, data, False
        except (ValueError, TypeError, KeyError, subprocess.SubprocessError, OSError):
            return known.get(player["id"], {}).get("career"), None, True
    failures = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for player, (career, landing, failed) in zip(players, pool.map(request, players)):
            draft = landing.get("draftDetails") if isinstance(landing, dict) else None
            if isinstance(landing, dict):
                fallback = profile({"birthDate": landing.get("birthDate"), "shootsCatches": landing.get("shootsCatches"), "draft": draft}, player["id"])
                for field in ("birthDate", "shootsCatches"):
                    if player["profile"].get(field) is None:
                        player["profile"][field] = fallback[field]
                if player["profile"].get("draft") is None:
                    player["profile"]["draft"] = fallback["draft"]
                elif fallback["draft"]:
                    for field in ("year", "round", "overallPick"):
                        if player["profile"]["draft"].get(field) is None:
                            player["profile"]["draft"][field] = fallback["draft"].get(field)
            if isinstance(career, dict) and "journey" not in career:
                career = {**career, "journey": []}
            player["career"] = career
            if failed:
                prior = profile(previous.get(player["id"], {}).get("profile"), player["id"])
                for field in ("birthDate", "shootsCatches"):
                    if player["profile"].get(field) is None:
                        player["profile"][field] = prior[field]
                prior_draft = prior["draft"]
                current_draft = player["profile"].get("draft")
                if current_draft is None:
                    player["profile"]["draft"] = prior_draft
                elif prior_draft:
                    fields = ("year", "round", "overallPick")
                    compatible = all(current_draft.get(k) is None or prior_draft.get(k) is None or current_draft[k] == prior_draft[k] for k in fields)
                    if compatible:
                        for field in fields:
                            if current_draft.get(field) is None:
                                current_draft[field] = prior_draft.get(field)
                        if current_draft.get("teamAbbrev") is None and prior_draft.get("teamAbbrev"):
                            current_draft["teamAbbrev"] = prior_draft["teamAbbrev"]
            if isinstance(draft, dict) and player["profile"].get("draft") and isinstance(draft.get("teamAbbrev"), str) and re.fullmatch(r"[A-Z]{3}", draft["teamAbbrev"]):
                player["profile"]["draft"]["teamAbbrev"] = draft["teamAbbrev"]
            failures += failed
    if failures:
        state["quality"]["warnings"].append(f"Career history unavailable for {failures} player(s); prior history retained when available.")
    return failures

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument(
        "--geonames", help="local GeoNames cities500.zip for cache enrichment"
    )
    args = parser.parse_args()
    arenas = read(DATA / "arenas.json", {})
    old = read(DATA / "roster_state.json", read(OUT / "dataset.json", {}))
    cache = read(DATA / "birthplaces.json", {})
    overrides = read(DATA / "player_overrides.json", {})
    place_overrides = read(DATA / "birthplace_overrides.json", {"places": {}})
    standings = fetch("standings/now")
    codes = [text(x.get("teamAbbrev")) for x in standings.get("standings", [])]
    if len(codes) != 32 or len(set(codes)) != 32 or set(codes) != set(arenas):
        raise ValueError("Incomplete standings or unknown team")
    feeds = {"standings": standings}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for code, roster in zip(
            codes, pool.map(lambda c: fetch("roster/" + c + "/current"), codes)
        ):
            feeds[code] = roster
    season = next(iter({x["seasonId"] for x in standings["standings"]}))
    current_bios = {kind: fetch_bios(kind, season) for kind in ("skater", "goalie")}
    bios = {}
    use_previous = len(current_bios["skater"]) < 300 or len(current_bios["goalie"]) < 20
    if use_previous:
        # Early in a season, supplement players without games using last season.
        for kind in ("skater", "goalie"):
            bios.update(fetch_bios(kind, season - 10001))
    for rows in current_bios.values():
        bios.update(rows)
    stats = {}
    for kind in ("skater", "goalie"):
        records = fetch_stats(kind, season)
        if stats.keys() & records.keys():
            raise ValueError("Player appears in both statistics feeds")
        stats.update(records)
    state = build(
        feeds,
        arenas,
        overrides,
        old,
        cache,
        geoindex(args.geonames) if args.geonames else None,
        bios,
        place_overrides,
        stats,
    )
    enrich_careers(state, old)
    previous_players = {p["id"]: p for p in old.get("archivedPlayers", []) + old.get("players", [])}
    for player in state["players"]:
        prior = previous_players.get(player["id"])
        if prior and {k: v for k, v in player.items() if k != "lastSeen"} == {k: v for k, v in prior.items() if k != "lastSeen"}:
            player["lastSeen"] = prior["lastSeen"]
    if use_previous:
        state["quality"]["warnings"].append(
            "Early-season nationality records include prior-season NHL bios where current-season bios are unavailable."
        )
    if {k: v for k, v in state.items() if k not in ("updatedAt", "observedAt", "observedPlayerIds")} == {
        k: v for k, v in old.items() if k not in ("updatedAt", "observedAt", "observedPlayerIds")
    }:
        state["updatedAt"] = old["updatedAt"]
    # Observation metadata is internal and must not churn public material timestamps.
    state["observedAt"] = stamp()
    state["observedPlayerIds"] = sorted(
        p["id"] for code in codes for group in ("forwards", "defensemen", "goalies")
        for p in feeds[code][group]
    )
    dataset = dict(state)
    dataset.pop("observedAt")
    dataset.pop("observedPlayerIds")
    dataset["players"] = [
        p for p in state["players"] if p["nationality"] not in ("CAN", "USA")
    ]
    dataset["quality"] = dict(state["quality"])
    dataset["quality"].update(
        unmappedBirthplaces=sum(p["birthplace"] is None for p in dataset["players"]),
        unverifiedNationalities=sum(
            p["nationalityBasis"] == "birth-country" for p in dataset["players"]
        ),
        retainedPlayers=sum(
            p["rosterSource"] == "retained" for p in dataset["players"]
        ),
    )
    previous_public = read(OUT / "dataset.json", {})
    if {k: v for k, v in dataset.items() if k != "updatedAt"} == {
        k: v for k, v in previous_public.items() if k != "updatedAt"
    }:
        dataset["updatedAt"] = previous_public["updatedAt"]
    files = {OUT / name: encode(content) for name, content in outputs(dataset).items()}
    place_overrides, review = quality_review(dataset, place_overrides)
    files[DATA / "birthplace_overrides.json"] = encode(place_overrides)
    files[DATA / "quality_review.json"] = encode(review)
    files[DATA / "birthplaces.json"] = encode(cache)
    files[DATA / "roster_state.json"] = encode(state)
    changed = [p for p, b in files.items() if not p.exists() or p.read_bytes() != b]
    if not args.check:
        for p in changed:
            atomic(p, files[p])
    print(
        json.dumps(
            {
                "changed": bool(changed),
                "players": len(dataset["players"]),
                "teams": len(dataset["teams"]),
                "quality": dataset["quality"],
            }
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
