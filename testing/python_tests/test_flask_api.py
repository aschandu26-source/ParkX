import hashlib
import hmac
import math

import pytest

from backend.app import calculate_parking_fee, hash_password


def test_health_endpoint_identifies_flask_service(client):
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json["ok"] is True
    assert response.json["service"] == "parkx-flask"
    assert response.json["timestamp"]


def test_facilities_endpoint_reports_actual_slot_status_counts(client):
    response = client.get("/api/facilities")

    assert response.status_code == 200
    facility = response.json["facilities"][0]
    assert facility["id"] == "central-tower"
    assert facility["totalSlots"] == 4
    assert facility["availableSlots"] == 2
    assert facility["occupiedSlots"] == 1
    assert facility["reservedSlots"] == 1


def test_slots_endpoint_filters_by_known_level_and_preserves_status(client):
    response = client.get("/api/facilities/central-tower/slots?levelId=L2")

    assert response.status_code == 200
    assert [slot["status"] for slot in response.json["slots"]] == [
        "occupied",
        "reserved",
    ]


def test_slots_endpoint_rejects_unknown_facility_and_level(client):
    missing_facility = client.get("/api/facilities/missing/slots")
    invalid_level = client.get(
        "/api/facilities/central-tower/slots?levelId=NOT-A-LEVEL"
    )

    assert missing_facility.status_code == 404
    assert missing_facility.json["error"] == "Facility not found"
    assert invalid_level.status_code == 400
    assert invalid_level.json["error"] == "Invalid parking level"


def test_reservations_endpoint_lists_records_without_creating_bookings(client):
    response = client.get("/api/reservations")

    assert response.status_code == 200
    assert [reservation["id"] for reservation in response.json["reservations"]] == [
        "PKX-FLASK-1"
    ]


def test_pricing_helper_calculates_peak_ev_fee():
    quote = calculate_parking_fee(
        base_rate=4.5,
        ev_surcharge=1.5,
        hours=2,
        is_ev=True,
        start_hour=14,
    )

    assert quote == {
        "hours": 2.0,
        "isPeak": True,
        "peakMultiplier": 1.15,
        "baseFee": 10.35,
        "evFee": 3.0,
        "serviceFee": 0.75,
        "total": 14.1,
    }


@pytest.mark.parametrize(
    ("hours", "expected_hours"),
    [(0, 0.5), (-1, 0.5), (24, 24), (25, 24)],
)
def test_pricing_endpoint_clamps_duration_to_implemented_bounds(
    client, hours, expected_hours
):
    response = client.post(
        "/api/pricing/quote",
        json={"facilityId": "central-tower", "hours": hours},
    )

    assert response.status_code == 200
    assert response.json["quote"]["hours"] == expected_hours


@pytest.mark.parametrize(
    "hours",
    ["not-a-number", None, [], True, math.inf],
)
def test_pricing_endpoint_rejects_non_finite_or_non_numeric_duration(client, hours):
    response = client.post(
        "/api/pricing/quote",
        json={"facilityId": "central-tower", "hours": hours},
    )

    assert response.status_code == 400
    assert "Hours" in response.json["error"]


def test_pricing_endpoint_rejects_invalid_json_and_time(client):
    invalid_json = client.post(
        "/api/pricing/quote",
        data="{",
        content_type="application/json",
    )
    invalid_time = client.post(
        "/api/pricing/quote",
        json={"facilityId": "central-tower", "startTime": "24:00"},
    )

    assert invalid_json.status_code == 400
    assert invalid_json.json["error"] == "A valid JSON object is required"
    assert invalid_time.status_code == 400
    assert "Start time" in invalid_time.json["error"]


def test_pricing_endpoint_reports_unknown_facility(client):
    response = client.post(
        "/api/pricing/quote",
        json={"facilityId": "missing"},
    )

    assert response.status_code == 404
    assert response.json["error"] == "Facility not found"


def test_password_hash_uses_a_unique_salt_and_verifies_with_scrypt():
    first = hash_password("ParkxTest123!")
    second = hash_password("ParkxTest123!")
    salt, digest = first.split(":")
    expected = hashlib.scrypt(
        b"ParkxTest123!",
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    )

    assert salt != second.split(":")[0]
    assert hmac.compare_digest(digest, expected.hex())
    assert not hmac.compare_digest(digest, second.split(":")[1])
