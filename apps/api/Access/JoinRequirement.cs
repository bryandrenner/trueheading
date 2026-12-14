using B2cStarter.Api.Joining;

namespace B2cStarter.Api.Access;

/// <summary>
/// Whether an operation needs a caller who has joined, which each signed-in operation
/// declares, through <see cref="ProductAccess.RequireJoined"/> or
/// <see cref="JoinEndpoints.MapJoining"/>, and a test enforces.
/// </summary>
internal sealed class JoinRequirement
{
    public static readonly JoinRequirement Required = new(true);
    public static readonly JoinRequirement NotRequired = new(false);

    private JoinRequirement(bool isRequired) => IsRequired = isRequired;

    public bool IsRequired { get; }
}
