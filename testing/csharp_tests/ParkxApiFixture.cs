using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using NUnit.Framework;

namespace ParkX.Tests;

[SetUpFixture]
public sealed class ParkxApiFixture
{
    private Process? _server;
    private string? _testDirectory;
    private Task<string>? _serverOutput;

    public static HttpClient Client { get; private set; } = null!;

    [OneTimeSetUp]
    public async Task StartApi()
    {
        var configuredApiUrl = Environment.GetEnvironmentVariable("PARKX_API_URL");
        if (!string.IsNullOrWhiteSpace(configuredApiUrl))
        {
            if (!string.Equals(
                    Environment.GetEnvironmentVariable("PARKX_ALLOW_TEST_TARGET_MUTATIONS"),
                    "true",
                    StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException(
                    "PARKX_API_URL can be used only with PARKX_ALLOW_TEST_TARGET_MUTATIONS=true. "
                    + "Point it at an isolated test database; the suite creates and cancels bookings.");
            }

            var target = NormalizeBaseUri(configuredApiUrl);
            if (!target.IsLoopback)
            {
                throw new InvalidOperationException(
                    "Mutating test targets must be on loopback; refusing the configured PARKX_API_URL.");
            }

            Client = new HttpClient { BaseAddress = target };
            await WaitForApi();
            return;
        }

        var projectRoot = FindProjectRoot();
        var port = GetFreePort();
        _testDirectory = Path.Combine(
            Path.GetTempPath(),
            $"parkx-nunit-{Guid.NewGuid():N}");
        Directory.CreateDirectory(_testDirectory);

        var startInfo = new ProcessStartInfo
        {
            FileName = "node",
            WorkingDirectory = projectRoot,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        startInfo.ArgumentList.Add(
            Path.Combine(projectRoot, "node_modules", "tsx", "dist", "cli.mjs"));
        startInfo.ArgumentList.Add("server.ts");
        startInfo.Environment["NODE_ENV"] = "development";
        startInfo.Environment["PARKX_PORT"] = port.ToString();
        startInfo.Environment["PORT"] = port.ToString();
        startInfo.Environment["PARKX_DB_PATH"] =
            Path.Combine(_testDirectory, "parkx-test.db");
        startInfo.Environment.Remove("PARKX_ADMIN_PASSCODE");
        startInfo.Environment.Remove("GEMINI_API_KEY");

        _server = Process.Start(startInfo)
            ?? throw new InvalidOperationException("Could not start the PARKX test server.");
        _serverOutput = Task.WhenAll(
                _server.StandardOutput.ReadToEndAsync(),
                _server.StandardError.ReadToEndAsync())
            .ContinueWith(task => string.Join(
                Environment.NewLine,
                task.Result),
                TaskScheduler.Default);
        Client = new HttpClient
        {
            BaseAddress = new Uri($"http://127.0.0.1:{port}/"),
            Timeout = TimeSpan.FromSeconds(15),
        };

        await WaitForApi();
    }

    [OneTimeTearDown]
    public async Task StopApi()
    {
        Client?.Dispose();
        if (_server is not null)
        {
            if (!_server.HasExited)
            {
                _server.Kill(entireProcessTree: true);
                await _server.WaitForExitAsync();
            }

            _server.Dispose();
        }

        if (_testDirectory is not null && Directory.Exists(_testDirectory))
        {
            Directory.Delete(_testDirectory, recursive: true);
        }
    }

    private async Task WaitForApi()
    {
        var deadline = DateTime.UtcNow.AddSeconds(90);
        while (DateTime.UtcNow < deadline)
        {
            if (_server is { HasExited: true })
            {
                var output = _serverOutput is null ? string.Empty : await _serverOutput;
                throw new InvalidOperationException(
                    $"PARKX test server exited before becoming ready.{Environment.NewLine}{output}");
            }

            try
            {
                using var response = await Client.GetAsync("api/health");
                if (response.IsSuccessStatusCode)
                {
                    return;
                }
            }
            catch (HttpRequestException)
            {
                await Task.Delay(250);
            }
        }

        throw new TimeoutException("PARKX API did not become ready within 90 seconds.");
    }

    private static Uri NormalizeBaseUri(string value)
    {
        var normalized = value.EndsWith('/') ? value : value + "/";
        if (!Uri.TryCreate(normalized, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            throw new InvalidOperationException("PARKX_API_URL must be an absolute HTTP(S) URL.");
        }

        return uri;
    }

    private static string FindProjectRoot()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null)
        {
            if (File.Exists(Path.Combine(directory.FullName, "server.ts"))
                && File.Exists(Path.Combine(
                    directory.FullName,
                    "node_modules",
                    "tsx",
                    "dist",
                    "cli.mjs")))
            {
                return directory.FullName;
            }

            directory = directory.Parent;
        }

        throw new DirectoryNotFoundException(
            "Could not locate PARKX server.ts and installed node_modules/tsx.");
    }

    private static int GetFreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }
}
