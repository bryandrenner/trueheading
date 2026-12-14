using System.ComponentModel.DataAnnotations;

namespace B2cStarter.DbSeeder;

/// <summary>
/// What joining asks of a person, as the API's <c>appsettings.json</c> says, which the
/// build copies beside the DB seeder: the minimum age they attest to, and the current
/// versions of the terms and the privacy policy, which they accept. So a seeded user has
/// joined as the API would have them join today, and a change to a version there reaches
/// the seeds with the next start.
/// </summary>
internal sealed class JoinRequirements
{
    public const string SectionName = "Join";

    private const string ApiSettingsFile = "api.appsettings.json";

    [Range(1, 150)]
    public int MinimumAge { get; set; }

    [Required]
    public string TermsVersion { get; set; } = "";

    [Required]
    public string PrivacyPolicyVersion { get; set; } = "";

    /// <summary>The API's settings, from the copy of its file beside this program.</summary>
    public static IConfigurationSection FromApiSettings() =>
        new ConfigurationBuilder()
            .SetBasePath(AppContext.BaseDirectory)
            .AddJsonFile(ApiSettingsFile, optional: false)
            .Build()
            .GetSection(SectionName);
}
