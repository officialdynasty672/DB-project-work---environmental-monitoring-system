from collections import defaultdict
from datetime import date
from flask import Blueprint, jsonify, render_template, request

from .db import fetch_all, fetch_one
from .analysis import SEASONS, correlation, descriptive_statistics, trend_series, unusual_readings

pages = Blueprint("pages", __name__)
api = Blueprint("api", __name__, url_prefix="/api")


# The page routes use templates and static files from frontend/.
@pages.get("/")
def dashboard_page():
    return render_template("dashboard.html")


@pages.get("/stations")
def stations_page():
    return render_template("stations.html")


@pages.get("/stations/<int:station_id>")
def station_page(station_id):
    return render_template("station_detail.html", station_id=station_id)


@pages.get("/map")
def map_page():
    return render_template("map.html")


@pages.get("/trends")
def trends_page():
    return render_template("trends.html")


@pages.get("/compare")
def compare_page():
    return render_template("compare.html")


def error(message, status):
    return jsonify({"error": message}), status


def season_case_sql():
    cases = " ".join(
        f"WHEN MONTH(m.measured_at) IN ({', '.join(map(str, months))}) THEN '{name}'"
        for name, months in SEASONS
    )
    return f"CASE {cases} ELSE 'Unknown' END"


def stations():
    return fetch_all("""
        SELECT s.station_id AS id, s.name, s.station_type AS type,
               s.region_id, r.name AS region, s.latitude, s.longitude
        FROM stations s
        JOIN regions r ON r.region_id = s.region_id
        ORDER BY s.station_id
    """)


def parameter_catalog():
    items = fetch_all("""
        SELECT parameter_id AS id, name, category, unit
        FROM parameters
        ORDER BY parameter_id
    """)
    limits = fetch_all("""
        SELECT parameter_id, limit_value AS value, limit_type AS type, source
        FROM thresholds
        ORDER BY parameter_id, limit_type
    """)
    by_parameter = defaultdict(list)
    for limit in limits:
        by_parameter[limit["parameter_id"]].append({
            "value": limit["value"], "type": limit["type"], "source": limit["source"]
        })
    for item in items:
        item["unit"] = item["unit"] or ""
        item["limits"] = by_parameter[item["id"]]
        # Keep a single reference line for charts; status checks use every limit.
        item["limit"] = next((value for value in item["limits"] if value["type"] == "maximum"), None)
        if item["limit"] is None and item["limits"]:
            item["limit"] = item["limits"][0]
    return items


def get_station(station_id):
    return next((item for item in stations() if item["id"] == station_id), None)


def get_parameter(parameter_id):
    return next((item for item in parameter_catalog() if item["id"] == parameter_id), None)


def parameters_for_station(station, catalog=None):
    catalog = catalog or parameter_catalog()
    if station["type"] == "water":
        return [item for item in catalog if item["category"] == "water"]
    return [item for item in catalog if item["category"] != "water"]


def parameter_for_station(station, parameter_id):
    parameter = get_parameter(parameter_id)
    if parameter is None:
        return None, ("Unknown parameter id", 404)
    if parameter not in parameters_for_station(station):
        return None, ("This station does not measure that parameter", 400)
    return parameter, None


def reading_status(parameter, value):
    limits = parameter.get("limits", [])
    if not limits:
        return "no_limit"
    ratio = max(1.0, *(limit["value"] / max(value, 1e-9)
                       if limit["type"] == "minimum" else value / limit["value"]
                       for limit in limits))
    if ratio <= 1:
        return "within_limit"
    return "well_above_limit" if ratio > 1.5 else "above_limit"


def data_range():
    return fetch_one("""
        SELECT MIN(DATE(measured_at)) AS first_day,
               MAX(DATE(measured_at)) AS last_day
        FROM measurements
    """)


def date_inputs():
    text_start, text_end = request.args.get("from"), request.args.get("to")
    try:
        requested_start = date.fromisoformat(text_start) if text_start else None
        requested_end = date.fromisoformat(text_end) if text_end else None
    except ValueError:
        return None, None, ("Dates must use YYYY-MM-DD format", 400)

    available = data_range()
    first_day = date.fromisoformat(available["first_day"]) if available and available["first_day"] else date.today()
    last_day = date.fromisoformat(available["last_day"]) if available and available["last_day"] else date.today()
    start = requested_start or first_day
    end = requested_end or last_day
    if start > end:
        return None, None, ("The start date must be on or before the end date", 400)
    return start, end, None


def required_id(name):
    raw = request.args.get(name)
    if raw is None:
        return None, (f"{name} is required", 400)
    try:
        return int(raw), None
    except ValueError:
        return None, (f"{name} must be a number", 400)


def measurement_rows(parameter_id, station_id, start, end):
    conditions = []
    values = []
    if parameter_id is not None:
        conditions.append("m.parameter_id = %s")
        values.append(parameter_id)
    if station_id is not None:
        conditions.append("m.station_id = %s")
        values.append(station_id)
    if start is not None:
        conditions.append("DATE(m.measured_at) >= %s")
        values.append(start.isoformat())
    if end is not None:
        conditions.append("DATE(m.measured_at) <= %s")
        values.append(end.isoformat())
    where = "WHERE " + " AND ".join(conditions) if conditions else ""
    return fetch_all(f"""
        SELECT m.station_id, m.parameter_id, m.value,
               DATE_FORMAT(m.measured_at, '%Y-%m-%d') AS date
        FROM measurements m
        {where}
        ORDER BY m.measured_at
    """, tuple(values))


def latest_station_readings(station_id):
    return fetch_all("""
        SELECT m.station_id, m.parameter_id, p.name AS parameter,
               COALESCE(p.unit, '') AS unit, m.value,
               DATE_FORMAT(m.measured_at, '%Y-%m-%d') AS date,
               DATE_FORMAT(m.measured_at, '%H:%i') AS time
        FROM measurements m
        JOIN parameters p ON p.parameter_id = m.parameter_id
        WHERE m.station_id = %s
          AND m.measured_at = (
              SELECT MAX(m2.measured_at)
              FROM measurements m2
              WHERE m2.station_id = m.station_id
                AND m2.parameter_id = m.parameter_id
          )
        ORDER BY p.parameter_id
    """, (station_id,))


@api.get("/stations")
def list_stations():
    return jsonify({"stations": stations()})


@api.get("/stations/<int:station_id>")
def station_detail(station_id):
    station = get_station(station_id)
    if station is None:
        return error("Unknown station id", 404)
    latest = latest_station_readings(station_id)
    parameters = {item["id"]: item for item in parameter_catalog()}
    for reading in latest:
        reading["status"] = reading_status(parameters[reading["parameter_id"]], reading["value"])
    return jsonify({"station": station, "latest": latest})


@api.get("/parameters")
def list_parameters():
    return jsonify({"parameters": parameter_catalog()})


@api.get("/measurements")
def measurements():
    station_id, problem = required_id("station_id")
    if problem:
        return error(*problem)
    parameter_id, problem = required_id("parameter_id")
    if problem:
        return error(*problem)
    station = get_station(station_id)
    if station is None:
        return error("Unknown station id", 404)
    parameter, problem = parameter_for_station(station, parameter_id)
    if problem:
        return error(*problem)
    start, end, problem = date_inputs()
    if problem:
        return error(*problem)
    resolution = request.args.get("resolution", "daily")
    if resolution not in ("raw", "daily", "monthly"):
        return error("resolution must be raw, daily or monthly", 400)
    if resolution == "raw" and (end - start).days > 31:
        return error("Raw readings are limited to 31 days at a time", 400)

    if resolution == "raw":
        points = [{"date": row["date"], "value": row["value"]}
                  for row in measurement_rows(parameter_id, station_id, start, end)]
    else:
        date_format = "%Y-%m" if resolution == "monthly" else "%Y-%m-%d"
        points = fetch_all(f"""
            SELECT DATE_FORMAT(measured_at, '{date_format}') AS date,
                   AVG(value) AS value, COUNT(*) AS reading_count
            FROM measurements
            WHERE parameter_id = %s AND station_id = %s
              AND DATE(measured_at) >= %s AND DATE(measured_at) <= %s
            GROUP BY date
            ORDER BY date
        """, (parameter_id, station_id, start.isoformat(), end.isoformat()))
    return jsonify({"station_id": station_id, "parameter_id": parameter_id,
                    "parameter": parameter["name"], "unit": parameter["unit"],
                    "resolution": resolution, "points": points})


@api.get("/stations/<int:station_id>/summary")
def station_summary(station_id):
    station = get_station(station_id)
    if station is None:
        return error("Unknown station id", 404)
    summary = fetch_all("""
        SELECT p.parameter_id AS id, p.name, p.category, COALESCE(p.unit, '') AS unit,
               AVG(m.value) AS average, COUNT(m.measurement_id) AS reading_count,
               MAX(m.measured_at) AS latest_at,
               (SELECT newest.value FROM measurements newest
                WHERE newest.station_id = %s
                  AND newest.parameter_id = p.parameter_id
                ORDER BY newest.measured_at DESC LIMIT 1) AS latest,
               CASE WHEN COUNT(m.measurement_id) = 0 THEN NULL
                    ELSE 100.0 * SUM(CASE WHEN EXISTS (
                      SELECT 1 FROM thresholds t
                      WHERE t.parameter_id = p.parameter_id
                        AND ((t.limit_type = 'maximum' AND m.value > t.limit_value)
                          OR (t.limit_type = 'minimum' AND m.value < t.limit_value))
                    ) THEN 1 ELSE 0 END) / COUNT(m.measurement_id) END AS beyond_percent
        FROM parameters p
        LEFT JOIN measurements m ON m.parameter_id = p.parameter_id AND m.station_id = %s
        WHERE (%s = 'water' AND p.category = 'water')
           OR (%s <> 'water' AND p.category <> 'water')
        GROUP BY p.parameter_id, p.name, p.category, p.unit
        ORDER BY p.parameter_id
    """, (station_id, station_id, station["type"], station["type"]))
    catalog = parameter_catalog()
    limits = {item["id"]: item["limits"] for item in catalog}
    parameter_by_id = {item["id"]: item for item in catalog}
    for item in summary:
        item["limits"] = limits.get(item["id"], [])
        item["status"] = reading_status(parameter_by_id[item["id"]], item["average"]) if item["average"] is not None else "no_data"
    return jsonify({"station": station, "parameters": summary})


@api.get("/dashboard")
def dashboard():
    station_rows = stations()
    catalog = parameter_catalog()
    latest_day = data_range()
    first_date = latest_day["first_day"] if latest_day and latest_day["first_day"] else None
    last_date = latest_day["last_day"] if latest_day and latest_day["last_day"] else None
    if last_date:
        latest = fetch_all("""
            SELECT s.station_id, s.name AS station, r.name AS region,
                   m.parameter_id, p.name AS parameter, m.value,
                   COALESCE(p.unit, '') AS unit,
                   DATE_FORMAT(m.measured_at, '%Y-%m-%d') AS date,
                   DATE_FORMAT(m.measured_at, '%H:%i') AS time
            FROM measurements m
            JOIN stations s ON s.station_id = m.station_id
            JOIN regions r ON r.region_id = s.region_id
            JOIN parameters p ON p.parameter_id = m.parameter_id
            WHERE m.measured_at = (
                SELECT MAX(m2.measured_at)
                FROM measurements m2
                WHERE m2.station_id = m.station_id
                  AND m2.parameter_id = m.parameter_id
            )
            ORDER BY s.station_id, p.parameter_id
        """)
        count = fetch_one("SELECT COUNT(*) AS total FROM measurements")["total"]
    else:
        latest, count = [], 0

    by_id = {parameter["id"]: parameter for parameter in catalog}
    for row in latest:
        row["status"] = reading_status(by_id[row["parameter_id"]], row["value"])
    beyond_count = sum(row["status"] in ("above_limit", "well_above_limit") for row in latest)
    region_count = fetch_one("SELECT COUNT(*) AS total FROM regions")["total"]
    monthly = fetch_all("""
        SELECT m.parameter_id, r.name AS region,
               DATE_FORMAT(m.measured_at, '%Y-%m') AS month,
               ROUND(AVG(m.value), 3) AS average_value
        FROM measurements m
        JOIN stations s ON s.station_id = m.station_id
        JOIN regions r ON r.region_id = s.region_id
        GROUP BY m.parameter_id, r.region_id, r.name, DATE_FORMAT(m.measured_at, '%Y-%m')
        ORDER BY m.parameter_id, r.region_id, month
    """)
    return jsonify({"counts": {"stations": len(station_rows), "regions": region_count,
                               "parameters": len(catalog), "readings": count},
                    "first_date": first_date, "latest_date": last_date,
                    "latest_readings": latest, "latest_beyond_count": beyond_count,
                    "monthly_averages": monthly, "parameters": catalog,
                    "data_note": "Readings are from the connected MySQL database."})


@api.get("/analysis/trend")
def trend():
    parameter_id, problem = required_id("parameter_id")
    if problem:
        return error(*problem)
    parameter = get_parameter(parameter_id)
    if parameter is None:
        return error("Unknown parameter id", 404)
    raw_ids = request.args.get("station_id")
    if not raw_ids:
        return error("station_id is required", 400)
    try:
        station_ids = [int(item) for item in raw_ids.split(",")]
    except ValueError:
        return error("station_id must contain station numbers", 400)
    selected = []
    for station_id in station_ids:
        station = get_station(station_id)
        if station is None:
            return error("Unknown station id", 404)
        if parameter not in parameters_for_station(station):
            return error("A selected station does not measure that parameter", 400)
        selected.append(station)
    start, end, problem = date_inputs()
    if problem:
        return error(*problem)
    resolution = request.args.get("resolution", "daily")
    if resolution not in ("daily", "weekly", "monthly"):
        return error("resolution must be daily, weekly or monthly", 400)

    result_series = []
    for station in selected:
        rows = fetch_all("""
            SELECT DATE(measured_at) AS date, AVG(value) AS value
            FROM measurements
            WHERE parameter_id = %s AND station_id = %s
              AND DATE(measured_at) >= %s AND DATE(measured_at) <= %s
            GROUP BY DATE(measured_at)
            ORDER BY date
        """, (parameter_id, station["id"], start.isoformat(), end.isoformat()))
        result = trend_series(rows, resolution)
        points = result["points"]
        if result["point_count"] < 10:
            return error("There is not enough data for a trend (need at least 10 points)", 400)
        result_series.append({
            "station_id": station["id"], "station": station["name"], "points": points,
            "slope_per_year": result["slope_per_year"],
            "point_count": result["point_count"],
        })
    return jsonify({"parameter_id": parameter_id, "parameter": parameter["name"],
                    "unit": parameter["unit"], "limits": parameter["limits"],
                    "resolution": resolution, "series": result_series})


@api.get("/analysis/compare")
def compare():
    parameter_id, problem = required_id("parameter_id")
    if problem:
        return error(*problem)
    parameter = get_parameter(parameter_id)
    if parameter is None:
        return error("Unknown parameter id", 404)
    group_by = request.args.get("group_by", "station")
    by_region = request.args.get("by_region") == "1"
    if group_by not in ("station", "region", "season"):
        return error("group_by must be station, region or season", 400)
    start, end, problem = date_inputs()
    if problem:
        return error(*problem)
    season_case = season_case_sql()
    if group_by == "station":
        select_group, group_clause = "s.name AS group_name", "s.station_id, s.name"
    elif group_by == "region":
        select_group, group_clause = "r.name AS group_name", "r.region_id, r.name"
    elif by_region:
        select_group = f"r.name AS region, {season_case} AS season"
        group_clause = f"r.region_id, r.name, {season_case}"
    else:
        select_group, group_clause = f"{season_case} AS group_name", season_case

    grouped = fetch_all(f"""
        SELECT {select_group}, AVG(m.value) AS average, COUNT(*) AS reading_count,
               100.0 * AVG(CASE WHEN EXISTS (
                 SELECT 1 FROM thresholds t
                 WHERE t.parameter_id = m.parameter_id
                   AND ((t.limit_type = 'maximum' AND m.value > t.limit_value)
                     OR (t.limit_type = 'minimum' AND m.value < t.limit_value))
               ) THEN 1.0 ELSE 0.0 END) AS beyond_percent
        FROM measurements m
        JOIN stations s ON s.station_id = m.station_id
        JOIN regions r ON r.region_id = s.region_id
        WHERE m.parameter_id = %s
          AND DATE(m.measured_at) >= %s AND DATE(m.measured_at) <= %s
        GROUP BY {group_clause}
        ORDER BY {group_clause}
    """, (parameter_id, start.isoformat(), end.isoformat()))
    groups = []
    for item in grouped:
        item["average"] = round(float(item["average"]), 3)
        item["beyond_percent"] = round(float(item["beyond_percent"]), 2) if item["beyond_percent"] is not None else None
        item["status"] = reading_status(parameter, item["average"])
        item["group"] = (f"{item['region']} - {item['season']}" if by_region and group_by == "season"
                         else item.get("group_name", item.get("season")))
        groups.append(item)
    return jsonify({"parameter": parameter["name"], "parameter_id": parameter_id,
                    "unit": parameter["unit"], "limits": parameter["limits"],
                    "group_by": group_by, "by_region": by_region,
                    "seasons": [name for name, _ in SEASONS], "groups": groups})


@api.get("/analysis/statistics")
def statistics():
    parameter_id, problem = required_id("parameter_id")
    if problem:
        return error(*problem)
    parameter = get_parameter(parameter_id)
    if parameter is None:
        return error("Unknown parameter id", 404)
    start, end, problem = date_inputs()
    if problem:
        return error(*problem)
    rows = fetch_all("""
        SELECT m.station_id, s.name AS station, m.value,
               DATE_FORMAT(m.measured_at, '%Y-%m-%d') AS date
        FROM measurements m JOIN stations s ON s.station_id = m.station_id
        WHERE m.parameter_id = %s
          AND DATE(m.measured_at) >= %s AND DATE(m.measured_at) <= %s
    """, (parameter_id, start.isoformat(), end.isoformat()))
    return jsonify({"parameter": parameter["name"], "unit": parameter["unit"],
                    "statistics": descriptive_statistics(rows),
                    "unusual_readings": unusual_readings(rows)})


@api.get("/analysis/correlation")
def parameter_correlation():
    first_id, problem = required_id("first_parameter_id")
    if problem:
        return error(*problem)
    second_id, problem = required_id("second_parameter_id")
    if problem:
        return error(*problem)
    region_id, problem = required_id("region_id")
    if problem:
        return error(*problem)
    if first_id == second_id:
        return error("Choose two different parameters", 400)
    first, second = get_parameter(first_id), get_parameter(second_id)
    if first is None or second is None:
        return error("Unknown parameter id", 404)
    start, end, problem = date_inputs()
    if problem:
        return error(*problem)
    rows = fetch_all("""
        SELECT m.parameter_id, DATE_FORMAT(m.measured_at, '%Y-%m-%d') AS date,
               AVG(m.value) AS value
        FROM measurements m
        JOIN stations s ON s.station_id = m.station_id
        WHERE s.region_id = %s AND m.parameter_id IN (%s, %s)
          AND DATE(m.measured_at) >= %s AND DATE(m.measured_at) <= %s
        GROUP BY m.parameter_id, DATE_FORMAT(m.measured_at, '%Y-%m-%d')
        ORDER BY date, m.parameter_id
    """, (region_id, first_id, second_id, start.isoformat(), end.isoformat()))
    result = correlation(rows, first_id, second_id)
    return jsonify({"first_parameter": first["name"], "second_parameter": second["name"],
                    **result})


@api.get("/map/stations")
def map_stations():
    parameter_id, problem = required_id("parameter_id")
    if problem:
        return error(*problem)
    parameter = get_parameter(parameter_id)
    if parameter is None:
        return error("Unknown parameter id", 404)
    if "from" in request.args or "to" in request.args:
        start, end, problem = date_inputs()
        if problem:
            return error(*problem)
        date_filter = "AND DATE(m.measured_at) >= %s AND DATE(m.measured_at) <= %s"
        values = (parameter_id, start.isoformat(), end.isoformat())
    else:
        date_filter = ""
        values = (parameter_id,)
    result = fetch_all(f"""
        SELECT s.station_id AS id, s.name, r.name AS region, s.latitude, s.longitude,
               AVG(m.value) AS value, COUNT(m.measurement_id) AS reading_count
        FROM stations s
        JOIN regions r ON r.region_id = s.region_id
        LEFT JOIN measurements m ON m.station_id = s.station_id
          AND m.parameter_id = %s {date_filter}
        WHERE (s.station_type = 'water' AND %s = 'water')
           OR (s.station_type <> 'water' AND %s <> 'water')
        GROUP BY s.station_id, s.name, r.name, s.latitude, s.longitude
        ORDER BY s.station_id
    """, values + (parameter["category"], parameter["category"]))
    for station in result:
        station["value"] = round(float(station["value"]), 2) if station["value"] is not None else None
        station["unit"] = parameter["unit"]
        station["status"] = reading_status(parameter, station["value"]) if station["value"] is not None else "no_data"
    return jsonify({"parameter": parameter["name"], "unit": parameter["unit"],
                    "stations": result})
