import hashlib
import math
import os
import re
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from flask import Flask, jsonify, request

DB_PATH = os.environ.get(
    "PARKX_DB_PATH",
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "parkx.db")),
)
app = Flask(__name__)


@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def calculate_parking_fee(base_rate: float, ev_surcharge: float, hours: float, is_ev: bool, start_hour: int) -> dict:
    clamped_hours = max(0.5, min(24.0, float(hours)))
    is_peak = 8 <= start_hour <= 19
    peak_multiplier = 1.15 if is_peak else 1.0
    base_fee = round(base_rate * clamped_hours * peak_multiplier, 2)
    ev_fee = round(ev_surcharge * clamped_hours, 2) if is_ev else 0.0
    service_fee = 0.75
    total = round(base_fee + ev_fee + service_fee, 2)
    return {
        "hours": clamped_hours,
        "isPeak": is_peak,
        "peakMultiplier": peak_multiplier,
        "baseFee": base_fee,
        "evFee": ev_fee,
        "serviceFee": service_fee,
        "total": total,
    }


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=64)
    return f"{salt}:{derived.hex()}"


@app.get("/api/health")
def health():
    return jsonify({
        "ok": True,
        "service": "parkx-flask",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })


@app.get("/api/facilities")
def list_facilities():
    with get_db() as conn:
        facilities = conn.execute("SELECT * FROM facilities").fetchall()
        out = []
        for f in facilities:
            counts = conn.execute(
                """
                SELECT COUNT(*) AS total,
                       SUM(CASE WHEN status = 'available' THEN 1 ELSE 0 END) AS available,
                       SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) AS reserved,
                       SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) AS occupied
                FROM slots WHERE facility_id = ?
                """,
                (f["id"],),
            ).fetchone()
            out.append({
                "id": f["id"],
                "name": f["name"],
                "address": f["address"],
                "baseRate": f["base_rate"],
                "evSurcharge": f["ev_surcharge"],
                "status": f["status"],
                "totalLevels": f["total_levels"],
                "totalSlots": counts["total"] or 0,
                "availableSlots": counts["available"] or 0,
                "reservedSlots": counts["reserved"] or 0,
                "occupiedSlots": counts["occupied"] or 0,
            })
        return jsonify({"facilities": out})


@app.get("/api/facilities/<facility_id>/slots")
def list_slots(facility_id: str):
    level_id = request.args.get("levelId")
    with get_db() as conn:
        facility = conn.execute(
            "SELECT 1 FROM facilities WHERE id = ?", (facility_id,)
        ).fetchone()
        if not facility:
            return jsonify({"error": "Facility not found"}), 404

        if level_id:
            known_level = conn.execute(
                "SELECT 1 FROM slots WHERE facility_id = ? AND level_id = ? LIMIT 1",
                (facility_id, level_id),
            ).fetchone()
            if not known_level:
                return jsonify({"error": "Invalid parking level"}), 400
            rows = conn.execute(
                "SELECT * FROM slots WHERE facility_id = ? AND level_id = ? ORDER BY row_side, slot_index",
                (facility_id, level_id),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM slots WHERE facility_id = ? ORDER BY level_id, row_side, slot_index",
                (facility_id,),
            ).fetchall()
        return jsonify({"slots": [dict(r) for r in rows]})


@app.post("/api/pricing/quote")
def pricing_quote():
    payload = request.get_json(silent=True)
    if payload is None and request.get_data(cache=True).strip():
        return jsonify({"error": "A valid JSON object is required"}), 400
    if payload is None:
        payload = {}
    if not isinstance(payload, dict):
        return jsonify({"error": "A valid JSON object is required"}), 400

    raw_facility_id = payload.get("facilityId", "central-tower")
    if not isinstance(raw_facility_id, str) or not raw_facility_id.strip():
        return jsonify({"error": "Facility ID must be a non-empty string"}), 400
    facility_id = raw_facility_id.strip()
    slot_id = payload.get("slotId")
    if slot_id is not None and not isinstance(slot_id, str):
        return jsonify({"error": "Slot ID must be a string"}), 400

    raw_hours = payload.get("hours", 2)
    if isinstance(raw_hours, bool):
        return jsonify({"error": "Hours must be a finite number"}), 400
    try:
        hours = float(raw_hours)
    except (TypeError, ValueError):
        return jsonify({"error": "Hours must be a finite number"}), 400
    if not math.isfinite(hours):
        return jsonify({"error": "Hours must be a finite number"}), 400

    start_time = payload.get("startTime", "20:00")
    if (
        not isinstance(start_time, str)
        or not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", start_time)
    ):
        return jsonify({"error": "Start time must use HH:MM in 24-hour time"}), 400
    start_hour = int(start_time.split(":")[0])

    with get_db() as conn:
        fac = conn.execute("SELECT base_rate, ev_surcharge FROM facilities WHERE id = ?", (facility_id,)).fetchone()
        if not fac:
            return jsonify({"error": "Facility not found"}), 404
        is_ev = False
        if slot_id:
            slot = conn.execute("SELECT ev_power FROM slots WHERE id = ?", (str(slot_id),)).fetchone()
            is_ev = bool(slot and slot["ev_power"])
        quote = calculate_parking_fee(fac["base_rate"], fac["ev_surcharge"], hours, is_ev, start_hour)
        return jsonify({"quote": quote})


@app.get("/api/reservations")
def list_reservations():
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM reservations ORDER BY created_at DESC").fetchall()
        return jsonify({"reservations": [dict(r) for r in rows]})


if __name__ == "__main__":
    port = int(os.environ.get("FLASK_PORT", "5001"))
    app.run(host="0.0.0.0", port=port)
