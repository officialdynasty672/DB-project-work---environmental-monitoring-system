# Backend

Flask reads stations, parameters, limits, and measurements from MySQL. The browser pages stay in `frontend/` and continue to use the same `/api/...` routes.

## Connect to MySQL

1. Install the backend packages from this folder:

   ```powershell
   .\venv\Scripts\python.exe -m pip install -r requirements.txt
   ```

2. Copy `.env.example` to `.env` and enter the same MySQL host, username, and password you use in Workbench. The database name is `environmental_monitoring`.

3. Start MySQL, then run:

   ```powershell
   .\venv\Scripts\python.exe run.py
   ```

The API now reads the database records directly. With the 20 test readings currently inserted, trends and correlations may report that there is not enough data; those views need at least 10 dates. The CSV is not loaded by the app.

Do not commit `.env`; it is ignored by Git.
