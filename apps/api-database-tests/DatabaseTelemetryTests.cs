using System.Collections.Concurrent;
using System.Diagnostics;
using B2cStarter.Api.Tests;
using B2cStarter.DbMigrator;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using OpenTelemetry;
using OpenTelemetry.Metrics;
using OpenTelemetry.Trace;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// What a host's telemetry says of its database calls, through the service defaults: which
/// queries ran, and how long each took, but never what a user or an operator gave them.
/// </summary>
public sealed class DatabaseTelemetryTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private const string QueryTag = "db.query.text";

    private readonly ApiDatabaseFixture _database = new(server);
    private readonly CollectedSpans _spans = new();
    private readonly CollectedMeters _meters = new();

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public async ValueTask DisposeAsync()
    {
        await _database.DisposeAsync();
        _spans.Dispose();
        _meters.Dispose();
    }

    [Fact]
    public async Task Operation_TracesAndMeasuresItsQueries_WithoutTheirParametersValues()
    {
        await using var api = TelemetryCollectingApi();
        using var client = _database.CreateSignedInClient(api: api);
        var traceId = ActivityTraceId.CreateRandom();

        using var response = await GetAsync(client, "/internal/me", traceId);

        var queries = _spans.QueriesIn(traceId);
        Assert.Contains(queries, query => query.Contains("FROM users", StringComparison.Ordinal));
        Assert.All(
            _spans.In(traceId).Where(span => span.GetTagItem(QueryTag) is not null),
            span =>
                Assert.DoesNotContain(
                    span.TagObjects,
                    tag =>
                        tag.Value?.ToString()
                            ?.Contains(TestTokens.Subject, StringComparison.Ordinal) == true
                )
        );
        Assert.True(api.Services.GetRequiredService<MeterProvider>().ForceFlush());
        Assert.Contains("Npgsql", _meters.Names);
    }

    // A probe runs one every few seconds, which would bury real requests.
    [Fact]
    public async Task HealthCheck_TracesNoQuery()
    {
        await using var api = TelemetryCollectingApi();
        using var client = api.CreateClient();
        var traceId = ActivityTraceId.CreateRandom();

        using var response = await GetAsync(client, "/health", traceId);

        Assert.True(response.IsSuccessStatusCode);
        Assert.Empty(_spans.In(traceId));
    }

    // PostgreSQL takes a role's password only in the statement's text, which a span has.
    [Fact]
    public async Task SettingARolesPassword_IsntTraced()
    {
        const string password = "a-password-to-find";
        await using var context = _database.NewContext();
        using var tracing = Sdk.CreateTracerProviderBuilder()
            .AddSource("Npgsql")
            .AddProcessor(_spans)
            .Build();
        using var parent = new Activity("setting a role's password")
        {
            ActivityTraceFlags = ActivityTraceFlags.Recorded,
        }.Start();

        await DatabaseRole.EnsureAsync(context, "someone", password, CancellationToken);

        var queries = _spans.QueriesIn(parent.TraceId);
        Assert.NotEmpty(queries);
        Assert.All(
            queries,
            query => Assert.DoesNotContain(password, query, StringComparison.Ordinal)
        );
    }

    private WebApplicationFactory<Program> TelemetryCollectingApi() =>
        _database
            .WithSettings()
            .WithWebHostBuilder(builder =>
                builder.ConfigureTestServices(services =>
                    services
                        .ConfigureOpenTelemetryTracerProvider(tracing =>
                            tracing.AddProcessor(_spans)
                        )
                        .ConfigureOpenTelemetryMeterProvider(metrics =>
                            metrics.AddReader(new BaseExportingMetricReader(_meters))
                        )
                )
            );

    // In a trace that the test names, since every test in the process shares Npgsql's
    // activity source.
    private static Task<HttpResponseMessage> GetAsync(
        HttpClient client,
        string path,
        ActivityTraceId traceId
    )
    {
        client.DefaultRequestHeaders.Add(
            "traceparent",
            $"00-{traceId}-{ActivitySpanId.CreateRandom()}-01"
        );

        return client.GetAsync(path, CancellationToken);
    }

    private sealed class CollectedSpans : BaseProcessor<Activity>
    {
        private readonly ConcurrentQueue<Activity> _spans = new();

        public List<Activity> In(ActivityTraceId traceId) =>
            [.. _spans.Where(span => span.TraceId == traceId)];

        public List<string> QueriesIn(ActivityTraceId traceId) =>
            [.. In(traceId).Select(span => span.GetTagItem(QueryTag)).OfType<string>()];

        public override void OnEnd(Activity data) => _spans.Enqueue(data);
    }

    private sealed class CollectedMeters : BaseExporter<Metric>
    {
        private readonly ConcurrentDictionary<string, bool> _names = new();

        public IEnumerable<string> Names => _names.Keys;

        public override ExportResult Export(in Batch<Metric> batch)
        {
            foreach (var metric in batch)
            {
                _names[metric.MeterName] = true;
            }

            return ExportResult.Success;
        }
    }
}
