using B2cStarter.Api.Joining;
using B2cStarter.Database;

namespace B2cStarter.Api.Tests;

/// <summary>
/// Whether a request to join, or to accept newer versions, may go ahead, before anything
/// reaches the database.
/// </summary>
public sealed class JoinRulesTests
{
    private static readonly JoinOptions Options = new()
    {
        MinimumAge = 18,
        TermsVersion = "terms-2",
        TermsUrl = "https://example.test/terms",
        PrivacyPolicyVersion = "privacy-3",
        PrivacyPolicyUrl = "https://example.test/privacy",
        HomepageUrl = "https://example.test",
    };

    private static readonly JoinRequest ValidJoin = new("Ada", true, "terms-2", "privacy-3");

    [Fact]
    public void CheckJoin_WithEverything_AcceptsBothDocuments_AsTheParsedName()
    {
        var check = JoinRules.CheckJoin(ValidJoin with { DisplayName = " Ada " }, Options);

        var valid = Assert.IsType<JoinRules.Check.Valid>(check);
        Assert.Equal("Ada", valid.DisplayName?.Value);
        Assert.Equal([LegalDocument.Terms, LegalDocument.PrivacyPolicy], valid.Accepted);
    }

    [Fact]
    public void CheckJoin_WithoutTheAgeAttestation_IsInvalid_NamingTheMinimumAge()
    {
        var check = JoinRules.CheckJoin(ValidJoin with { AttestsMinimumAge = false }, Options);

        var invalid = Assert.IsType<JoinRules.Check.Invalid>(check);
        var error = Assert.Single(invalid.Errors);
        Assert.Equal(("attestsMinimumAge", "required"), (error.Field, error.Code));
        Assert.Contains("18", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void CheckJoin_WithNothing_IsInvalid_ForEachField()
    {
        var check = JoinRules.CheckJoin(new JoinRequest(null, false, null, null), Options);

        var invalid = Assert.IsType<JoinRules.Check.Invalid>(check);
        Assert.Equal(
            [
                ("attestsMinimumAge", "required"),
                ("displayName", "invalid"),
                ("privacyPolicyVersion", "required"),
                ("termsVersion", "required"),
            ],
            invalid.Errors.Select(error => (error.Field, error.Code)).Order()
        );
    }

    [Fact]
    public void CheckJoin_WithABlankName_IsInvalid()
    {
        var check = JoinRules.CheckJoin(ValidJoin with { DisplayName = "  " }, Options);

        var error = Assert.Single(Assert.IsType<JoinRules.Check.Invalid>(check).Errors);
        Assert.Equal(("displayName", "invalid"), (error.Field, error.Code));
    }

    [Theory]
    [InlineData("terms-1", "privacy-3")]
    [InlineData("terms-2", "privacy-2")]
    public void CheckJoin_AcceptingAVersionThatIsntCurrent_IsOutdated(
        string termsVersion,
        string privacyPolicyVersion
    )
    {
        var check = JoinRules.CheckJoin(
            ValidJoin with
            {
                TermsVersion = termsVersion,
                PrivacyPolicyVersion = privacyPolicyVersion,
            },
            Options
        );

        Assert.IsType<JoinRules.Check.Outdated>(check);
    }

    [Fact]
    public void CheckAcceptance_OfOneDocument_AcceptsOnlyIt()
    {
        var check = JoinRules.CheckAcceptance(new LegalAcceptanceRequest("terms-2", null), Options);

        Assert.Equal([LegalDocument.Terms], Assert.IsType<JoinRules.Check.Valid>(check).Accepted);
    }

    [Fact]
    public void CheckAcceptance_OfBothDocuments_AcceptsBoth()
    {
        var check = JoinRules.CheckAcceptance(
            new LegalAcceptanceRequest("terms-2", "privacy-3"),
            Options
        );

        Assert.Equal(
            [LegalDocument.Terms, LegalDocument.PrivacyPolicy],
            Assert.IsType<JoinRules.Check.Valid>(check).Accepted
        );
    }

    [Fact]
    public void CheckAcceptance_OfNothing_IsInvalid()
    {
        var check = JoinRules.CheckAcceptance(new LegalAcceptanceRequest(null, ""), Options);

        var error = Assert.Single(Assert.IsType<JoinRules.Check.Invalid>(check).Errors);
        Assert.Equal(("termsVersion", "required"), (error.Field, error.Code));
    }

    [Fact]
    public void CheckAcceptance_OfAVersionThatIsntCurrent_IsOutdated()
    {
        var check = JoinRules.CheckAcceptance(
            new LegalAcceptanceRequest("terms-2", "privacy-2"),
            Options
        );

        Assert.IsType<JoinRules.Check.Outdated>(check);
    }
}
