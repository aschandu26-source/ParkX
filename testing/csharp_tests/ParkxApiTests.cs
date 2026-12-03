using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using NUnit.Framework;

namespace ParkX.Tests;

[TestFixture]
public sealed class ParkxApiTests
{
    private static HttpClient Api => ParkxApiFixture.Client;

    [Test]
    public async Task Health_reports_the_primary_parkx_api()
    {
        using var response = await Api.GetAsync("api/health");
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That(body.GetProperty("ok").GetBoolean(), Is.True);
        Assert.That(body.GetProperty("service").GetString(), Is.EqualTo("parkx-api"));
    }

    [Test]
    public async Task Facilities_include_slot_counts_and_rates()
    {
        using var response = await Api.GetAsync("api/facilities");
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        var central = body.GetProperty("facilities")
            .EnumerateArray()
            .Single(facility => facility.GetProperty("id").GetString() == "central-tower");

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That(central.GetProperty("totalSlots").GetInt32(), Is.GreaterThan(0));
        Assert.That(central.GetProperty("baseRate").GetDouble(), Is.GreaterThan(0));
        Assert.That(central.GetProperty("availableSlots").GetInt32(), Is.GreaterThan(0));
    }

    [Test]
    public async Task Slots_reject_an_unknown_parking_level()
    {
        using var response = await Api.GetAsync(
            "api/facilities/central-tower/slots?levelId=UNKNOWN");
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
        Assert.That(body.GetProperty("error").GetString(), Does.Contain("Invalid parking level"));
    }

    [Test]
    public async Task Pricing_quote_uses_peak_rate_and_ev_surcharge()
    {
        var evSlot = await FindAvailableSlot(evOnly: true);
        using var response = await Api.PostAsJsonAsync(
            "api/pricing/quote",
            new
            {
                facilityId = "central-tower",
                slotId = evSlot.GetProperty("id").GetString(),
                hours = 2,
                startTime = "14:00",
            });
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        Assert.That(body.GetProperty("quote").GetProperty("isPeak").GetBoolean(), Is.True);
        Assert.That(
            body.GetProperty("quote").GetProperty("total").GetDouble(),
            Is.EqualTo(14.10).Within(0.001));
    }

    [Test]
    public async Task Reservation_rejects_missing_required_fields()
    {
        using var response = await Api.PostAsJsonAsync("api/reservations", new { });
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
        Assert.That(body.GetProperty("error").GetString(), Does.Contain("required"));
    }

    [Test]
    public async Task Registration_rejects_a_short_password()
    {
        using var response = await Api.PostAsJsonAsync(
            "api/auth/register",
            new
            {
                name = "Test Driver",
                email = $"short-{Guid.NewGuid():N}@parkx.test",
                password = "123",
            });

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
    }

    [Test]
    public async Task Customer_session_cannot_access_admin_overview()
    {
        using var registration = await Api.PostAsJsonAsync(
            "api/auth/register",
            new
            {
                name = "Customer Test",
                email = $"customer-{Guid.NewGuid():N}@parkx.test",
                password = "ParkxTest123!",
            });
        var registrationBody = await registration.Content.ReadFromJsonAsync<JsonElement>();
        using var request = new HttpRequestMessage(HttpMethod.Get, "api/admin/overview");
        request.Headers.Authorization = new(
            "Bearer",
            registrationBody.GetProperty("token").GetString());

        using var response = await Api.SendAsync(request);

        Assert.That(registration.StatusCode, Is.EqualTo(HttpStatusCode.Created));
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
    }

    [Test]
    public async Task Normal_vehicle_cannot_reserve_an_ev_charging_slot()
    {
        var evSlot = await FindAvailableSlot(evOnly: true);
        using var response = await Api.PostAsJsonAsync(
            "api/reservations",
            ReservationPayload(evSlot, "Normal"));
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Conflict));
        Assert.That(body.GetProperty("error").GetString(), Does.Contain("electric vehicles"));
    }

    [Test]
    public async Task Booking_and_cancellation_update_slot_and_payment_state()
    {
        var slot = await FindAvailableSlot(evOnly: false);
        using var created = await Api.PostAsJsonAsync(
            "api/reservations",
            ReservationPayload(slot, "Normal"));
        var createdBody = await created.Content.ReadFromJsonAsync<JsonElement>();
        var reservationId = createdBody.GetProperty("reservation").GetProperty("id").GetString();
        var slotId = slot.GetProperty("id").GetString();

        try
        {
            Assert.That(created.StatusCode, Is.EqualTo(HttpStatusCode.Created));
            Assert.That(await ReadSlotStatus(slotId!), Is.EqualTo("reserved"));
            Assert.That(
                createdBody.GetProperty("payment").GetProperty("status").GetString(),
                Is.EqualTo("Paid"));

            using var cancelled = await Api.PostAsJsonAsync(
                $"api/reservations/{reservationId}/cancel",
                new { });
            Assert.That(cancelled.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(await ReadSlotStatus(slotId!), Is.EqualTo("available"));

            using var paymentsResponse = await Api.GetAsync("api/payments");
            var paymentsBody = await paymentsResponse.Content.ReadFromJsonAsync<JsonElement>();
            var payment = paymentsBody.GetProperty("payments")
                .EnumerateArray()
                .Single(item =>
                    item.GetProperty("reservationId").GetString() == reservationId);
            Assert.That(payment.GetProperty("status").GetString(), Is.EqualTo("Refunded"));

            using var repeated = await Api.PostAsJsonAsync(
                $"api/reservations/{reservationId}/cancel",
                new { });
            Assert.That(repeated.StatusCode, Is.EqualTo(HttpStatusCode.BadRequest));
        }
        finally
        {
            if (!string.IsNullOrWhiteSpace(reservationId))
            {
                using var cleanup = await Api.PostAsJsonAsync(
                    $"api/reservations/{reservationId}/cancel",
                    new { });
            }
        }
    }

    [Test]
    public async Task Duplicate_overlapping_booking_is_rejected()
    {
        var slot = await FindAvailableSlot(evOnly: false);
        using var first = await Api.PostAsJsonAsync(
            "api/reservations",
            ReservationPayload(slot, "Normal"));
        var firstBody = await first.Content.ReadFromJsonAsync<JsonElement>();
        var reservationId = firstBody.GetProperty("reservation").GetProperty("id").GetString();

        try
        {
            using var duplicate = await Api.PostAsJsonAsync(
                "api/reservations",
                ReservationPayload(slot, "Normal"));
            var duplicateBody = await duplicate.Content.ReadFromJsonAsync<JsonElement>();

            Assert.That(first.StatusCode, Is.EqualTo(HttpStatusCode.Created));
            Assert.That(duplicate.StatusCode, Is.EqualTo(HttpStatusCode.Conflict));
            Assert.That(
                duplicateBody.GetProperty("error").GetString(),
                Does.Contain("overlapping"));
        }
        finally
        {
            if (!string.IsNullOrWhiteSpace(reservationId))
            {
                using var cleanup = await Api.PostAsJsonAsync(
                    $"api/reservations/{reservationId}/cancel",
                    new { });
            }
        }
    }

    [Test]
    public async Task Unknown_reservation_cannot_be_cancelled()
    {
        using var response = await Api.PostAsJsonAsync(
            "api/reservations/PKX-MISSING/cancel",
            new { });

        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
    }

    private static object ReservationPayload(JsonElement slot, string vehicleMode) => new
    {
        facilityId = "central-tower",
        slotId = slot.GetProperty("id").GetString(),
        vehicleMode,
        reservationDate = "2099-12-01",
        startTime = "10:00",
        durationHours = 2,
    };

    private static async Task<JsonElement> FindAvailableSlot(bool evOnly)
    {
        using var response = await Api.GetAsync(
            "api/facilities/central-tower/slots?levelId=L1");
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        var slot = body.GetProperty("slots")
            .EnumerateArray()
            .FirstOrDefault(candidate =>
                candidate.GetProperty("status").GetString() == "available"
                && candidate.TryGetProperty("evPower", out var power) == evOnly
                && (!evOnly || !string.IsNullOrWhiteSpace(power.GetString())));

        if (slot.ValueKind == JsonValueKind.Undefined)
        {
            throw new AssertionException(
                $"No available {(evOnly ? "EV" : "standard")} slot was returned.");
        }

        return slot;
    }

    private static async Task<string?> ReadSlotStatus(string slotId)
    {
        using var response = await Api.GetAsync(
            "api/facilities/central-tower/slots?levelId=L1");
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return body.GetProperty("slots")
            .EnumerateArray()
            .Single(slot => slot.GetProperty("id").GetString() == slotId)
            .GetProperty("status")
            .GetString();
    }
}
