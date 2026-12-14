using System.Security.Claims;
using B2cStarter.Api.Access;
using B2cStarter.Api.Callers;
using B2cStarter.Database;

namespace B2cStarter.Api.Tests;

/// <summary>
/// Who's calling: its logic, called directly. Its response, through the API, needs a
/// user and a membership, so it's in the database tests, in <c>apps/api-database-tests</c>.
/// </summary>
public sealed class CallersTests
{
    private static readonly User JoinedUser = new()
    {
        Id = Guid.CreateVersion7(TestTokens.Now),
        Subject = TestTokens.Subject,
        DisplayName = "Ada",
        AttestedMinimumAge = 18,
        AgeAttestedAt = TestTokens.Now,
        JoinedAt = TestTokens.Now,
    };

    private static readonly Membership OwnerMembership = new()
    {
        Id = Guid.CreateVersion7(TestTokens.Now),
        TeamId = Guid.CreateVersion7(TestTokens.Now),
        UserId = JoinedUser.Id,
        Role = TeamRole.Owner,
        CreatedAt = TestTokens.Now,
    };

    private static readonly CurrentMember Member = new()
    {
        User = JoinedUser,
        Membership = OwnerMembership,
    };

    private static readonly CallerTeam Team = new(OwnerMembership.TeamId, TeamRole.Owner);

    [Fact]
    public void Get_SaysWhoTheAccessTokenAndTheUserAreAbout_AndTheirTeamAndRole()
    {
        var caller = new ClaimsPrincipal(
            new ClaimsIdentity(
                [new Claim("sub", TestTokens.Subject), new Claim("email", TestTokens.Email)],
                "test"
            )
        );

        var result = CallerEndpoints.Get(caller, Member);

        Assert.Equal(new Caller(TestTokens.Subject, TestTokens.Email, "Ada", Team), result.Value);
    }

    [Fact]
    public void Get_ForAnAccessTokenWithoutAnEmail_SaysNone()
    {
        var caller = new ClaimsPrincipal(
            new ClaimsIdentity([new Claim("sub", TestTokens.Subject)], "test")
        );

        var result = CallerEndpoints.Get(caller, Member);

        Assert.Equal(new Caller(TestTokens.Subject, null, "Ada", Team), result.Value);
    }
}
