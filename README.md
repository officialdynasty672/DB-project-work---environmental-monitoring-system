# Environmental Monitoring System

A Flask and MySQL project for exploring air quality, water quality, temperature and rainfall readings across stations and regions.

## What you need

- Python 3.13
- MySQL Server
- MySQL Workbench
- A web browser
- An internet connection for the dashboard's chart library, map tiles and web fonts

## 1. Create the database

1. Start MySQL Server.
2. Open MySQL Workbench and connect to your local MySQL instance.
3. In Workbench, open `backend/db/setup.sql`.
4. Run the script with the lightning button. It creates the `environmental_monitoring` database and its tables, then adds the regions, stations, parameters, thresholds and 20 starter readings.

Run this setup script only when creating a fresh database. It does not drop or reset an existing database, and its `CREATE TABLE` statements will fail if those tables already exist.

The starter readings are from 2024. If you are setting up a fresh copy to use the CSV dataset, remove those starter readings before importing the CSV:

```sql
USE environmental_monitoring;
DELETE FROM measurements WHERE measured_at = '2024-01-01 00:00:00';
```

5. In Workbench's Schemas panel, expand `environmental_monitoring` and its `Tables` folder.
6. Right-click the `measurements` table and choose **Table Data Import Wizard**.
7. Select `backend/measurements.csv`, choose the existing `measurements` table as the destination, and check that the columns map as follows:

   - `station_id` → `station_id`
   - `parameter_id` → `parameter_id`
   - `value` → `value`
   - `measured_at` → `measured_at`

8. Complete the import. The CSV has 14,026 data rows. Next, open `backend/db/data.sql` in Workbench and run it once. 

9. Verify that the database now contains 14,235 measurements:


## 2. Create and activate the Python environment

Open PowerShell in the project folder, then move into `backend`:

```powershell
cd backend
```

Create the virtual environment:

```powershell
py -3.13 -m venv venv
```

If `backend/venv` already exists, skip the create command. Activate it:

```powershell
.\venv\Scripts\Activate.ps1
```

The prompt should now begin with `(venv)`. If PowerShell says script execution is disabled, allow activation for this PowerShell window and try again:


## 3. Install the Python requirements

With the virtual environment active and the current directory still `backend`, run:

```powershell
python -m pip install -r requirements.txt
```

The requirements file installs Flask, the MySQL connector and `python-dotenv`. There is no separate npm setup for the frontend; Flask serves the files in `frontend/`.

## 4. Configure the database connection

Create or edit `backend/.env` with the connection details for your local MySQL account:

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=environmental_monitoring
```

Replace `your_mysql_password` with the password for the MySQL user you chose. If that account has no password, leave the value empty after the equals sign. Keep `.env` private; do not commit it or share its password.

## 5. Run the application

From the `backend` folder, with `(venv)` active, start Flask:

```powershell
python run.py
```

Open this address in your browser:

```text
http://127.0.0.1:5000
```


## Project folders

```text
backend/
  app/                 Flask routes and database connection
  db/setup.sql         Database and starter records
  db/data.sql          209 readings missing from the CSV
  measurements.csv     Readings to import into MySQL
  requirements.txt     Python packages
  run.py               Flask application entry point
frontend/
  templates/           Shared layout and individual pages
  static/              CSS and JavaScript
```
