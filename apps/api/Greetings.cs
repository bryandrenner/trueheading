using Microsoft.AspNetCore.Http.HttpResults;

namespace B2cStarterRepo.Api;

/// <summary>
/// The server's current time, which the web client shows to prove its path
/// to the API.
/// </summary>
/// <remarks>
/// It carries no text, since the web client words and localizes the greeting.
/// </remarks>
/// <param name="ServerTime">In UTC, serialized in RFC 3339.</param>
public sealed record Greeting(DateTimeOffset ServerTime);

/// <summary>
/// A placeholder internal operation, so that the web client has something to
/// call. The authenticated landing view replaces it.
/// </summary>
public static class Greetings
{
    public static IEndpointRouteBuilder MapGreetings(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/greeting", Get).WithName("getGreeting");

        return endpoints;
    }

    public static Ok<Greeting> Get(TimeProvider timeProvider) =>
        TypedResults.Ok(new Greeting(timeProvider.GetUtcNow()));
}
