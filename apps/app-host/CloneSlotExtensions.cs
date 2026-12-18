using Microsoft.Extensions.Configuration;

namespace B2cStarter.AppHost;

/// <summary>
/// Moves what the AppHost fixes, its dashboard's ports and each resource's fixed ports, to
/// this clone's <see cref="CloneSlot"/>, so that clones run side by side. Each keeps slot
/// 0's port, from where it's named, and adds the slot's offset, so that slot 0's ports stay
/// named once, in the launch settings or the AppHost.
/// </summary>
internal static class CloneSlotExtensions
{
    // The dashboard's addresses, which the AppHost's launch settings give.
    private static readonly string[] DashboardUrlKeys =
    [
        "ASPNETCORE_URLS",
        "ASPIRE_DASHBOARD_OTLP_ENDPOINT_URL",
        "ASPIRE_RESOURCE_SERVICE_ENDPOINT_URL",
    ];

    /// <summary>
    /// Moves the dashboard's addresses to the slot. Aspire reads them from the
    /// configuration once the application is built, so setting them here takes effect.
    /// </summary>
    public static IDistributedApplicationBuilder MoveDashboardToSlot(
        this IDistributedApplicationBuilder builder,
        CloneSlot slot
    )
    {
        if (slot.PortOffset == 0)
        {
            return builder;
        }

        foreach (var key in DashboardUrlKeys)
        {
            if (builder.Configuration[key] is { Length: > 0 } urls)
            {
                builder.Configuration[key] = string.Join(
                    ';',
                    urls.Split(';').Select(url => MovePort(url, slot))
                );
            }
        }

        return builder;
    }

    /// <summary>
    /// Moves each of the resource's endpoints that has a fixed port to the slot, leaving
    /// those whose port Aspire chooses.
    /// </summary>
    /// <remarks>Call it after the resource's endpoints are added.</remarks>
    public static IResourceBuilder<T> InSlot<T>(this IResourceBuilder<T> builder, CloneSlot slot)
        where T : IResourceWithEndpoints
    {
        if (slot.PortOffset == 0)
        {
            return builder;
        }

        foreach (var endpoint in builder.Resource.Annotations.OfType<EndpointAnnotation>())
        {
            if (endpoint.Port is { } port)
            {
                endpoint.Port = slot.Port(port);
            }
        }

        return builder;
    }

    private static string MovePort(string url, CloneSlot slot)
    {
        var address = new UriBuilder(url);
        address.Port = slot.Port(address.Port);
        return address.Uri.ToString().TrimEnd('/');
    }
}
