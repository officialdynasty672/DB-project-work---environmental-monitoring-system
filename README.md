# Environmental Monitoring System

A Flask and MySQL application for exploring air quality, water quality, temperature and rainfall readings across stations and regions.

The website has a dashboard, station pages, a map, trends, and comparisons. Compare also displays unusual readings and the relationship between two selected parameters.

## What you need

- Python 3.10 or later
- MySQL Server 8.0.16 or later and MySQL Workbench
- A web browser
- Internet access for chart libraries, map tiles and web fonts

## Create and load the database

### For a new database

1. Start MySQL Server and open MySQL Workbench.
2. Open `backend/db/setup.sql` in Workbench and run it once. It creates the database, tables and reference records. It includes `CHECK` constraints for station types and limit types. It does not add measurement readings.
3. In Workbench, expand `environmental_monitoring` → **Tables**, right-click `measurements`, and choose **Table Data Import Wizard**.
4. Select `backend/measurements.csv`, import it into the existing `measurements` table, and map the columns:

   | CSV column | Database column |
   | --- | --- |
   | `station_id` | `station_id` |
   | `parameter_id` | `parameter_id` |
   | `value` | `value` |
   | `measured_at` | `measured_at` |

   The CSV has 14,026 data rows. Make sure Workbench treats the first line as column names.

5. Open `backend/db/data.sql` in Workbench and run it once. It inserts the 209 readings missing from the CSV.
6. Verify the total is 14,235:

   ```sql
   USE environmental_monitoring;
   SELECT COUNT(*) AS measurement_count FROM measurements;
   ```

### If the database already exists

Do not run `setup.sql` over an existing database. It creates tables and does not update an existing schema. There is no separate upgrade script; keep using your existing database or create a fresh database before applying this setup.

The schema stores each parameter's `min_valid` and `max_valid` values, but does not use triggers to reject measurements outside those ranges.

## Set up Python

Open PowerShell in the project folder and move into `backend`:

```powershell
cd backend
```

Create a virtual environment:

```powershell
python -m venv venv
```

Activate it:

```powershell
.\venv\Scripts\Activate.ps1
```

Install the packages:

```powershell
python -m pip install -r requirements.txt
```

This installs Flask, the MySQL connector, `python-dotenv`, Pandas and NumPy.

## Configure the database connection

Create `backend/.env` with your local MySQL connection details:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=environmental_monitoring
```

Replace `your_mysql_password` with your MySQL account password. If the account has no password, leave the value empty. Keep `.env` private and do not commit it.

## Run the website

From the `backend` folder, with the virtual environment active:

```powershell
python run.py
```

Open <http://127.0.0.1:5000> in a browser. Stop Flask with **Ctrl+C** in PowerShell.

## Generated report figures

Three previously generated PNG figures are in `backend/report_figures/`: monthly trends, station comparison and parameter variation. They are ready to use in the project report or presentation.

## Project files

```text
backend/
  app/
    analysis.py       Pandas and NumPy analysis functions
    db.py             MySQL connection and query helpers
    routes.py         Website routes and JSON API
  db/
    setup.sql         Fresh database schema and reference records
    data.sql          209 readings absent from the CSV
  report_figures/     Generated PNG report figures
  measurements.csv    14026 measurement rows
  requirements.txt    Python packages
  run.py              Flask application entry point
frontend/
  templates/          Shared layout and page HTML
  static/css/         Page styling
  static/js/          Browser interactions and charts
```
