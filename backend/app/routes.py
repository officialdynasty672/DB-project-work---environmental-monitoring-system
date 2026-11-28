from collections import defaultdict
from datetime import date, datetime, timedelta
import math

from flask import Blueprint, jsonify, render_template, request

from .db import fetch_all, fetch_one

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
    for limit in limits:
        if limit["type"] == "maximum" and value > limit["value"]:
            return "above_limit"
        if limit["type"] == "minimum" and value < limit["value"]:
            return "above_limit"
    return "within_limit"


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


def measurement_rows(parameter_id=None, station_id=None, start=None, end=None):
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
               DATE_FORMAT(m.measured_at, '%Y-%m-%d') AS date,
               DATE_FORMAT(m.measured_at, '%H:%i') AS time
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

    rows = measurement_rows(parameter_id, station_id, start, end)
    points = [{"date": row["date"], "value": row["value"]} for row in rows]
    if resolution == "monthly":
        grouped = defaultdict(list)
        for point in points:
            grouped[point["date"][:7]].append(point["value"])
        points = [{"date": month, "value": round(sum(values) / len(values), 2)}
                  for month, values in sorted(grouped.items())]
    return jsonify({"station_id": station_id, "parameter_id": parameter_id,
                    "parameter": parameter["name"], "unit": parameter["unit"],
                    "resolution": resolution, "points": points})


@api.get("/dashboard")
def dashboard():
    station_rows = stations()
    catalog = parameter_catalog()
    latest_day = data_range()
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
        start = date.fromisoformat(last_date) - timedelta(days=29)
        recent = measurement_rows(start=start, end=date.fromisoformat(last_date))
    else:
        latest, count, recent = [], 0, []

    by_id = {parameter["id"]: parameter for parameter in catalog}
    for row in latest:
        row["status"] = reading_status(by_id[row["parameter_id"]], row["value"])
    above = sum(1 for row in recent
                if reading_status(by_id[row["parameter_id"]], row["value"]) == "above_limit")
    region_count = fetch_one("SELECT COUNT(*) AS total FROM regions")["total"]
    return jsonify({"counts": {"stations": len(station_rows), "regions": region_count,
                               "parameters": len(catalog), "readings": count},
                    "latest_date": last_date, "latest_readings": latest,
                    "above_limit_last_30_days": above,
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
        rows = measurement_rows(parameter_id, station["id"], start, end)
        grouped = defaultdict(list)
        for row in rows:
            day = date.fromisoformat(row["date"])
            if resolution == "weekly":
                key = (day - timedelta(days=day.weekday())).isoformat()
            elif resolution == "monthly":
                key = day.strftime("%Y-%m")
            else:
                key = day.isoformat()
            grouped[key].append(row["value"])
        points = [{"date": key, "value": round(sum(values) / len(values), 2)}
                  for key, values in sorted(grouped.items())]
        if len(points) < 10:
            return error("There is not enough data for a trend (need at least 10 points)", 400)
        values = [point["value"] for point in points]
        window = {"daily": 7, "weekly": 4, "monthly": 3}[resolution]
        for index, point in enumerate(points):
            moving = values[max(0, index - window + 1):index + 1]
            point["moving_average"] = round(sum(moving) / len(moving), 2)
        slope = _slope(values)
        intercept = sum(values) / len(values) - slope * ((len(values) - 1) / 2)
        for index, point in enumerate(points):
            point["trend_line"] = round(intercept + slope * index, 2)
        scale = {"daily": 365, "weekly": 52, "monthly": 12}[resolution]
        first, last = points[0]["trend_line"], points[-1]["trend_line"]
        result_series.append({
            "station_id": station["id"], "station": station["name"], "points": points,
            "slope_per_year": round(slope * scale, 3),
            "percent_change": round((last - first) / first * 100, 2) if first else None,
            "point_count": len(points),
            "missing_share": _missing_share(start, end, len(points), resolution),
        })
    return jsonify({"parameter_id": parameter_id, "parameter": parameter["name"],
                    "unit": parameter["unit"], "limit": parameter["limit"],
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
    if group_by not in ("station", "region", "month", "season"):
        return error("group_by must be station, region, month or season", 400)
    start, end, problem = date_inputs()
    if problem:
        return error(*problem)
    station_by_id = {station["id"]: station for station in stations()}
    grouped = defaultdict(list)
    for row in measurement_rows(parameter_id, start=start, end=end):
        station = station_by_id[row["station_id"]]
        day = date.fromisoformat(row["date"])
        if group_by == "station":
            label = station["name"]
        elif group_by == "region":
            label = station["region"]
        elif group_by == "month":
            label = day.strftime("%B")
        else:
            label = season_name(day.month)
        grouped[label].append(row["value"])

    groups = []
    for label, values in sorted(grouped.items()):
        ordered = sorted(values)
        outside = sum(1 for value in values if reading_status(parameter, value) == "above_limit")
        groups.append({
            "group": label,
            "mean": round(sum(values) / len(values), 2),
            "median": _median(ordered),
            "lowest": ordered[0],
            "highest": ordered[-1],
            "standard_deviation": round(_std(values), 2),
            "count": len(values),
            "share_above_limit": round(outside / len(values), 4) if parameter["limits"] else None,
        })
    return jsonify({"parameter": parameter["name"], "unit": parameter["unit"],
                    "group_by": group_by, "groups": groups})


@api.get("/analysis/correlation")
def correlation():
    x_id, problem = required_id("parameter_x")
    if problem:
        return error(*problem)
    y_id, problem = required_id("parameter_y")
    if problem:
        return error(*problem)
    x_parameter, y_parameter = get_parameter(x_id), get_parameter(y_id)
    if x_parameter is None or y_parameter is None:
        return error("Unknown parameter id", 404)
    station_raw, region_raw = request.args.get("station_id"), request.args.get("region_id")
    if bool(station_raw) == bool(region_raw):
        return error("Provide either station_id or region_id", 400)

    if station_raw:
        try:
            station_id = int(station_raw)
        except ValueError:
            return error("station_id must be a number", 400)
        station = get_station(station_id)
        if station is None:
            return error("Unknown station id", 404)
        allowed = {item["id"] for item in parameters_for_station(station)}
        if x_id not in allowed or y_id not in allowed:
            return error("Both parameters must be measured at the selected station", 400)
        selected_ids = {station_id}
        region_id = None
    else:
        try:
            region_id = int(region_raw)
        except ValueError:
            return error("region_id must be a number", 400)
        region = fetch_one("SELECT name FROM regions WHERE region_id = %s", (region_id,))
        if region is None:
            return error("Unknown region id", 404)
        selected_ids = {item["id"] for item in stations() if item["region_id"] == region_id}

    start, end, problem = date_inputs()
    if problem:
        return error(*problem)
    x_by_day, y_by_day = defaultdict(list), defaultdict(list)
    for row in measurement_rows(x_id, start=start, end=end):
        if row["station_id"] in selected_ids:
            x_by_day[row["date"]].append(row["value"])
    for row in measurement_rows(y_id, start=start, end=end):
        if row["station_id"] in selected_ids:
            y_by_day[row["date"]].append(row["value"])
    days = sorted(set(x_by_day) & set(y_by_day))
    if len(days) < 10:
        return error("There is not enough paired data (need at least 10 days)", 400)
    xs = [sum(x_by_day[day]) / len(x_by_day[day]) for day in days]
    ys = [sum(y_by_day[day]) / len(y_by_day[day]) for day in days]
    return jsonify({"parameter_x": x_parameter["name"], "parameter_y": y_parameter["name"],
                    "correlation": round(_correlation(xs, ys), 4), "point_count": len(days),
                    "points": [{"date": day, "x": round(x, 2), "y": round(y, 2)}
                               for day, x, y in zip(days, xs, ys)]})


@api.get("/analysis/unusual")
def unusual():
    parameter_id, problem = required_id("parameter_id")
    if problem:
        return error(*problem)
    parameter = get_parameter(parameter_id)
    if parameter is None:
        return error("Unknown parameter id", 404)
    station_raw = request.args.get("station_id")
    station_id = None
    if station_raw:
        try:
            station_id = int(station_raw)
        except ValueError:
            return error("station_id must be a number", 400)
        if get_station(station_id) is None:
            return error("Unknown station id", 404)
    start, end, problem = date_inputs()
    if problem:
        return error(*problem)
    rows = measurement_rows(parameter_id, station_id, start, end)
    grouped = defaultdict(list)
    for row in rows:
        grouped[row["station_id"]].append(row)
    station_by_id = {station["id"]: station for station in stations()}
    unusual_rows = []
    for sid, values in grouped.items():
        numbers = [row["value"] for row in values]
        deviation = _std(numbers)
        if not deviation:
            continue
        average = sum(numbers) / len(numbers)
        for row in values:
            distance = abs(row["value"] - average) / deviation
            if distance > 3:
                unusual_rows.append({
                    "station": station_by_id[sid]["name"], "station_id": sid,
                    "date": row["date"], "value": row["value"], "unit": parameter["unit"],
                    "standard_deviations_from_mean": round(distance, 2),
                })
    unusual_rows.sort(key=lambda row: row["standard_deviations_from_mean"], reverse=True)
    return jsonify({"parameter": parameter["name"], "unit": parameter["unit"],
                    "readings": unusual_rows[:50]})


@api.get("/map/stations")
def map_stations():
    parameter_id, problem = required_id("parameter_id")
    if problem:
        return error(*problem)
    parameter = get_parameter(parameter_id)
    if parameter is None:
        return error("Unknown parameter id", 404)
    if "from" not in request.args and "to" not in request.args:
        latest = data_range()
        if latest and latest["last_day"]:
            start = end = date.fromisoformat(latest["last_day"])
        else:
            start = end = date.today()
    else:
        start, end, problem = date_inputs()
        if problem:
            return error(*problem)

    rows = measurement_rows(parameter_id, start=start, end=end)
    by_station = defaultdict(list)
    for row in rows:
        by_station[row["station_id"]].append(row["value"])
    result = []
    for station in stations():
        if parameter not in parameters_for_station(station):
            continue
        values = by_station[station["id"]]
        average = sum(values) / len(values) if values else None
        result.append({
            "id": station["id"], "name": station["name"], "region": station["region"],
            "latitude": station["latitude"], "longitude": station["longitude"],
            "value": round(average, 2) if average is not None else None,
            "unit": parameter["unit"],
            "status": reading_status(parameter, average) if average is not None else "no_data",
        })
    return jsonify({"parameter": parameter["name"], "unit": parameter["unit"],
                    "stations": result})


def season_name(month):
    if month in (12, 1, 2, 3):
        return "dry"
    if month in (4, 5, 6, 7):
        return "major rainy"
    if month == 8:
        return "short dry"
    return "minor rainy"


def _median(values):
    middle = len(values) // 2
    if len(values) % 2:
        return values[middle]
    return round((values[middle - 1] + values[middle]) / 2, 2)


def _std(values):
    if len(values) < 2:
        return 0
    mean = sum(values) / len(values)
    return math.sqrt(sum((value - mean) ** 2 for value in values) / (len(values) - 1))


def _slope(values):
    count = len(values)
    mean_x = (count - 1) / 2
    mean_y = sum(values) / count
    denominator = sum((index - mean_x) ** 2 for index in range(count))
    return sum((index - mean_x) * (value - mean_y)
               for index, value in enumerate(values)) / denominator if denominator else 0


def _correlation(xs, ys):
    mean_x, mean_y = sum(xs) / len(xs), sum(ys) / len(ys)
    numerator = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))
    total_x = sum((x - mean_x) ** 2 for x in xs)
    total_y = sum((y - mean_y) ** 2 for y in ys)
    return numerator / math.sqrt(total_x * total_y) if total_x and total_y else 0


def _missing_share(start, end, point_count, resolution):
    if resolution == "daily":
        expected = (end - start).days + 1
    elif resolution == "weekly":
        first_week = start - timedelta(days=start.weekday())
        last_week = end - timedelta(days=end.weekday())
        expected = (last_week - first_week).days // 7 + 1
    else:
        expected = (end.year - start.year) * 12 + end.month - start.month + 1
    return round(max(0, expected - point_count) / expected, 4) if expected else 0
