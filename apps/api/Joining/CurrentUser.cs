using B2cStarter.Database;

namespace B2cStarter.Api.Joining;

/// <summary>
/// The user who's calling, for the length of a request, once <c>RequireJoined</c> has
/// found that they've joined. An operation that requires a joined caller takes it as a
/// parameter.
/// </summary>
public sealed class CurrentUser
{
    private User? _user;

    /// <exception cref="InvalidOperationException">
    /// The operation doesn't require a joined caller, so no user was found.
    /// </exception>
    public User User
    {
        get =>
            _user
            ?? throw new InvalidOperationException(
                "Only an operation that requires a joined caller, through RequireJoined, has a current user."
            );
        set => _user = value;
    }
}
