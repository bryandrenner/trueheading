using System.Globalization;
using Microsoft.Net.Http.Headers;

namespace B2cStarter.Api;

/// <summary>
/// An entity's version, as HTTP names it: its <c>ETag</c>, in each response that has it, and
/// its <c>If-Match</c>, in each request that changes it, so that none overwrites a newer
/// version unknowingly.
/// </summary>
internal static class EntityVersions
{
    /// <summary>Says the version in the response.</summary>
    public static void Set(HttpResponse response, int version)
    {
        ArgumentNullException.ThrowIfNull(response);

        response.Headers.ETag = TagOf(version).ToString();
    }

    /// <summary>
    /// Nothing, if the request names the current version, or else the status to refuse it
    /// with: <c>428</c> when it names none, and <c>412</c> when it names others.
    /// </summary>
    public static int? Check(string? ifMatch, int current)
    {
        // `*` matches any version, and so names none, and would overwrite a newer one.
        if (string.IsNullOrWhiteSpace(ifMatch) || ifMatch.Trim() == EntityTagHeaderValue.Any.Tag)
        {
            return StatusCodes.Status428PreconditionRequired;
        }

        // Compared strongly, as `If-Match` is, so that a weak tag is no version.
        var isCurrent =
            EntityTagHeaderValue.TryParseList([ifMatch], out var tags)
            && tags.Any(tag => tag.Compare(TagOf(current), useStrongComparison: true));
        return isCurrent ? null : StatusCodes.Status412PreconditionFailed;
    }

    private static EntityTagHeaderValue TagOf(int version) =>
        new($"\"{version.ToString(CultureInfo.InvariantCulture)}\"");
}
