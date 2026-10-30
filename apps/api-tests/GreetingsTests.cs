using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

namespace B2cStarterRepo.Api.Tests;

/// <summary>
/// The placeholder internal greeting: its logic, called directly, and its
/// response, through the API.
/// </summary>
public sealed class GreetingsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static readonly DateTimeOffset Now = new(2026, 10, 30, 12, 34, 56, TimeSpan.Zero);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public void Get_GreetsWithTheServersCurrentTime()
    {
        var result = Greetings.Get(new FakeTimeProvider(Now));

        Assert.Equal(new Greeting(Now), result.Value);
    }

    [Fact]
    public async Task GetGreeting_RespondsWithTheServersCurrentTime_InRfc3339()
    {
        using var clockedFactory = factory.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services =>
                services.AddSingleton<TimeProvider>(new FakeTimeProvider(Now))
            )
        );
        using var client = clockedFactory.CreateClient();

        using var response = await client.GetAsync("/internal/greeting", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
        using var body = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(CancellationToken),
            cancellationToken: CancellationToken
        );
        Assert.Equal(
            "2026-10-30T12:34:56+00:00",
            body.RootElement.GetProperty("serverTime").GetString()
        );
    }
}
