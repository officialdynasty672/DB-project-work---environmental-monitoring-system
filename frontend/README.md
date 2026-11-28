# Frontend

The pages, styles, and browser code live in this folder. Flask serves `templates/` and `static/` directly from here; frontend files do not need to be copied into the backend.

## Pages

- `templates/base.html` contains the shared navigation and page frame.
- `templates/dashboard.html`, `stations.html`, `station_detail.html`, `map.html`, `trends.html`, and `compare.html` are the pages.
- `static/css/app.css` holds the main visual styles; `integrations.css` holds the API and detail-view additions.
- `static/js/app.js` loads data from the read-only Flask API and draws the charts and map.

## Data

The browser reads from `/api/...` endpoints. The Flask API now reads records from MySQL. Add more dates to the database before using the trend and correlation views; both need at least 10 dates.

Chart.js, Leaflet, OpenStreetMap tiles, and the font stylesheet load from public CDNs and need an internet connection.
