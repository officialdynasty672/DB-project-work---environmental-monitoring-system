import os
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import mysql.connector
from dotenv import load_dotenv


class DatabaseUnavailable(Exception):
    """Raised when the app cannot open its MySQL connection."""


load_dotenv(Path(__file__).resolve().parents[1] / ".env")


def connect():
    try:
        return mysql.connector.connect(
            host=os.getenv("DB_HOST", "127.0.0.1"),
            port=int(os.getenv("DB_PORT", "3306")),
            user=os.getenv("DB_USER", "root"),
            password=os.getenv("DB_PASSWORD", ""),
            database=os.getenv("DB_NAME", "environmental_monitoring"),
        )
    except mysql.connector.Error as exc:
        raise DatabaseUnavailable from exc


def _plain(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, datetime):
        return value.isoformat(sep=" ")
    if isinstance(value, date):
        return value.isoformat()
    return value


def fetch_all(sql, values=()):
    connection = connect()
    cursor = connection.cursor(dictionary=True)
    try:
        cursor.execute(sql, values)
        return [{key: _plain(value) for key, value in row.items()} for row in cursor.fetchall()]
    finally:
        cursor.close()
        connection.close()


def fetch_one(sql, values=()):
    rows = fetch_all(sql, values)
    return rows[0] if rows else None
