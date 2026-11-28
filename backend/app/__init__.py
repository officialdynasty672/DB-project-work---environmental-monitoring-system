from pathlib import Path

from flask import Flask, jsonify, request

from .db import DatabaseUnavailable


def create_app():
    # Keep templates and assets in frontend/, where frontend work belongs.
    project_root = Path(__file__).resolve().parents[2]
    frontend = project_root / "frontend"

    app = Flask(
        __name__,
        template_folder=str(frontend / "templates"),
        static_folder=str(frontend / "static"),
    )

    from .routes import pages, api

    app.register_blueprint(pages)
    app.register_blueprint(api)

    @app.errorhandler(DatabaseUnavailable)
    def database_error(_error):
        message = "Cannot connect to MySQL. Check backend/.env and make sure MySQL is running."
        if request.path.startswith("/api/"):
            return jsonify({"error": message}), 503
        return message, 503

    return app
