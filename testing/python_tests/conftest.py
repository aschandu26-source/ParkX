import sqlite3

import pytest

from backend import app as backend_module


@pytest.fixture
def client(tmp_path, monkeypatch):
    database_path = tmp_path / "parkx-flask-test.db"
    connection = sqlite3.connect(database_path)
    connection.executescript(
        """
        CREATE TABLE facilities (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            address TEXT NOT NULL,
            base_rate REAL NOT NULL,
            ev_surcharge REAL NOT NULL,
            status TEXT NOT NULL,
            total_levels INTEGER NOT NULL
        );
        CREATE TABLE slots (
            id TEXT PRIMARY KEY,
            facility_id TEXT NOT NULL,
            level_id TEXT NOT NULL,
            level_label TEXT NOT NULL,
            slot_code TEXT NOT NULL,
            row_side TEXT NOT NULL,
            slot_index INTEGER NOT NULL,
            slot_type TEXT NOT NULL,
            ev_power TEXT,
            status TEXT NOT NULL,
            distance_meters INTEGER NOT NULL,
            maneuver TEXT NOT NULL,
            maneuver_distance TEXT NOT NULL
        );
        CREATE TABLE reservations (
            id TEXT PRIMARY KEY,
            customer_name TEXT NOT NULL,
            vehicle_plate TEXT NOT NULL,
            facility_id TEXT NOT NULL,
            slot_id TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        INSERT INTO facilities
            (id, name, address, base_rate, ev_surcharge, status, total_levels)
        VALUES
            ('central-tower', 'Central Parking Tower', 'Test address', 4.5, 1.5, 'Open', 2);
        INSERT INTO slots VALUES
            ('slot-regular', 'central-tower', 'L1', 'Level 1', 'P1-01', 'Left', 1,
             'Standard Covered', '', 'available', 100, 'Continue straight', '20m'),
            ('slot-ev', 'central-tower', 'L1', 'Level 1', 'P1-02', 'Right', 2,
             'EV Charging', '11 kW AC', 'available', 120, 'Turn right', '30m'),
            ('slot-occupied', 'central-tower', 'L2', 'Level 2', 'P2-01', 'Left', 1,
             'Standard Covered', '', 'occupied', 200, 'Turn left', '40m'),
            ('slot-reserved', 'central-tower', 'L2', 'Level 2', 'P2-02', 'Right', 2,
             'Standard Covered', '', 'reserved', 220, 'Continue straight', '50m');
        INSERT INTO reservations
            (id, customer_name, vehicle_plate, facility_id, slot_id, status, created_at)
        VALUES ('PKX-FLASK-1', 'Test Driver', 'QA-1234', 'central-tower', 'slot-reserved', 'Confirmed', '2026-01-01T10:00:00Z');
        """
    )
    connection.commit()
    connection.close()

    monkeypatch.setattr(backend_module, "DB_PATH", str(database_path))
    with backend_module.app.test_client() as test_client:
        yield test_client
