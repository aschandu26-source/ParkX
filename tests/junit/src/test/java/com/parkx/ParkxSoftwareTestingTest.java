package com.parkx;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.ClassOrderer;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestClassOrder;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.TestMethodOrder;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.extension.ExtensionContext;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.junit.jupiter.api.extension.TestWatcher;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.Keys;
import org.openqa.selenium.OutputType;
import org.openqa.selenium.TakesScreenshot;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;
import org.openqa.selenium.support.ui.WebDriverWait;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestClassOrder(ClassOrderer.OrderAnnotation.class)
class ParkxSoftwareTestingTest {
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final HttpClient HTTP = HttpClient.newHttpClient();
  private static final Map<String, Integer> LEVEL_CAPACITIES = Map.of(
      "B1", 120,
      "B2", 100,
      "B3", 90,
      "G", 80,
      "L1", 110,
      "L2", 100);

  private Path projectRoot;
  private Path testDataDirectory;
  private Process serverProcess;
  private URI baseUri;
  private URI webUri;

  @BeforeAll
  void startIsolatedApplication() throws Exception {
    projectRoot = Path.of(System.getProperty("parkx.project.root", "."))
        .toAbsolutePath()
        .normalize();
    String configuredApiUrl = System.getenv("PARKX_API_URL");
    String configuredBaseUrl = System.getenv("PARKX_BASE_URL");
    if ((configuredApiUrl != null && !configuredApiUrl.isBlank()
            || configuredBaseUrl != null && !configuredBaseUrl.isBlank())
        && !"true".equalsIgnoreCase(
            System.getenv("PARKX_ALLOW_TEST_TARGET_MUTATIONS"))) {
      throw new IllegalStateException(
          "PARKX_API_URL/PARKX_BASE_URL override a test target that may be mutated. "
              + "Use only an isolated local test instance and set "
              + "PARKX_ALLOW_TEST_TARGET_MUTATIONS=true.");
    }

    if (configuredApiUrl != null && !configuredApiUrl.isBlank()) {
      baseUri = normalizeBaseUri(configuredApiUrl);
      webUri = configuredBaseUrl == null || configuredBaseUrl.isBlank()
          ? baseUri
          : normalizeBaseUri(configuredBaseUrl);
      HttpResponse<String> health = send("GET", "api/health", null);
      assertEquals(200, health.statusCode(), health.body());
      assertTrue(json(health).path("ok").asBoolean(), health.body());
      return;
    }

    assertTrue(Files.isRegularFile(projectRoot.resolve("server.ts")),
        "PARKX server.ts must exist at " + projectRoot);
    assertTrue(Files.isRegularFile(projectRoot.resolve("node_modules/tsx/dist/cli.mjs")),
        "Run npm install before mvn clean test.");

    int port;
    try (ServerSocket socket = new ServerSocket(0)) {
      port = socket.getLocalPort();
    }
    baseUri = URI.create("http://127.0.0.1:" + port + "/");
    webUri = configuredBaseUrl == null || configuredBaseUrl.isBlank()
        ? baseUri
        : normalizeBaseUri(configuredBaseUrl);
    testDataDirectory = Files.createTempDirectory("parkx-junit-");
    Path logFile = projectRoot.resolve("target/parkx-test-server.log");
    Files.createDirectories(logFile.getParent());

    ProcessBuilder processBuilder = new ProcessBuilder(
        "node",
        projectRoot.resolve("node_modules/tsx/dist/cli.mjs").toString(),
        "server.ts");
    processBuilder.directory(projectRoot.toFile());
    processBuilder.redirectErrorStream(true);
    processBuilder.redirectOutput(logFile.toFile());
    processBuilder.environment().put("NODE_ENV", "development");
    processBuilder.environment().put("PORT", Integer.toString(port));
    processBuilder.environment().put("PARKX_PORT", Integer.toString(port));
    processBuilder.environment().put(
        "PARKX_DB_PATH",
        testDataDirectory.resolve("parkx-test.db").toString());
    processBuilder.environment().remove("PARKX_ADMIN_PASSCODE");
    serverProcess = processBuilder.start();

    long deadline = System.nanoTime() + Duration.ofSeconds(90).toNanos();
    while (System.nanoTime() < deadline) {
      if (!serverProcess.isAlive()) {
        throw new IllegalStateException(
            "PARKX server exited during startup. See " + logFile + "\n"
                + Files.readString(logFile));
      }
      try {
        HttpResponse<String> health = send("GET", "api/health", null);
        if (health.statusCode() == 200 && json(health).path("ok").asBoolean()) {
          return;
        }
      } catch (IOException notReady) {
        Thread.sleep(250);
      }
    }
    throw new IllegalStateException(
        "PARKX server did not become ready within 90 seconds. See " + logFile);
  }

  private URI normalizeBaseUri(String value) {
    URI uri = URI.create(value.endsWith("/") ? value : value + "/");
    if (!"http".equalsIgnoreCase(uri.getScheme())
        && !"https".equalsIgnoreCase(uri.getScheme())
        || uri.getHost() == null) {
      throw new IllegalArgumentException("Test URLs must use HTTP(S) and include a host: " + value);
    }
    try {
      if (!InetAddress.getByName(uri.getHost()).isLoopbackAddress()) {
        throw new IllegalArgumentException(
            "Mutating test targets must be on loopback; refusing " + value);
      }
    } catch (IOException error) {
      throw new IllegalArgumentException("Cannot resolve test target host: " + value, error);
    }
    return uri;
  }

  @AfterAll
  void stopIsolatedApplication() throws Exception {
    if (serverProcess != null) {
      List<ProcessHandle> descendants = serverProcess.toHandle().descendants().toList();
      descendants.forEach(ProcessHandle::destroy);
      serverProcess.destroy();
      boolean serverStopped = serverProcess.waitFor(10, TimeUnit.SECONDS);
      if (!serverStopped) {
        serverProcess.destroyForcibly();
        serverProcess.waitFor(10, TimeUnit.SECONDS);
      }
      for (ProcessHandle descendant : descendants) {
        if (descendant.isAlive()) {
          descendant.destroyForcibly();
        }
        descendant.onExit().get(10, TimeUnit.SECONDS);
      }
    }
    if (testDataDirectory != null && Files.exists(testDataDirectory)) {
      for (int attempt = 0; attempt < 20; attempt++) {
        try {
          try (Stream<Path> paths = Files.walk(testDataDirectory)) {
            for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) {
              Files.deleteIfExists(path);
            }
          }
          return;
        } catch (IOException fileStillInUse) {
          if (attempt == 19) {
            throw fileStillInUse;
          }
          Thread.sleep(250);
        }
      }
    }
  }

  private HttpResponse<String> send(String method, String path, JsonNode body)
      throws IOException, InterruptedException {
    return send(method, path, body, null);
  }

  private HttpResponse<String> send(
      String method,
      String path,
      JsonNode body,
      String token) throws IOException, InterruptedException {
    HttpRequest.BodyPublisher publisher = body == null
        ? HttpRequest.BodyPublishers.noBody()
        : HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body));
    HttpRequest.Builder requestBuilder = HttpRequest.newBuilder(baseUri.resolve(path))
        .header("Content-Type", "application/json");
    if (token != null && !token.isBlank()) {
      requestBuilder.header("Authorization", "Bearer " + token);
    }
    HttpRequest request = requestBuilder.method(method, publisher).build();
    return HTTP.send(request, HttpResponse.BodyHandlers.ofString());
  }

  private HttpResponse<byte[]> sendBytes(String path)
      throws IOException, InterruptedException {
    HttpRequest request = HttpRequest.newBuilder(baseUri.resolve(path)).GET().build();
    return HTTP.send(request, HttpResponse.BodyHandlers.ofByteArray());
  }

  private JsonNode json(HttpResponse<String> response) throws IOException {
    return JSON.readTree(response.body());
  }

  private JsonNode findAvailableSlot(String levelId, boolean evOnly)
      throws Exception {
    HttpResponse<String> response = send(
        "GET",
        "api/facilities/central-tower/slots?levelId=" + levelId,
        null);
    assertEquals(200, response.statusCode(), response.body());
    for (JsonNode slot : json(response).path("slots")) {
      boolean isEv = !slot.path("evPower").asText("").isBlank();
      if ("available".equals(slot.path("status").asText()) && isEv == evOnly) {
        return slot;
      }
    }
    throw new AssertionError(
        "No " + (evOnly ? "EV-compatible" : "standard")
            + " available slot on " + levelId);
  }

  private ObjectNode reservationRequest(JsonNode slot, String vehicleMode) {
    return JSON.createObjectNode()
        .put("facilityId", "central-tower")
        .put("slotId", slot.path("id").asText())
        .put("vehicleMode", vehicleMode)
        .put("reservationDate", "2099-12-01")
        .put("startTime", "10:00")
        .put("durationHours", 2);
  }

  private String createReservation(JsonNode slot, String vehicleMode)
      throws Exception {
    return createReservation(slot, vehicleMode, null);
  }

  private String createReservation(JsonNode slot, String vehicleMode, String token)
      throws Exception {
    HttpResponse<String> response = send(
        "POST",
        "api/reservations",
        reservationRequest(slot, vehicleMode),
        token);
    assertEquals(201, response.statusCode(), response.body());
    return json(response).path("reservation").path("id").asText();
  }

  private void cancelReservation(String reservationId) throws Exception {
    cancelReservation(reservationId, null);
  }

  private void cancelReservation(String reservationId, String token) throws Exception {
    HttpResponse<String> response = send(
        "POST",
        "api/reservations/" + reservationId + "/cancel",
        JSON.createObjectNode(),
        token);
    assertEquals(200, response.statusCode(), response.body());
  }

  @Order(1)
  @Nested
  @Tag("api")
  @TestMethodOrder(MethodOrderer.OrderAnnotation.class)
  class ApiIntegrationTests {
    @Test
    @Order(1)
    void listsSeededFacilities() throws Exception {
      HttpResponse<String> response = send("GET", "api/facilities", null);
      assertEquals(200, response.statusCode(), response.body());
      assertEquals(3, json(response).path("facilities").size());
      assertTrue(json(response).path("facilities").toString().contains("central-tower"));
    }

    @Test
    @Order(2)
    void reportsDistinctAvailabilityForEveryParkingLevel() throws Exception {
      HttpResponse<String> response = send(
          "GET",
          "api/facilities/central-tower/slots",
          null);
      assertEquals(200, response.statusCode(), response.body());

      Map<String, List<JsonNode>> slotsByLevel = new java.util.HashMap<>();
      for (JsonNode slot : json(response).path("slots")) {
        slotsByLevel.computeIfAbsent(
            slot.path("levelId").asText(),
            ignored -> new ArrayList<>()).add(slot);
      }
      assertEquals(LEVEL_CAPACITIES.keySet(), slotsByLevel.keySet());
      for (Map.Entry<String, Integer> level : LEVEL_CAPACITIES.entrySet()) {
        List<JsonNode> slots = slotsByLevel.get(level.getKey());
        assertEquals(level.getValue().intValue(), slots.size(), level.getKey());
        long accounted = slots.stream()
            .filter(slot -> List.of("available", "occupied", "reserved", "maintenance")
                .contains(slot.path("status").asText()))
            .count();
        assertEquals(level.getValue().longValue(), accounted, level.getKey());
      }
    }

    @Test
    @Order(3)
    void rejectsUnknownParkingLevels() throws Exception {
      HttpResponse<String> response = send(
          "GET",
          "api/facilities/central-tower/slots?levelId=INVALID",
          null);
      assertEquals(400, response.statusCode(), response.body());
      assertTrue(json(response).path("error").asText().contains("Invalid parking level"));
    }

    @Test
    @Order(4)
    void enforcesEvAndNormalChargingCompatibility() throws Exception {
      JsonNode evSlot = findAvailableSlot("L1", true);
      HttpResponse<String> rejectedNormal = send(
          "POST",
          "api/reservations",
          reservationRequest(evSlot, "Normal"));
      assertEquals(409, rejectedNormal.statusCode(), rejectedNormal.body());
      assertTrue(json(rejectedNormal).path("error").asText().contains("EV charging"));

      String evReservation = createReservation(evSlot, "EV");
      cancelReservation(evReservation);
    }

    @Test
    @Order(5)
    void allocatesASlotAndPreventsDuplicateOverlappingBookings() throws Exception {
      JsonNode slot = findAvailableSlot("L1", false);
      String reservationId = createReservation(slot, "Normal");
      try {
        HttpResponse<String> slotsAfterAllocation = send(
            "GET",
            "api/facilities/central-tower/slots?levelId=L1",
            null);
        JsonNode allocated = findSlot(json(slotsAfterAllocation), slot.path("id").asText());
        assertEquals("reserved", allocated.path("status").asText());

        HttpResponse<String> duplicate = send(
            "POST",
            "api/reservations",
            reservationRequest(slot, "Normal"));
        assertEquals(409, duplicate.statusCode(), duplicate.body());
        assertTrue(json(duplicate).path("error").asText().contains("overlapping"));
      } finally {
        cancelReservation(reservationId);
      }
    }

    @Test
    @Order(6)
    void cancellationReleasesTheParkingSlot() throws Exception {
      JsonNode slot = findAvailableSlot("L2", false);
      String reservationId = createReservation(slot, "Normal");
      cancelReservation(reservationId);

      HttpResponse<String> repeatedCancellation = send(
          "POST",
          "api/reservations/" + reservationId + "/cancel",
          JSON.createObjectNode());
      assertEquals(400, repeatedCancellation.statusCode(), repeatedCancellation.body());

      HttpResponse<String> slotsAfterCancellation = send(
          "GET",
          "api/facilities/central-tower/slots?levelId=L2",
          null);
      JsonNode released = findSlot(json(slotsAfterCancellation), slot.path("id").asText());
      assertEquals("available", released.path("status").asText());
    }

    @Test
    @Order(7)
    void calculatesParkingFeesThroughThePricingEndpoint() throws Exception {
      JsonNode evSlot = findAvailableSlot("L1", true);
      ObjectNode quoteRequest = JSON.createObjectNode()
          .put("facilityId", "central-tower")
          .put("slotId", evSlot.path("id").asText())
          .put("hours", 2)
          .put("startTime", "14:00");
      HttpResponse<String> response = send("POST", "api/pricing/quote", quoteRequest);

      assertEquals(200, response.statusCode(), response.body());
      JsonNode quote = json(response).path("quote");
      assertTrue(quote.path("isPeak").asBoolean());
      assertEquals(14.10, quote.path("total").asDouble(), 0.001);
    }

    @Test
    @Order(8)
    void rejectsMissingAndInvalidReservationInputs() throws Exception {
      HttpResponse<String> missing = send(
          "POST",
          "api/reservations",
          JSON.createObjectNode());
      assertEquals(400, missing.statusCode(), missing.body());

      JsonNode slot = findAvailableSlot("L1", false);
      HttpResponse<String> invalidMode = send(
          "POST",
          "api/reservations",
          reservationRequest(slot, "Hybrid"));
      assertEquals(400, invalidMode.statusCode(), invalidMode.body());
      assertTrue(json(invalidMode).path("error").asText().contains("Vehicle mode"));
    }

    @Test
    @Order(9)
    void exercisesRegistrationLoginProfileAndLogoutEndpoints() throws Exception {
      String email = "api-" + UUID.randomUUID() + "@parkx.test";
      ObjectNode registration = JSON.createObjectNode()
          .put("name", "API Test Driver")
          .put("email", email)
          .put("password", "ParkxTest123!")
          .put("vehicleModel", "Test Sedan")
          .put("vehiclePlate", "QA-1234")
          .put("evCapable", true);
      HttpResponse<String> registered = send(
          "POST",
          "api/auth/register",
          registration);
      assertEquals(201, registered.statusCode(), registered.body());
      String token = json(registered).path("token").asText();
      assertTrue(!token.isBlank());

      HttpResponse<String> profile = send("GET", "api/auth/me", null, token);
      assertEquals(email, json(profile).path("user").path("email").asText());

      ObjectNode update = JSON.createObjectNode()
          .put("name", "Updated API Driver")
          .put("phone", "555-0123")
          .put("vehicleModel", "Updated Sedan")
          .put("vehiclePlate", "QA-9876")
          .put("evCapable", false);
      HttpResponse<String> updated = send("PUT", "api/profile", update, token);
      assertEquals(200, updated.statusCode(), updated.body());
      assertEquals(
          "QA-9876",
          json(updated).path("user").path("vehiclePlate").asText());

      HttpResponse<String> duplicate = send(
          "POST",
          "api/auth/register",
          registration);
      assertEquals(409, duplicate.statusCode(), duplicate.body());

      HttpResponse<String> logout = send(
          "POST",
          "api/auth/logout",
          JSON.createObjectNode(),
          token);
      assertEquals(200, logout.statusCode(), logout.body());
      assertEquals(401, send("GET", "api/auth/me", null, token).statusCode());

      ObjectNode credentials = JSON.createObjectNode()
          .put("email", email)
          .put("password", "ParkxTest123!");
      HttpResponse<String> loggedIn = send("POST", "api/auth/login", credentials);
      assertEquals(200, loggedIn.statusCode(), loggedIn.body());
    }

    @Test
    @Order(10)
    void enforcesAdminAccessControl() throws Exception {
      HttpResponse<String> registered = send(
          "POST",
          "api/auth/register",
          JSON.createObjectNode()
              .put("name", "Customer Test")
              .put("email", "customer-" + UUID.randomUUID() + "@parkx.test")
              .put("password", "ParkxTest123!"));
      assertEquals(201, registered.statusCode(), registered.body());
      String customerToken = json(registered).path("token").asText();

      HttpResponse<String> denied = send(
          "GET",
          "api/admin/overview",
          null,
          customerToken);
      assertEquals(403, denied.statusCode(), denied.body());

      HttpResponse<String> claimed = send(
          "POST",
          "api/auth/claim-admin",
          JSON.createObjectNode().put("passcode", "test-admin-passcode"));
      assertEquals(201, claimed.statusCode(), claimed.body());
      String adminToken = json(claimed).path("token").asText();
      HttpResponse<String> overview = send(
          "GET",
          "api/admin/overview",
          null,
          adminToken);
      assertEquals(200, overview.statusCode(), overview.body());
    }

    @Test
    @Order(11)
    void servesGarageMediaAndUploadedCarModels() throws Exception {
      List<String> assets = new ArrayList<>(List.of(
          "videos/scene1_approach.mp4",
          "videos/scene2_entering.mp4",
          "videos/scene3_navigating.mp4",
          "videos/scene4_bay_approach.mp4",
          "videos/scene5_reversing.mp4",
          "videos/scene6_parked.mp4",
          "videos/cam_exterior_approach.mp4",
          "posters/scene1_approach.jpg",
          "posters/scene6_parked.jpg"));
      for (String model : List.of(
          "luxury-suv.glb",
          "boxy-off-roader.glb",
          "sport-sedan.glb",
          "luxury-limousine.glb",
          "executive-sedan.glb",
          "electric-fastback.glb",
          "mid-engine-supercar.glb")) {
        assets.add("models/parkx/" + model);
      }

      for (String asset : assets) {
        HttpResponse<byte[]> response = sendBytes(asset);
        assertEquals(200, response.statusCode(), asset);
        assertTrue(response.body().length > 1_000, asset);
      }
    }

    @Test
    @Order(12)
    void enforcesReservationOwnershipAndCompletesBookings() throws Exception {
      String email = "owner-" + UUID.randomUUID() + "@parkx.test";
      HttpResponse<String> registration = send(
          "POST",
          "api/auth/register",
          JSON.createObjectNode()
              .put("name", "Reservation Owner")
              .put("email", email)
              .put("password", "ParkxTest123!"));
      assertEquals(201, registration.statusCode(), registration.body());
      String token = json(registration).path("token").asText();

      JsonNode slot = findAvailableSlot("L2", false);
      String reservationId = createReservation(slot, "Normal", token);
      boolean cancelled = false;
      try {
        HttpResponse<String> unauthorized = send(
            "POST",
            "api/reservations/" + reservationId + "/complete",
            JSON.createObjectNode());
        assertEquals(403, unauthorized.statusCode(), unauthorized.body());

        HttpResponse<String> completed = send(
            "POST",
            "api/reservations/" + reservationId + "/complete",
            JSON.createObjectNode(),
            token);
        assertEquals(200, completed.statusCode(), completed.body());
        assertEquals("Parked", json(completed).path("status").asText());

        HttpResponse<String> cancellation = send(
            "POST",
            "api/reservations/" + reservationId + "/cancel",
            JSON.createObjectNode(),
            token);
        assertEquals(200, cancellation.statusCode(), cancellation.body());
        assertEquals("Cancelled", json(cancellation).path("status").asText());
        cancelled = true;

        HttpResponse<String> slotsAfterCancellation = send(
            "GET",
            "api/facilities/central-tower/slots?levelId=L2",
            null);
        assertEquals(
            "available",
            findSlot(json(slotsAfterCancellation), slot.path("id").asText())
                .path("status")
                .asText());
      } finally {
        if (!cancelled) {
          cancelReservation(reservationId, token);
        }
      }
    }
  }

  private JsonNode findSlot(JsonNode response, String slotId) {
    for (JsonNode slot : response.path("slots")) {
      if (slotId.equals(slot.path("id").asText())) {
        return slot;
      }
    }
    throw new AssertionError("Slot not found in API response: " + slotId);
  }

  @Order(2)
  @Nested
  @Tag("selenium")
  @TestInstance(TestInstance.Lifecycle.PER_CLASS)
  @TestMethodOrder(MethodOrderer.OrderAnnotation.class)
  class SeleniumAcceptanceTests {
    private WebDriver driver;
    private WebDriverWait wait;

    @RegisterExtension
    private final TestWatcher screenshotOnFailure = new TestWatcher() {
      @Override
      public void testFailed(ExtensionContext context, Throwable cause) {
        if (!(driver instanceof TakesScreenshot)) {
          return;
        }
        try {
          Path directory = projectRoot.resolve("testing/reports/selenium/screenshots");
          Files.createDirectories(directory);
          String name = context.getRequiredTestMethod().getName()
              .replaceAll("[^A-Za-z0-9._-]", "_");
          Files.write(
              directory.resolve(name + ".png"),
              ((TakesScreenshot) driver).getScreenshotAs(OutputType.BYTES));
        } catch (IOException error) {
          System.err.println("Could not save Selenium failure screenshot: " + error);
        }
      }
    };

    @BeforeAll
    void startChrome() {
      ChromeOptions options = new ChromeOptions();
      if (Boolean.parseBoolean(System.getProperty("parkx.selenium.headless", "true"))) {
        options.addArguments("--headless=new");
      }
      options.addArguments(
          "--no-sandbox",
          "--disable-dev-shm-usage",
          "--window-size=1600,1000");
      String chromeBinary = System.getProperty("parkx.chrome.binary");
      if (chromeBinary != null && !chromeBinary.isBlank()) {
        options.setBinary(chromeBinary);
      }
      driver = new ChromeDriver(options);
      driver.manage().timeouts().pageLoadTimeout(Duration.ofSeconds(60));
      driver.manage().timeouts().scriptTimeout(Duration.ofSeconds(30));
      wait = new WebDriverWait(driver, Duration.ofSeconds(120));
      driver.get(webUri.toString());
      wait.until(ExpectedConditions.titleContains("PARKX"));
    }

    @AfterAll
    void stopChrome() {
      if (driver != null) {
        driver.quit();
      }
    }

    @BeforeEach
    void returnToHome() {
      clickNavigation("HOME");
      wait.until(ExpectedConditions.visibilityOfElementLocated(
          By.cssSelector("button[aria-label^='Choose 3D camera view']")));
    }

    @Test
    @Order(1)
    void loadsHomepageAndSwitchesEvAndNormalVehicles() {
      assertTrue(driver.getTitle().contains("PARKX"));
      assertTrue(driver.findElement(By.cssSelector(
          "region[aria-label='Vehicle type and model'], [aria-label='Vehicle type and model']"))
          .isDisplayed());

      for (String modelFile : List.of(
          "luxury-suv.glb",
          "boxy-off-roader.glb",
          "sport-sedan.glb",
          "luxury-limousine.glb",
          "executive-sedan.glb",
          "electric-fastback.glb",
          "mid-engine-supercar.glb")) {
        String assetPath = "/models/parkx/" + modelFile;
        wait.until(currentDriver -> Boolean.TRUE.equals(
            ((JavascriptExecutor) currentDriver).executeScript(
                "return performance.getEntriesByType('resource')"
                    + ".some(entry => entry.name.includes(arguments[0])"
                    + " && entry.responseEnd > 0)",
                assetPath)));
      }
      wait.until(ExpectedConditions.invisibilityOfElementLocated(
          By.xpath("//*[normalize-space()='Loading 3D vehicles…']")));
      assertTrue(driver.findElements(By.cssSelector("[role='alert']")).isEmpty(),
          "All uploaded parked and selected vehicle models should load.");

      clickButtonByText("NORMAL");
      WebElement categoryControl = wait.until(
          ExpectedConditions.elementToBeClickable(
              By.cssSelector("select[aria-label='Vehicle model category']")));
      assertTrue(categoryControl.isEnabled());
      Map<String, String> normalModels = Map.of(
          "hatchback", "sport-sedan.glb",
          "sedan", "executive-sedan.glb",
          "suv", "luxury-suv.glb",
          "offroad", "boxy-off-roader.glb",
          "luxury", "luxury-limousine.glb",
          "sports", "mid-engine-supercar.glb");
      for (Map.Entry<String, String> model : normalModels.entrySet()) {
        Select categories = new Select(wait.until(
            ExpectedConditions.elementToBeClickable(
                By.cssSelector("select[aria-label='Vehicle model category']"))));
        categories.selectByValue(model.getKey());
        wait.until(currentDriver -> model.getKey().equals(
            currentDriver.findElement(
                By.cssSelector("select[aria-label='Vehicle model category']"))
                .getAttribute("value")));
        String assetPath = "/models/parkx/" + model.getValue();
        wait.until(currentDriver -> Boolean.TRUE.equals(
            ((JavascriptExecutor) currentDriver).executeScript(
                "return performance.getEntriesByType('resource')"
                    + ".some(entry => entry.name.includes(arguments[0])"
                    + " && entry.responseEnd > 0)",
                assetPath)));
      }

      clickButtonByText("EV");
      wait.until(currentDriver -> !currentDriver.findElement(
          By.cssSelector("select[aria-label='Vehicle model category']")).isEnabled());
      assertEquals(
          "electric",
          new Select(driver.findElement(
              By.cssSelector("select[aria-label='Vehicle model category']")))
              .getFirstSelectedOption().getAttribute("value"));
    }

    @Test
    @Order(2)
    void navigatesAllSixLevelsAndDisplaysAvailability() {
      Map<String, String> levelSelectors = Map.of(
          "B3", "button[aria-label^='Basement Level B3:']",
          "B2", "button[aria-label^='Basement Level B2:']",
          "B1", "button[aria-label^='Basement Level B1:']",
          "G", "button[aria-label^='Ground Level G:']",
          "L1", "button[aria-label^='First Floor L1:']",
          "L2", "button[aria-label^='Second Floor L2:']");

      for (String level : List.of("B3", "B2", "B1", "G", "L1", "L2")) {
        WebElement levelButton = wait.until(
            ExpectedConditions.elementToBeClickable(
                By.cssSelector(levelSelectors.get(level))));
        assertTrue(levelButton.getAttribute("aria-label").contains("spaces"));
        levelButton.click();
        wait.until(currentDriver -> "true".equals(
            currentDriver.findElement(By.cssSelector(levelSelectors.get(level)))
                .getAttribute("aria-pressed")));
        assertTrue(driver.findElement(
            By.cssSelector("section[aria-label='Garage level occupancy']")).getText()
            .contains(level));
      }
    }

    @Test
    @Order(3)
    void registersLogsInBooksCancelsAndLogsOutThroughTheUi() {
      String email = "qa-" + UUID.randomUUID() + "@parkx.test";
      String password = "ParkxTest123!";

      WebElement profilePopover = openProfilePopover("Alex");
      profilePopover.findElement(By.xpath(".//button[normalize-space()='Register']")).click();
      WebElement registerDialog = wait.until(ExpectedConditions.visibilityOfElementLocated(
          By.cssSelector("[role='dialog'][aria-label='PARKX Customer Account']")));
      fillLabeledInput(registerDialog, "Full Name", "QA Driver");
      fillLabeledInput(registerDialog, "Email Address", email);
      fillLabeledInput(registerDialog, "Password", password);
      registerDialog.findElement(
          By.xpath(".//button[normalize-space()='Register & Continue']")).click();
      wait.until(ExpectedConditions.invisibilityOfElementLocated(
          By.cssSelector("[role='dialog'][aria-label='PARKX Customer Account']")));

      profilePopover = openProfilePopover("QA");
      profilePopover.findElement(By.xpath(".//button[normalize-space()='Sign Out']")).click();
      wait.until(currentDriver -> findProfileTrigger("Alex") != null);

      profilePopover = openProfilePopover("Alex");
      profilePopover.findElement(By.xpath(".//button[normalize-space()='Sign In']")).click();
      WebElement loginDialog = wait.until(ExpectedConditions.visibilityOfElementLocated(
          By.cssSelector("[role='dialog'][aria-label='PARKX Customer Account']")));
      fillLabeledInput(loginDialog, "Email Address", email);
      fillLabeledInput(loginDialog, "Password", password);
      loginDialog.findElement(
          By.xpath(".//button[normalize-space()='Sign In to PARKX']")).click();
      wait.until(ExpectedConditions.invisibilityOfElementLocated(
          By.cssSelector("[role='dialog'][aria-label='PARKX Customer Account']")));
      openProfilePopover("QA");
      clickButtonByText("NORMAL");

      clickNavigation("PARKING");
      wait.until(ExpectedConditions.textToBePresentInElementLocated(
          By.tagName("h1"), "Reserve standard parking"));
      clickButtonByText("NORMAL");
      clickParkingLevel("L1");
      WebElement availableSlot = wait.until(ExpectedConditions.elementToBeClickable(
          By.xpath("//button[not(@disabled) and .//p[normalize-space()='available']]")));
      String slotCode = availableSlot.findElement(By.tagName("span")).getText().trim();
      availableSlot.click();

      WebElement confirmButton = wait.until(ExpectedConditions.elementToBeClickable(
          By.xpath("//button[@type='submit' and normalize-space()='Confirm & Pay (Simulated)']")));
      confirmButton.click();
      WebElement confirmation = wait.until(ExpectedConditions.visibilityOfElementLocated(
          By.xpath("//*[starts-with(normalize-space(), 'Confirmed PKX-') and contains(., 'Active navigation updated.')]")));
      Matcher bookingIdMatcher = Pattern.compile("Confirmed\\s+(PKX-\\d+)")
          .matcher(confirmation.getText());
      assertTrue(bookingIdMatcher.find(), confirmation.getText());
      String bookingId = bookingIdMatcher.group(1);
      assertTrue(confirmation.getText().contains(slotCode));

      clickNavigation("RESERVATIONS");
      wait.until(ExpectedConditions.textToBePresentInElementLocated(
          By.tagName("h1"), "Reservations"));
      By reservationCard = By.xpath(
          "//span[normalize-space()='" + bookingId
              + "']/ancestor::div[contains(@class,'rounded-xl')][1]");
      WebElement card = wait.until(ExpectedConditions.visibilityOfElementLocated(reservationCard));
      card.findElement(By.xpath(".//button[normalize-space()='Cancel']")).click();
      wait.until(ExpectedConditions.elementToBeClickable(
          By.xpath("//button[normalize-space()='Confirm Cancel']"))).click();
      wait.until(currentDriver -> currentDriver.findElement(reservationCard)
          .getText().contains("Cancelled"));

      clickNavigation("HOME");
      profilePopover = openProfilePopover("QA");
      profilePopover.findElement(By.xpath(".//button[normalize-space()='Sign Out']")).click();
      profilePopover = openProfilePopover("Alex");
      assertNotNull(profilePopover.findElement(
          By.xpath(".//button[normalize-space()='Sign In']")));
      assertTrue(profilePopover.findElements(
          By.xpath(".//button[normalize-space()='Sign Out']")).isEmpty());
    }

    @Test
    @Order(4)
    void switchesHomeCameraViewsAndStopsManualSceneAtItsEnd() {
      WebElement cameraMenu = wait.until(ExpectedConditions.elementToBeClickable(
          By.cssSelector("button[aria-label^='Choose 3D camera view']")));
      cameraMenu.click();
      wait.until(ExpectedConditions.elementToBeClickable(
          By.cssSelector("button[aria-label='Set home camera to Overview view']"))).click();
      wait.until(ExpectedConditions.attributeContains(
          By.cssSelector("button[aria-label^='Choose 3D camera view']"),
          "aria-label",
          "Overview"));

      cameraMenu = driver.findElement(
          By.cssSelector("button[aria-label^='Choose 3D camera view']"));
      cameraMenu.click();
      driver.findElement(
          By.cssSelector("button[aria-label='Set home camera to Driver view']")).click();
      wait.until(ExpectedConditions.attributeContains(
          By.cssSelector("button[aria-label^='Choose 3D camera view']"),
          "aria-label",
          "Driver"));

      WebElement demoButton = driver.findElement(
          By.cssSelector("button[aria-label^='Continuous demo playback']"));
      if ("true".equals(demoButton.getAttribute("aria-pressed"))) {
        demoButton.click();
      }
      driver.findElement(By.cssSelector(
          "button[aria-label='Jump to SCENE 1: Approaching Facility']")).click();
      wait.until(ExpectedConditions.elementToBeClickable(
          By.xpath("//button[normalize-space()='Resume']"))).click();
      wait.until(ExpectedConditions.elementToBeClickable(
          By.xpath("//button[normalize-space()='Pause']")));
      wait.until(currentDriver -> currentDriver.getPageSource().contains("150m"));
      assertTrue(driver.getPageSource().contains("SCENE 1 / 6"));
    }

    private void clickNavigation(String label) {
      WebElement button = wait.until(ExpectedConditions.elementToBeClickable(
          By.xpath("//nav[@aria-label='Primary Infotainment Navigation']"
              + "//button[contains(normalize-space(.), '" + label + "')]")));
      button.click();
    }

    private void clickButtonByText(String text) {
      WebElement button = wait.until(ExpectedConditions.elementToBeClickable(
          By.xpath("//button[normalize-space()='" + text + "']")));
      button.click();
    }

    private void clickParkingLevel(String level) {
      By selector = By.cssSelector(
          "button[aria-label='Select parking level " + level + "']");
      wait.until(ExpectedConditions.elementToBeClickable(selector)).click();
      wait.until(currentDriver -> "true".equals(
          currentDriver.findElement(selector).getAttribute("aria-pressed")));
    }

    private WebElement findProfileTrigger(String text) {
      for (WebElement button : driver.findElements(By.cssSelector("button[aria-expanded]"))) {
        if (button.getText().contains(text)) {
          return button;
        }
      }
      return null;
    }

    private WebElement openProfilePopover(String triggerText) {
      WebElement trigger = wait.until(currentDriver -> {
        WebElement found = findProfileTrigger(triggerText);
        return found != null && found.isDisplayed() ? found : null;
      });
      if (!"true".equals(trigger.getAttribute("aria-expanded"))) {
        trigger.click();
      }
      return wait.until(ExpectedConditions.visibilityOfElementLocated(
          By.cssSelector("[role='dialog'][aria-label='Driver Profile']")));
    }

    private void fillLabeledInput(WebElement dialog, String label, String value) {
      WebElement input = dialog.findElement(By.xpath(
          ".//label[.//span[normalize-space()='" + label + "']]//input"));
      input.clear();
      input.sendKeys(value);
    }
  }
}
