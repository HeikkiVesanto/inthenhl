import copy, importlib.util, json, pathlib, unittest
from unittest.mock import patch

p = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "ingest.py"
spec = importlib.util.spec_from_file_location("ingest", p)
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def fixture():
    arenas = {
        f"T{i:02}": {"arena": "Arena", "coordinates": [0, 0], "color": "#000000"}
        for i in range(32)
    }
    rows = [
        {
            "teamAbbrev": {"default": c},
            "teamName": {"default": c},
            "placeName": {"default": c},
            "seasonId": 20262027,
        }
        for c in arenas
    ]
    feeds = {"standings": {"standings": rows}}
    for i, c in enumerate(arenas):
        feeds[c] = {
            "forwards": [
                {
                    "id": i * 100 + j,
                    "firstName": {"default": "Player"},
                    "lastName": {"default": str(j)},
                    "positionCode": "C",
                    "birthCity": {"default": "Helsinki"},
                    "birthCountry": "FIN",
                }
                for j in range(15)
            ],
            "defensemen": [],
            "goalies": [],
        }
    return feeds, arenas


class PipelineTests(unittest.TestCase):
    def test_missing_city_keeps_player_without_country_wide_pin(self):
        feeds, arenas = fixture()
        roster = feeds["T00"]["forwards"]
        del roster[0]["birthCity"]
        roster[1]["birthCity"] = {"default": None}
        cache = {"||fin": {"coordinates": [25, 60]}}
        state = m.build(feeds, arenas, {}, {}, cache)
        players = state["players"][:2]
        self.assertEqual([p["id"] for p in players], [0, 1])
        for player in players:
            self.assertEqual(player["birthCity"], "")
            self.assertIsNone(player["birthplace"])
        manual, report = m.quality_review({"players": players}, {})
        self.assertEqual(manual["places"], {})
        self.assertEqual([p["placeKey"] for p in report["unmappedBirthplaces"]], [None, None])

    def test_required_roster_fields_still_rejected_when_missing(self):
        for field in ("id", "positionCode", "birthCountry"):
            with self.subTest(field=field):
                feeds, arenas = fixture()
                del feeds["T00"]["forwards"][0][field]
                with self.assertRaisesRegex(ValueError, "Malformed player .* in T00"):
                    m.build(feeds, arenas, {}, {}, {})

    def test_partial_and_collapse_rejected(self):
        f, a = fixture()
        del f["T00"]["goalies"]
        with self.assertRaises(ValueError):
            m.build(f, a, {}, {}, {})
        f, a = fixture()
        f["T00"]["forwards"] = []
        with self.assertRaises(ValueError):
            m.build(f, a, {}, {}, {})

    def test_duplicates_and_trade(self):
        f, a = fixture()
        f["T01"]["forwards"][0]["id"] = 0
        with self.assertRaises(ValueError):
            m.build(f, a, {}, {}, {})
        f, a = fixture()
        old = m.build(f, a, {}, {}, {})
        player = f["T00"]["forwards"].pop()
        f["T00"]["forwards"].append(dict(player, id=99999))
        f["T01"]["forwards"].append(player)
        new = m.build(f, a, {}, old, {})
        self.assertEqual(
            next(p for p in new["players"] if p["id"] == 14)["team"], "T01"
        )

    def test_retention_and_sourced_override(self):
        f, a = fixture()
        old = m.build(f, a, {}, {}, {})
        f["T00"]["forwards"].pop()
        f["T00"]["forwards"].append(dict(f["T00"]["forwards"][0], id=99999))
        new = m.build(
            f,
            a,
            {
                "players": {
                    "0": {
                        "nationality": "SWE",
                        "rosterStatus": "LTIR",
                        "source": "https://example.org/source",
                    }
                }
            },
            old,
            {},
        )
        self.assertEqual(
            next(p for p in new["archivedPlayers"] if p["id"] == 14)["rosterStatus"], "UNKNOWN"
        )
        p = next(p for p in new["players"] if p["id"] == 0)
        self.assertEqual(
            (p["nationality"], p["birthCountry"], p["rosterStatus"]),
            ("SWE", "FIN", "LTIR"),
        )
        with self.assertRaises(ValueError):
            m.build(f, a, {"players": {"0": {"nationality": "SWE"}}}, old, {})

    def test_archive_last_observation_and_return(self):
        feeds, arenas = fixture()
        old = m.build(feeds, arenas, {}, {}, {})
        old["observedAt"] = "2026-12-10T00:00:00Z"
        old["observedPlayerIds"] = [14]
        original = copy.deepcopy(next(p for p in old["players"] if p["id"] == 14))
        departed = feeds["T00"]["forwards"].pop()
        feeds["T00"]["forwards"].append(dict(departed, id=99999))
        result = m.build(feeds, arenas, {}, old, {})
        archived = next(p for p in result["archivedPlayers"] if p["id"] == 14)
        original["lastSeen"] = old["observedAt"]
        self.assertEqual(archived, original)
        self.assertEqual(m.build(feeds, arenas, {}, result, {}), result)
        feeds["T00"]["forwards"][-1] = departed
        returned = m.build(feeds, arenas, {}, result, {})
        self.assertTrue(any(p["id"] == 14 for p in returned["players"]))
        self.assertFalse(any(p["id"] == 14 for p in returned["archivedPlayers"]))

    def test_sourced_injury_keeps_absent_player_active(self):
        feeds, arenas = fixture()
        old = m.build(feeds, arenas, {}, {}, {})
        feeds["T00"]["forwards"][-1]["id"] = 99999
        overrides = {"players": {"14": {"rosterStatus": "IR", "source": "https://example.org"}}}
        result = m.build(feeds, arenas, overrides, old, {})
        self.assertEqual(next(p for p in result["players"] if p["id"] == 14)["rosterStatus"], "IR")
        self.assertFalse(any(p["id"] == 14 for p in result["archivedPlayers"]))

    def test_stats_nationality_and_override_precedence(self):
        f, a = fixture()
        result = m.build(
            f,
            a,
            {"players": {"0": {"nationality": "SWE", "source": "https://example.org"}}},
            {},
            {},
            bios={0: "CAN", 1: "SWE"},
        )
        byid = {p["id"]: p for p in result["players"]}
        self.assertEqual(
            (byid[0]["nationality"], byid[0]["nationalityBasis"]), ("SWE", "verified")
        )
        self.assertEqual(
            (byid[1]["nationality"], byid[1]["nationalityBasis"]),
            ("SWE", "nhl-nationality"),
        )
        self.assertEqual(byid[2]["nationalityBasis"], "birth-country")

    def test_invalid_coordinates_and_expired_override(self):
        f, a = fixture()
        bad = copy.deepcopy(a)
        bad["T00"]["coordinates"] = [float("nan"), 0]
        with self.assertRaises(ValueError):
            m.build(f, bad, {}, {}, {})
        with self.assertRaises(ValueError):
            m.build(f, a, {}, {}, {"x": {"coordinates": [181, 0]}})
        with self.assertRaises(ValueError):
            m.build(
                f,
                a,
                {
                    "players": {
                        "0": {
                            "source": "https://example.org",
                            "player": {"birthplace": [0, 91]},
                        }
                    }
                },
                {},
                {},
            )
        result = m.build(
            f,
            a,
            {
                "players": {
                    "0": {
                        "rosterStatus": "IR",
                        "validUntil": "2000-01-01",
                        "source": "https://example.org",
                    }
                }
            },
            {},
            {},
        )
        player = next(p for p in result["players"] if p["id"] == 0)
        self.assertEqual(player["rosterStatus"], "UNKNOWN")
        self.assertTrue(
            any("requires review" in w for w in result["quality"]["warnings"])
        )
        self.assertEqual(
            next(p for p in result["players"] if p["id"] == 1)["rosterStatus"],
            "UNKNOWN",
        )

    def test_bios_pagination_rejects_duplicate_and_accepts_empty(self):
        class Result:
            def __init__(self, value):
                self.stdout = json.dumps(value).encode()

        duplicate = {
            "data": [
                {"playerId": 1, "nationalityCode": "FIN"},
                {"playerId": 1, "nationalityCode": "FIN"},
            ],
            "total": 2,
        }
        with patch.object(m.subprocess, "run", return_value=Result(duplicate)):
            with self.assertRaises(ValueError):
                m.fetch_bios("skater", 20262027)
        with patch.object(
            m.subprocess, "run", return_value=Result({"data": [], "total": 0})
        ):
            self.assertEqual(m.fetch_bios("goalie", 20262027), {})
        with patch.object(m.subprocess, "run", return_value=Result({"data": []})):
            with self.assertRaises(ValueError):
                m.fetch_bios("goalie", 20262027)

    def test_regular_season_report_queries(self):
        from urllib.parse import parse_qs, urlsplit

        for fetch, report in [(m.fetch_bios, "bios"), (m.fetch_stats, "summary")]:
            for kind in ("goalie", "skater"):
                with self.subTest(kind=kind, report=report), patch.object(m.subprocess, "run") as run:
                    run.return_value.stdout = b'{"data":[],"total":0}'
                    fetch(kind, 20252026)
                    url = urlsplit(run.call_args.args[0][-1])
                    self.assertTrue(url.path.endswith(f"/{kind}/{report}"))
                    query = parse_qs(url.query)
                    self.assertEqual(query["isGame"], ["false"])
                    self.assertEqual(query["isAggregate"], ["false"])
                    self.assertEqual(query["cayenneExp"], [
                        "gameTypeId=2 and seasonId<=20252026 and seasonId>=20252026"
                    ])

    def test_statistics_current_and_retained_players(self):
        feeds, arenas = fixture()
        old = m.build(feeds, arenas, {}, {}, {}, stats={14: {"season": 20252026, "gamesPlayed": 3, "goals": 1, "assists": 0, "points": 1}})
        feeds["T00"]["forwards"].pop()
        feeds["T00"]["forwards"].append(dict(feeds["T00"]["forwards"][0], id=99999))
        current = {"season": 20262027, "gamesPlayed": 5, "goals": 0, "assists": 2, "points": 2}
        result = m.build(feeds, arenas, {}, old, {}, stats={0: current})
        players = {p["id"]: p for p in result["players"]}
        self.assertEqual(players[0]["stats"], current)
        self.assertIsNone(players[1]["stats"])
        self.assertNotIn(14, players)
        self.assertEqual(next(p for p in result["archivedPlayers"] if p["id"] == 14)["stats"]["season"], 20252026)

    def test_statistics_pagination_and_validation(self):
        class Result:
            def __init__(self, value):
                self.stdout = json.dumps(value).encode()
        row = {"playerId": 1, "seasonId": 20262027, "gamesPlayed": 2, "goals": 0, "assists": None, "points": 1}
        pages = [Result({"data": [row], "total": 2}), Result({"data": [dict(row, playerId=2)], "total": 2})]
        with patch.object(m.subprocess, "run", side_effect=pages) as run:
            records = m.fetch_stats("skater", 20262027)
        self.assertEqual(records[1], {"season": 20262027, **{k: ({"gamesPlayed": 2, "goals": 0, "points": 1}.get(k)) for k in m.STAT_FIELDS}})
        self.assertIn("start=1", run.call_args.args[0][-1])
        for bad in [dict(row, goals=-1), dict(row, gamesPlayed=True), dict(row, points=1.5), dict(row, seasonId=20252026)]:
            with self.subTest(bad=bad), patch.object(m.subprocess, "run", return_value=Result({"data": [bad], "total": 1})), self.assertRaises(ValueError):
                m.fetch_stats("skater", 20262027)
        for pages in [
            [{"data": [row], "total": 2}, {"data": [row], "total": 2}],
            [{"data": [row], "total": 2}, {"data": [], "total": 2}],
            [{"data": [row], "total": 2}, {"data": [dict(row, playerId=2)], "total": 3}],
        ]:
            with self.subTest(pages=pages), patch.object(m.subprocess, "run", side_effect=[Result(p) for p in pages]), self.assertRaises(ValueError):
                m.fetch_stats("goalie", 20262027)
        with patch.object(m.subprocess, "run", return_value=Result({"data": [], "total": 0})):
            self.assertEqual(m.fetch_stats("goalie", 20262027), {})

    def test_bootstrap_does_not_override_trade_or_exclusion(self):
        f, a = fixture()
        original = m.build(f, a, {}, {}, {})
        traded = copy.deepcopy(original)
        player = next(p for p in traded["players"] if p["id"] == 0)
        player["team"] = "T01"
        f["T00"]["forwards"][0]["id"] = 99999
        bootstrap = copy.deepcopy(player)
        bootstrap["team"] = "T00"
        bootstrap["rosterStatus"] = "IR"
        override = {
            "source": "https://example.org",
            "rosterStatus": "IR",
            "validUntil": "2000-01-01",
            "player": bootstrap,
        }
        result = m.build(f, a, {"players": {"0": override}}, traded, {})
        result_player = next(p for p in result["archivedPlayers"] if p["id"] == 0)
        self.assertEqual(
            (
                result_player["team"],
                result_player["rosterStatus"],
                result_player["rosterSource"],
            ),
            ("T01", "UNKNOWN", "current-roster"),
        )
        override["validUntil"] = "2999-01-01"
        same = m.build(f, a, {"players": {"0": override}}, original, {})
        self.assertEqual(
            next(p for p in same["players"] if p["id"] == 0)["rosterStatus"], "IR"
        )
        still_traded = m.build(f, a, {"players": {"0": override}}, traded, {})
        self.assertEqual(
            next(p for p in still_traded["archivedPlayers"] if p["id"] == 0)["team"], "T01"
        )
        excluded = m.build(
            f,
            a,
            {
                "players": {"0": override},
                "exclusions": {"0": {"source": "https://example.org"}},
            },
            {},
            {},
        )
        self.assertFalse(any(p["id"] == 0 for p in excluded["players"]))
        f["T01"]["forwards"][0]["id"] = 0
        moved = m.build(f, a, {"players": {"0": override}}, original, {})
        result_player = next(p for p in moved["players"] if p["id"] == 0)
        self.assertEqual(
            (result_player["team"], result_player["rosterStatus"]), ("T01", "UNKNOWN")
        )

    def test_antimeridian(self):
        lines = m.route([170, 50], [-170, 50])["coordinates"]
        self.assertEqual(len(lines), 2)
        self.assertTrue(
            all(
                abs(a[0] - b[0]) <= 180
                for line in lines
                for a, b in zip(line, line[1:])
            )
        )

    def test_stable_timestamps(self):
        f, a = fixture()
        old = m.build(f, a, {}, {}, {})
        self.assertEqual(m.build(f, a, {}, old, {}), old)


class ProfileTests(unittest.TestCase):
    def test_roster_values_and_retained_values(self):
        feeds, arenas = fixture()
        image = "https://assets.nhle.com/mugs/nhl/20262027/DAL/0.png"
        feeds["T00"]["forwards"][0].update(headshot=image, heightInCentimeters=191, weightInKilograms=95)
        old = m.build(feeds, arenas, {}, {}, {})
        self.assertEqual(old["players"][0]["profile"], {"headshot": image, "heightCm": 191, "weightKg": 95, "birthDate": None, "shootsCatches": None, "draft": None})
        feeds["T00"]["forwards"][0]["id"] = 99999
        retained = m.build(feeds, arenas, {}, old, {})
        self.assertEqual(next(p for p in retained["archivedPlayers"] if p["id"] == 0)["profile"], old["players"][0]["profile"])
        self.assertEqual(next(p for p in retained["players"] if p["id"] == 1)["profile"], {"headshot": None, "heightCm": None, "weightKg": None, "birthDate": None, "shootsCatches": None, "draft": None})

    def test_invalid_values_become_null(self):
        for image in ("http://assets.nhle.com/mugs/nhl/20262027/DAL/1.png", "https://assets.nhle.com.evil.test/mugs/nhl/20262027/DAL/1.png", "https://assets.nhle.com/mugs/nhl/20262027/DAL/2.png", None):
            self.assertEqual(m.profile({"headshot": image, "heightCm": True, "weightKg": float("nan")}, 1), {"headshot": None, "heightCm": None, "weightKg": None, "birthDate": None, "shootsCatches": None, "draft": None})
        self.assertEqual(m.profile({"heightCm": 251, "weightKg": -1}, 1), {"headshot": None, "heightCm": None, "weightKg": None, "birthDate": None, "shootsCatches": None, "draft": None})


class CareerTests(unittest.TestCase):
    def test_journey_continuing_club_follows_same_season_team(self):
        def row(team, league, season):
            return {"teamName": {"default": team}, "leagueAbbrev": league, "season": season, "gameTypeId": 2}
        rows = [row("New club", "NHL", 20202021), row("New club", "NHL", 20212022), row("Old club", "NHL", 20192020), row("Old club", "NHL", 20202021)]
        self.assertEqual([s["name"] for s in m.journey_from_rows(rows)], ["Old club", "New club"])
        # A league change can leave both earlier stints ending the same season.
        rows[1] = row("New club", "Junior", 20212022)
        self.assertEqual([s["name"] for s in m.journey_from_rows(rows)], ["Old club", "New club", "New club"])

    def test_journey_shorter_ending_stints_precede_long_overlapping_nhl_stint(self):
        def row(team, league, season):
            return {"teamName": {"default": team}, "leagueAbbrev": league, "season": season, "gameTypeId": 2, "gamesPlayed": 1}
        rows = [row("Colorado", "NHL", season) for season in (20152016, 20162017, 20172018)]
        rows += [row("San Antonio", "AHL", 20152016), row("San Antonio Rampage", "AHL", 20162017)]
        stops = m.journey_from_rows(rows)
        self.assertEqual([s["name"] for s in stops], ["San Antonio", "San Antonio Rampage", "Colorado"])
        self.assertEqual(stops[-1]["seasons"], [20152016, 20162017, 20172018])
        self.assertEqual(stops[-1]["gamesPlayed"], 3)
        self.assertTrue(all(s["orderUncertain"] for s in stops))

    def test_journey_ahl_precedes_nhl_when_ending_season_ties(self):
        rows = [{"teamName": {"default": team}, "leagueAbbrev": league, "season": 20152016, "gameTypeId": 2} for team, league in [("NHL first in feed", "NHL"), ("AHL second in feed", "AHL")]]
        self.assertEqual([s["league"] for s in m.journey_from_rows(rows)], ["AHL", "NHL"])

    def test_journey_returns_overlaps_duplicates_and_missing_stats(self):
        def row(team, season, kind=2, **stats):
            return {"teamName": {"default": team}, "leagueAbbrev": "NHL", "season": season, "gameTypeId": kind, **stats}
        rows = [row("A", 20192020, gamesPlayed=5, goals=0), row("A", 20192020, gamesPlayed=5, goals=0),
                row("A", 20192020, 3, gamesPlayed=99, goals=9), row("B", 20202021, gamesPlayed=4),
                row("C", 20202021, gamesPlayed=3), row("A", 20212022, gamesPlayed=6),
                row("A", 20222023, gamesPlayed=7), row("D", 20232024, 3, gamesPlayed=2)]
        stops = m.career_from_landing({"playerId": 1, "seasonTotals": rows, "careerTotals": {}}, 1)["journey"]
        self.assertEqual([x["name"] for x in stops], ["A", "B", "C", "A", "D"])
        self.assertEqual(stops[0]["gamesPlayed"], 5)
        self.assertEqual(stops[0]["goals"], 0)
        self.assertIsNone(stops[0]["assists"])
        self.assertTrue(stops[1]["orderUncertain"] and stops[2]["orderUncertain"])
        self.assertEqual(stops[3]["seasons"], [20212022, 20222023])
        self.assertEqual(stops[3]["gamesPlayed"], 13)
        self.assertIsNone(stops[3]["savePct"])
        self.assertIsNone(stops[4]["gamesPlayed"])
        self.assertNotEqual(stops[0]["id"], stops[3]["id"])

    def test_journey_playoff_only_and_representative_teams(self):
        def row(team, league, season, kind, games):
            return {"teamName": {"default": team}, "leagueAbbrev": league, "season": season, "gameTypeId": kind, "gamesPlayed": games}
        rows = [row("Club", "NHL", 20192020, 2, 10), row("Club", "NHL", 20202021, 3, 5),
                row("Other", "NHL", 20212022, 3, 8), row("Sweden Selects U13", "Youth", 20162017, 2, 3),
                row("Finland Selects U13", "Youth", 20162017, 2, 3), row("Regional", "TV-Pucken", 20172018, 2, 3),
                row("Regional", "MMCR", 20172018, 2, 3), row("Regional", "ODM", 20172018, 2, 3),
                row("Club Selects U13", "Youth", 20182019, 2, 3)]
        stops = m.career_from_landing({"playerId": 1, "seasonTotals": rows, "careerTotals": {}}, 1)["journey"]
        self.assertEqual([x["name"] for x in stops], ["Club Selects U13", "Club", "Other"])
        self.assertEqual(stops[1]["seasons"], [20192020, 20202021])
        self.assertIsNone(stops[1]["gamesPlayed"])
        self.assertIsNone(stops[2]["gamesPlayed"])

    def test_history_deduplicates_and_counts_distinct_nhl_seasons(self):
        def row(team, league, season, kind=2, games=5):
            return {"teamName": {"default": team}, "leagueAbbrev": league, "season": season, "gameTypeId": kind, "gamesPlayed": games}
        data = {"playerId": 1, "careerTotals": {"regularSeason": {"gamesPlayed": 12, "goals": 0, "savePctg": 0.9, "goalsAgainstAvg": 2.5}}, "seasonTotals": [row("A", "NHL", 20202021), row("A", "NHL", 20202021, 3), row("B", "NHL", 20202021), row("A", "NHL", 20212022, games=0), row("TPS", "Finland", 20192020), row("TPS", "Finland", 20192020, 3), row("Finland", "WC", 20202021)]}
        career = m.career_from_landing(data, 1)
        self.assertEqual((career["nhlSeasons"], career["firstNhlSeason"]), (1, 20202021))
        self.assertEqual(career["totals"]["goals"], 0)
        self.assertIsNone(career["totals"]["wins"])
        self.assertEqual((career["totals"]["savePct"], career["totals"]["goalsAgainstAverage"]), (0.9, 2.5))
        self.assertEqual(career["nhlTeams"][1], {"name": "A", "firstSeason": 20202021, "lastSeason": 20212022})
        self.assertEqual(career["otherClubs"], [{"name": "TPS", "league": "Finland", "firstSeason": 20192020, "lastSeason": 20192020}])
        with self.assertRaises(ValueError):
            m.career_from_landing(data, 2)

    def test_profile_validation(self):
        profile = m.profile({"birthDate": "2000-02-29", "shootsCatches": "L", "draft": {"year": 2020, "round": 1, "overallPick": 0}}, 1)
        self.assertEqual(profile["birthDate"], "2000-02-29")
        self.assertEqual(profile["draft"], {"year": 2020, "round": 1, "overallPick": None})
        self.assertIsNone(m.profile({"birthDate": "2001-02-29", "shootsCatches": "X"}, 1)["birthDate"])

    def test_landing_fills_missing_bio(self):
        player = {"id": 1, "nationality": "FIN", "profile": {"draft": None, "birthDate": None, "shootsCatches": None}}
        state = {"players": [player], "quality": {"warnings": []}}
        landing = {"playerId": 1, "seasonTotals": [], "careerTotals": {}, "birthDate": "2000-01-02", "shootsCatches": "R", "draftDetails": {"year": 2020, "round": 2, "overallPick": 40, "teamAbbrev": "DAL"}}
        with patch.object(m, "fetch", return_value=landing):
            m.enrich_careers(state, {})
        self.assertEqual(player["profile"]["birthDate"], "2000-01-02")
        self.assertEqual(player["profile"]["draft"]["teamAbbrev"], "DAL")

    def test_failure_retains_history_and_warns(self):
        player = {"id": 1, "nationality": "FIN", "profile": {"draft": None}}
        old = {"players": [{"id": 1, "career": {"nhlSeasons": 1}}]}
        state = {"players": [player], "quality": {"warnings": []}}
        with patch.object(m, "fetch", side_effect=ValueError("bad response")):
            m.enrich_careers(state, old)
        self.assertEqual(player["career"], {**old["players"][0]["career"], "journey": []})
        self.assertEqual(len(state["quality"]["warnings"]), 1)

    def test_failure_preserves_validated_profile_without_overwriting_current_values(self):
        prior = {"birthDate": "2000-01-02", "shootsCatches": "L", "draft": {"year": 2020, "round": 2, "overallPick": 40, "teamAbbrev": "DAL"}}
        players = [
            {"id": 1, "nationality": "FIN", "profile": {"birthDate": None, "shootsCatches": None, "draft": None}},
            {"id": 2, "nationality": "FIN", "profile": {"birthDate": "2001-01-01", "shootsCatches": "R", "draft": {"year": 2020, "round": None, "overallPick": 40}}},
            {"id": 3, "nationality": "FIN", "profile": {"birthDate": None, "shootsCatches": None, "draft": None}},
        ]
        old = {"players": [{"id": 1, "profile": prior}, {"id": 2, "profile": prior}, {"id": 3, "profile": {"birthDate": "invalid", "shootsCatches": "X", "draft": {"year": -1}}}]}
        with patch.object(m, "fetch", side_effect=ValueError("bad response")):
            m.enrich_careers({"players": players, "quality": {"warnings": []}}, old)
        self.assertEqual(players[0]["profile"], prior)
        self.assertEqual(players[1]["profile"], {"birthDate": "2001-01-01", "shootsCatches": "R", "draft": prior["draft"]})
        self.assertEqual(players[2]["profile"], {"birthDate": None, "shootsCatches": None, "draft": None})


class BirthplaceOverrideTests(unittest.TestCase):
    def entry(self, coords=None, source=""):
        return {"places": {"helsinki||fin": {"city": "Helsinki", "region": "", "country": "FIN", "coordinates": coords, "source": source}}}

    def test_sourced_manual_coordinates_win_and_quality_updates(self):
        feeds, arenas = fixture()
        cache = {"helsinki||fin": {"coordinates": [0, 0]}}
        result = m.build(feeds, arenas, {}, {}, cache, place_overrides=self.entry([24.94, 60.17], "https://example.org/place"))
        self.assertEqual(result["quality"]["unmappedBirthplaces"], 0)
        self.assertTrue(all(p["birthplace"] == [24.94, 60.17] for p in result["players"]))
        self.assertEqual(cache["helsinki||fin"]["coordinates"], [0, 0])
        self.assertEqual(result["players"][0]["birthplaceSource"], "https://example.org/place")
        outputs = m.outputs(result)
        self.assertEqual(outputs["birthplaces.geojson"]["features"][0]["geometry"]["coordinates"], [24.94, 60.17])

    def test_null_is_pending_and_invalid_coordinates_or_source_fail(self):
        feeds, arenas = fixture()
        result = m.build(feeds, arenas, {}, {}, {}, place_overrides=self.entry())
        self.assertEqual(result["quality"]["unmappedBirthplaces"], 480)
        for coords, source in [([181, 60], "https://example.org"), ([24, 91], "https://example.org"), ([True, 60], "https://example.org"), ([24, 60], "")]:
            with self.subTest(coords=coords, source=source), self.assertRaises(ValueError):
                m.build(feeds, arenas, {}, {}, {}, place_overrides=self.entry(coords, source))

    def test_review_adds_new_places_and_preserves_authored_entries(self):
        feeds, arenas = fixture()
        dataset = m.build(feeds, arenas, {}, {}, {})
        original = self.entry([24, 60], "https://example.org/place")
        saved = copy.deepcopy(original)
        manual, report = m.quality_review(dataset, original)
        self.assertEqual(manual, saved)
        self.assertEqual(original, saved)
        self.assertEqual(len(report["unmappedBirthplaces"]), 480)
        self.assertEqual(len(report["unverifiedNationalities"]), 480)
        manual, _ = m.quality_review(dataset, {"places": {}})
        self.assertIsNone(manual["places"]["helsinki||fin"]["coordinates"])


if __name__ == "__main__":
    unittest.main()
