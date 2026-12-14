using B2cStarter.Database;

namespace B2cStarter.Api.Access;

/// <summary>
/// The member who's calling: their user, and their membership in the team they act in,
/// for the length of a request, once <c>RequireJoined</c> has resolved them. An operation
/// that requires a joined caller takes it as a parameter.
/// </summary>
internal sealed class CurrentMember
{
    private User? _user;
    private Membership? _membership;

    /// <exception cref="InvalidOperationException">
    /// The operation doesn't require a joined caller, so no member was resolved.
    /// </exception>
    public User User
    {
        get => _user ?? throw NotResolved();
        set => _user = value;
    }

    /// <summary>Their membership in the team they act in, with their role in it.</summary>
    /// <exception cref="InvalidOperationException">
    /// The operation doesn't require a joined caller, so no member was resolved.
    /// </exception>
    public Membership Membership
    {
        get => _membership ?? throw NotResolved();
        set => _membership = value;
    }

    private static InvalidOperationException NotResolved() =>
        new(
            "Only an operation that requires a joined caller, through RequireJoined, has a current member."
        );
}
