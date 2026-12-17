"""Small analysis helpers shared by the API and report chart code."""

import numpy as np
import pandas as pd


SEASONS = (
    ("Dry (Nov–Mar)", (11, 12, 1, 2, 3)),
    ("Major wet (Apr–Jul)", (4, 5, 6, 7)),
    ("Minor wet (Aug–Oct)", (8, 9, 10)),
)
def trend_series(rows, resolution="daily"):
    """Return averaged points, moving averages, trend line and slope per year."""
    frame = pd.DataFrame(rows)
    if frame.empty:
        return {"points": [], "slope_per_year": None, "point_count": 0}

    frame["date"] = pd.to_datetime(frame["date"])
    frame["value"] = pd.to_numeric(frame["value"], errors="coerce")
    values = frame.set_index("date")["value"].sort_index()
    frequency, window = {"daily": ("D", 7), "weekly": ("W-MON", 4), "monthly": ("MS", 3)}[resolution]
    series = values.resample(frequency).mean()
    observed = series.dropna()
    if observed.empty:
        return {"points": [], "slope_per_year": None, "point_count": 0}

    observed_years = (observed.index - observed.index[0]).days.to_numpy(dtype=float) / 365.2425
    all_years = (series.index - observed.index[0]).days.to_numpy(dtype=float) / 365.2425
    if len(observed) > 1 and np.ptp(observed_years) > 0:
        slope, intercept = np.polyfit(observed_years, observed.to_numpy(dtype=float), 1)
        slope, intercept = float(slope), float(intercept)
    else:
        slope, intercept = 0.0, float(observed.iloc[0])
    fitted = np.polyval([slope, intercept], all_years)
    moving = series.rolling(window=window, min_periods=1).mean()
    points = [
        {"date": index.strftime("%Y-%m-%d"),
         "value": round(float(value), 3) if pd.notna(value) else None,
         "moving_average": round(float(moving.iloc[position]), 3) if pd.notna(moving.iloc[position]) else None,
         "trend_line": round(float(fitted[position]), 3)}
        for position, (index, value) in enumerate(series.items())
    ]
    return {"points": points, "slope_per_year": round(slope, 3), "point_count": len(observed)}


def unusual_readings(rows, threshold=2.8):
    """Find readings unusually far from their station's own mean."""
    frame = pd.DataFrame(rows)
    if frame.empty:
        return []
    frame["value"] = pd.to_numeric(frame["value"], errors="coerce")
    grouped = frame.groupby("station_id")["value"]
    deviation = grouped.transform("std").replace(0, np.nan)
    frame["z_score"] = (frame["value"] - grouped.transform("mean")) / deviation
    found = frame.loc[frame["z_score"].abs() > threshold].copy()
    found["z_score"] = found["z_score"].round(2)
    return found.sort_values("z_score", key=lambda column: column.abs(), ascending=False).to_dict("records")


def correlation(rows, first_parameter, second_parameter):
    """Calculate correlation for daily averages that have both parameters."""
    frame = pd.DataFrame(rows)
    if frame.empty:
        return {"correlation": None, "paired_days": 0, "points": []}
    frame["value"] = pd.to_numeric(frame["value"], errors="coerce")
    pivot = frame.pivot_table(index="date", columns="parameter_id", values="value", aggfunc="mean")
    if first_parameter not in pivot or second_parameter not in pivot:
        return {"correlation": None, "paired_days": 0, "points": []}
    paired = pivot[[first_parameter, second_parameter]].dropna()
    if len(paired) < 2:
        result = None
    else:
        result = float(paired[first_parameter].corr(paired[second_parameter]))
        if not np.isfinite(result):
            result = None
    points = [{"date": str(index), "x": float(row[first_parameter]), "y": float(row[second_parameter])}
              for index, row in paired.iterrows()]
    return {"correlation": round(result, 4) if result is not None else None,
            "paired_days": len(paired), "points": points}


def descriptive_statistics(rows):
    frame = pd.DataFrame(rows)
    if frame.empty:
        return {"count": 0, "mean": None, "median": None, "std_dev": None, "minimum": None, "maximum": None}
    values = pd.to_numeric(frame["value"], errors="coerce").dropna()
    if values.empty:
        return {"count": 0, "mean": None, "median": None, "std_dev": None, "minimum": None, "maximum": None}
    return {"count": int(values.count()), "mean": round(float(values.mean()), 3),
            "median": round(float(values.median()), 3), "std_dev": round(float(values.std(ddof=0)), 3),
            "minimum": round(float(values.min()), 3), "maximum": round(float(values.max()), 3)}
