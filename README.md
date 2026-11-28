# Environmental Monitoring System

A Flask and MySQL project for viewing environmental measurements from stations in Tarkwa, Accra, and Cape Coast.

## Project folders

- `frontend/` — Flask templates, CSS, JavaScript, charts, and map.
- `backend/` — Flask routes, database connection, and Python dependencies.
- `backend/db/setup.sql` — creates the database, tables, reference data, thresholds, and 20 starter readings.
- `backend/data.csv` — prepared dataset for a later import; it is not loaded by the app yet.

## Run the app

1. Install and start MySQL Server.
2. Open `backend/db/setup.sql` in MySQL Workbench and run it on a fresh database.
3. Copy `backend/.env.example` to `backend/.env` and enter your MySQL login details.
4. In PowerShell, run:

   ```powershell
   cd backend
   .\venv\Scripts\python.exe -m pip install -r requirements.txt
   .\venv\Scripts\python.exe run.py
   ```

5. Open `http://127.0.0.1:5000`.

Do not commit `backend/.env`; it contains local credentials. The root `.gitignore` excludes it.
