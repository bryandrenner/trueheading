using System.Security.Claims;
using B2cStarter.Api.Joining;
using B2cStarter.Database;

namespace B2cStarter.Api.Tests;

/// <summary>
/// Who's calling: its logic, called directly. Its response, through the API, needs a
/// user, so it's in the database tests, in <c>apps/api-database-tests</c>.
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

    [Fact]
    public void Get_SaysWhoTheAccessTokenAndTheUserAreAbout()
    {
        var caller = new ClaimsPrincipal(
            new ClaimsIdentity(
                [new Claim("sub", TestTokens.Subject), new Claim("email", TestTokens.Email)],
                "test"
            )
        );

        var result = Callers.Get(caller, new CurrentUser { User = JoinedUser });

        Assert.Equal(new Caller(TestTokens.Subject, TestTokens.Email, "Ada"), result.Value);
    }

    [Fact]
    public void Get_ForAnAccessTokenWithoutAnEmail_SaysNone()
    {
        var caller = new ClaimsPrincipal(
            new ClaimsIdentity([new Claim("sub", TestTokens.Subject)], "test")
        );

        var result = Callers.Get(caller, new CurrentUser { User = JoinedUser });

        Assert.Equal(new Caller(TestTokens.Subject, null, "Ada"), result.Value);
    }

    [Fact]
    public void CurrentUser_OfAnOperationThatDoesntRequireJoining_IsABug()
    {
        var error = Assert.Throws<InvalidOperationException>(() => new CurrentUser().User);

        Assert.Contains("RequireJoined", error.Message, StringComparison.Ordinal);
    }
}
