using B2cStarter.Database;

namespace B2cStarter.Api.Callers;

/// <summary>Who's calling, as their access token, their user, and their membership say.</summary>
/// <param name="Subject">
/// The ID of their identity, at the identity host, which their user refers to it by.
/// </param>
/// <param name="Email">
/// Their proven email, if their client was granted the <c>email</c> scope, as every
/// first-party client is.
/// </param>
/// <param name="DisplayName">What they asked to be called, as they last saved it.</param>
/// <param name="Team">The team they act in, and their role in it.</param>
internal sealed record Caller(string Subject, string? Email, string DisplayName, CallerTeam Team);

/// <summary>The team that the caller acts in.</summary>
/// <param name="Id">The team's ID.</param>
/// <param name="Role">The caller's role in it.</param>
internal sealed record CallerTeam(Guid Id, TeamRole Role);

/// <summary>A new display name for the caller.</summary>
/// <param name="DisplayName">
/// What they ask to be called, on one line, which is stored trimmed, and normalized to NFC.
/// </param>
internal sealed record DisplayNameRequest(string? DisplayName);
