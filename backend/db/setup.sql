CREATE DATABASE environmental_monitoring;
USE environmental_monitoring;

CREATE TABLE regions (
  region_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE stations (
  station_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL UNIQUE,
  station_type VARCHAR(20) NOT NULL,
  region_id INT NOT NULL,
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  FOREIGN KEY (region_id) REFERENCES regions(region_id)
);

CREATE TABLE parameters (
  parameter_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  category VARCHAR(20) NOT NULL,
  unit VARCHAR(20),
  min_valid DECIMAL(12,4) NOT NULL,
  max_valid DECIMAL(12,4) NOT NULL
);

CREATE TABLE measurements (
  measurement_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  station_id INT NOT NULL,
  parameter_id INT NOT NULL,
  value DECIMAL(12,4) NOT NULL,
  measured_at DATETIME NOT NULL,
  UNIQUE (station_id, parameter_id, measured_at),
  FOREIGN KEY (station_id) REFERENCES stations(station_id),
  FOREIGN KEY (parameter_id) REFERENCES parameters(parameter_id)
);

CREATE TABLE thresholds (
  threshold_id INT AUTO_INCREMENT PRIMARY KEY,
  parameter_id INT NOT NULL,
  limit_value DECIMAL(12,4) NOT NULL,
  limit_type VARCHAR(10) NOT NULL,
  source VARCHAR(100) NOT NULL,
  UNIQUE (parameter_id, limit_type),
  FOREIGN KEY (parameter_id) REFERENCES parameters(parameter_id)
);

INSERT INTO regions (name)
VALUES ('Tarkwa'), ('Accra'), ('Cape Coast');

INSERT INTO stations (name, station_type, region_id, latitude, longitude)
VALUES
  ('UMaT Campus', 'air_weather', 1, 5.298161, -2.000071),
  ('Tarkwa Town', 'air_weather', 1, 5.310940, -1.992430),
  ('Bonsa River', 'water', 1, 5.265000, -2.148333),
  ('UG Campus (Legon)', 'air_weather', 2, 5.639422, -0.167252),
  ('Tema', 'air_weather', 2, 5.669800, -0.016570),
  ('Korle Lagoon', 'water', 2, 5.534550, -0.219720),
  ('Cape Coast Town', 'air_weather', 3, 5.091600, -1.251870),
  ('UCC Campus', 'air_weather', 3, 5.103640, -1.282490),
  ('Fosu Lagoon', 'water', 3, 5.112154, -1.262117);

INSERT INTO parameters (name, category, unit, min_valid, max_valid)
VALUES
  ('PM2.5', 'air', 'µg/m³', 0, 1000),
  ('PM10', 'air', 'µg/m³', 0, 2000),
  ('NO₂ (nitrogen dioxide)', 'air', 'µg/m³', 0, 1000),
  ('Air temperature', 'temperature', '°C', 10, 50),
  ('Rainfall', 'rainfall', 'mm', 0, 500),
  ('pH', 'water', NULL, 0, 14),
  ('Turbidity', 'water', 'NTU', 0, 5000),
  ('Dissolved oxygen', 'water', 'mg/L', 0, 20);

INSERT INTO thresholds (parameter_id, limit_value, limit_type, source)
VALUES
  (1, 15, 'maximum', 'WHO 2021 guideline'),
  (2, 45, 'maximum', 'WHO 2021 guideline'),
  (3, 25, 'maximum', 'WHO guideline'),
  (6, 6.5, 'minimum', 'Typical water range'),
  (6, 8.5, 'maximum', 'Typical water range'),
  (7, 5, 'maximum', 'Typical water guideline'),
  (8, 5, 'minimum', 'Typical minimum for healthy water');

INSERT INTO measurements (station_id, parameter_id, value, measured_at)
VALUES
  (1, 1, 18.4, '2024-01-01 00:00:00'),
  (1, 2, 31.7, '2024-01-01 00:00:00'),
  (1, 3, 19.2, '2024-01-01 00:00:00'),
  (1, 4, 28.4, '2024-01-01 00:00:00'),
  (1, 5, 2.3, '2024-01-01 00:00:00'),
  (2, 1, 22.6, '2024-01-01 00:00:00'),
  (2, 2, 40.1, '2024-01-01 00:00:00'),
  (2, 3, 17.8, '2024-01-01 00:00:00'),
  (2, 4, 29.1, '2024-01-01 00:00:00'),
  (2, 5, 0.0, '2024-01-01 00:00:00'),
  (3, 6, 7.1, '2024-01-01 00:00:00'),
  (3, 7, 10.2, '2024-01-01 00:00:00'),
  (3, 8, 5.8, '2024-01-01 00:00:00'),
  (4, 1, 12.7, '2024-01-01 00:00:00'),
  (4, 2, 28.9, '2024-01-01 00:00:00'),
  (4, 3, 14.3, '2024-01-01 00:00:00'),
  (5, 1, 31.5, '2024-01-01 00:00:00'),
  (5, 5, 4.1, '2024-01-01 00:00:00'),
  (6, 6, 7.4, '2024-01-01 00:00:00'),
  (6, 8, 4.6, '2024-01-01 00:00:00');
