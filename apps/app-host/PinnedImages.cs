namespace B2cStarter.AppHost;

/// <summary>
/// The images of the servers that the AppHost and the tests run, each pinned here alone, by
/// tag and digest, so update both together.
/// </summary>
/// <remarks>
/// Each test project that runs one compiles this file too, since a reference to the AppHost
/// would bring every host with it.
/// </remarks>
internal static class PinnedImages
{
    /// <summary>
    /// At the major version that RDS runs, in <c>infra/database/dev.tfvars</c>, which
    /// <c>tools/commands/config-tests/database-version-pins.test.ts</c> enforces.
    /// </summary>
    public const string Postgres =
        "docker.io/library/postgres:18.6@sha256:bd5dfa494a5a259704365813dbfa5fa6b3e69be7348d43b547f540c730478583";

    public const string Mailpit =
        "docker.io/axllent/mailpit:v1.33.0@sha256:9b3a463be15354c0f0eba91697d80e3e0d8a5623ef0e627cacc836bc17fd5231";
}
