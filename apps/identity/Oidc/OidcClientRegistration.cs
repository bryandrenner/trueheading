using B2cStarter.ServiceDefaults;
using Microsoft.Extensions.Options;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace B2cStarter.Identity.Oidc;

/// <summary>
/// Creates each configured OIDC client, or brings it up to date, as the host starts,
/// so that every environment gets its clients without the seeder, and a change to one,
/// such as a new secret, takes effect with the next start. A client that's no longer
/// configured is left as it is.
/// </summary>
/// <remarks>
/// It runs before the host serves a request. Instances that start at once may both try
/// to create a client, and one of them then fails to start, on the client ID's unique
/// index, and is restarted, by which time the client exists.
/// </remarks>
internal sealed partial class OidcClientRegistration(
    IServiceScopeFactory scopes,
    IOptions<OidcClientsOptions> options,
    ILogger<OidcClientRegistration> logger
) : IHostedService
{
    public async Task StartAsync(CancellationToken cancellationToken)
    {
        // So that a host with no clients, such as in a component test, needs no database
        // to start.
        if (options.Value.Clients.Count == 0)
        {
            return;
        }

        await using var scope = scopes.CreateAsyncScope();
        var clients = scope.ServiceProvider.GetRequiredService<IOpenIddictApplicationManager>();

        foreach (var (clientId, client) in options.Value.Clients)
        {
            var descriptor = Describe(clientId, client);
            var existing = await clients.FindByClientIdAsync(clientId, cancellationToken);
            if (existing is null)
            {
                await clients.CreateAsync(descriptor, cancellationToken);
                LogClientCreated(logger, clientId);
            }
            else
            {
                await clients.UpdateAsync(existing, descriptor, cancellationToken);
                LogClientUpdated(logger, clientId);
            }
        }
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    // What every client may do: sign in with the authorization code flow, which must
    // use PKCE, refresh its tokens, ask for the supported scopes, and sign out. Every client is
    // first-party, so no one is asked to consent.
    private static OpenIddictApplicationDescriptor Describe(
        string clientId,
        OidcClientOptions client
    )
    {
        var descriptor = new OpenIddictApplicationDescriptor
        {
            ClientId = clientId,
            ClientSecret = client.ClientSecret,
            ClientType = ClientTypes.Confidential,
            ConsentType = ConsentTypes.Implicit,
            DisplayName = clientId,
            Permissions =
            {
                Permissions.Endpoints.Authorization,
                Permissions.Endpoints.Token,
                Permissions.Endpoints.EndSession,
                Permissions.GrantTypes.AuthorizationCode,
                Permissions.GrantTypes.RefreshToken,
                Permissions.ResponseTypes.Code,
            },
            Requirements = { Requirements.Features.ProofKeyForCodeExchange },
        };
        foreach (var scope in OidcServer.SupportedScopes)
        {
            descriptor.Permissions.Add(Permissions.Prefixes.Scope + scope);
        }

        foreach (var uri in client.RedirectUris)
        {
            descriptor.RedirectUris.Add(new Uri(uri, UriKind.Absolute));
        }

        foreach (var uri in client.PostSignOutRedirectUris)
        {
            descriptor.PostLogoutRedirectUris.Add(new Uri(uri, UriKind.Absolute));
        }

        return descriptor;
    }

    [LoggerMessage(
        EventId = 2401,
        Level = LogLevel.Information,
        Message = "Registered the OIDC client {ClientId}."
    )]
    private static partial void LogClientCreated(ILogger logger, string clientId);

    [LoggerMessage(
        EventId = 2402,
        Level = LogLevel.Information,
        Message = "Brought the OIDC client {ClientId} up to date."
    )]
    private static partial void LogClientUpdated(ILogger logger, string clientId);
}

internal static class OidcClientRegistrationExtensions
{
    public static WebApplicationBuilder AddOidcClientRegistration(
        this WebApplicationBuilder builder
    )
    {
        builder.Services.AddValidatedOptions<OidcClientsOptions>(builder.Configuration);
        builder.Services.AddHostedService<OidcClientRegistration>();

        return builder;
    }
}
