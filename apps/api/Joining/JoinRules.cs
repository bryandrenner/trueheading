using B2cStarter.Database;

namespace B2cStarter.Api.Joining;

/// <summary>
/// Whether a request to join, or to accept newer versions, may go ahead, decided from the
/// request and the options alone, before anything reaches the database.
/// </summary>
public static class JoinRules
{
    /// <summary>The outcome of checking a request.</summary>
    public abstract record Check
    {
        private Check() { }

        /// <summary>It may go ahead, accepting these documents.</summary>
        public sealed record Valid(DisplayName? DisplayName, IReadOnlyList<LegalDocument> Accepted)
            : Check;

        /// <summary>Fields that need fixing, by their names in the request.</summary>
        public sealed record Invalid(IDictionary<string, string[]> Errors) : Check;

        /// <summary>
        /// It accepts a version that's no longer current, such as one that changed while
        /// the person read it, so they must read the current one first.
        /// </summary>
        public sealed record Outdated : Check;
    }

    public static Check CheckJoin(JoinRequest request, JoinOptions options)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(options);

        var errors = new Dictionary<string, string[]>();
        if (!DisplayName.TryParse(request.DisplayName, out var displayName))
        {
            errors["displayName"] =
            [
                $"Enter a name of 1 to {DisplayName.MaxLength} characters, on one line.",
            ];
        }

        if (!request.AttestsMinimumAge)
        {
            errors["attestsMinimumAge"] =
            [
                $"Attest that you're at least {options.MinimumAge} years old.",
            ];
        }

        if (string.IsNullOrEmpty(request.TermsVersion))
        {
            errors["termsVersion"] = ["Accept the terms."];
        }

        if (string.IsNullOrEmpty(request.PrivacyPolicyVersion))
        {
            errors["privacyPolicyVersion"] = ["Accept the privacy policy."];
        }

        if (errors.Count > 0)
        {
            return new Check.Invalid(errors);
        }

        return
            request.TermsVersion == options.TermsVersion
            && request.PrivacyPolicyVersion == options.PrivacyPolicyVersion
            ? new Check.Valid(displayName, [LegalDocument.Terms, LegalDocument.PrivacyPolicy])
            : new Check.Outdated();
    }

    public static Check CheckAcceptance(LegalAcceptanceRequest request, JoinOptions options)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(options);

        var accepted = new List<LegalDocument>();
        foreach (
            var (document, version) in new[]
            {
                (LegalDocument.Terms, request.TermsVersion),
                (LegalDocument.PrivacyPolicy, request.PrivacyPolicyVersion),
            }
        )
        {
            if (string.IsNullOrEmpty(version))
            {
                continue;
            }

            if (version != options.CurrentVersion(document))
            {
                return new Check.Outdated();
            }

            accepted.Add(document);
        }

        return accepted.Count > 0
            ? new Check.Valid(null, accepted)
            : new Check.Invalid(
                new Dictionary<string, string[]>
                {
                    ["termsVersion"] = ["Accept the terms, the privacy policy, or both."],
                }
            );
    }
}
