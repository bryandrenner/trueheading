using System.Net.Http.Json;
using System.Text.Json;

namespace B2cStarter.HostTesting;

/// <summary>
/// Reads the problem details in a host's response, for a test to assert what they say.
/// </summary>
/// <example>
/// <code>
/// Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
/// var problem = await response.ReadProblemAsync(CancellationToken);
/// Assert.Equal("badRequest", problem.GetProperty("code").GetString());
/// Assert.Equal([("rank", "taken")], problem.FieldErrorCodes());
/// </code>
/// </example>
public static class ProblemReader
{
    private const string MediaType = "application/problem+json";

    /// <summary>The response's problem, as JSON, so that a test sees what a client gets.</summary>
    /// <exception cref="InvalidOperationException">
    /// The response's content type isn't a problem's.
    /// </exception>
    public static async Task<JsonElement> ReadProblemAsync(
        this HttpResponseMessage response,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(response);

        var mediaType = response.Content.Headers.ContentType?.MediaType;
        if (mediaType != MediaType)
        {
            throw new InvalidOperationException(
                $"The response, {(int)response.StatusCode}, is {mediaType ?? "of no type"}, rather than {MediaType}."
            );
        }

        return await response.Content.ReadFromJsonAsync<JsonElement>(cancellationToken);
    }

    /// <summary>The one code of each field that the problem refuses, by the field's name.</summary>
    /// <exception cref="InvalidOperationException">A field has any number of codes but one.</exception>
    public static IReadOnlyList<(string Field, string? Code)> FieldErrorCodes(
        this JsonElement problem
    ) =>
        [
            .. problem
                .GetProperty("errorCodes")
                .EnumerateObject()
                .Select(field => (field.Name, field.Value.EnumerateArray().Single().GetString()))
                .OrderBy(field => field.Name, StringComparer.Ordinal),
        ];
}
