namespace B2cStarterRepo.Api;

/// <summary>
/// The API's two OpenAPI documents. Each operation belongs to exactly one,
/// by its route group's <c>WithGroupName</c>, and an operation with no group
/// name is in neither.
/// </summary>
/// <remarks>
/// The build writes both to <c>openapi/</c>, and they're committed.
/// </remarks>
public static class ApiDocuments
{
    /// <summary>
    /// Operations for outside consumers, such as a user's own automation.
    /// Changes to them must stay backward compatible.
    /// </summary>
    public const string Public = "public";

    /// <summary>
    /// Operations for the product's own clients, through their BFFs. They
    /// deploy with the API, so the contract may change in lockstep with them.
    /// </summary>
    public const string Internal = "internal";

    public static IServiceCollection AddApiDocuments(this IServiceCollection services)
    {
        services.AddOpenApi(
            Public,
            options =>
            {
                options.ShouldInclude = description => description.GroupName == Public;
                options.AddDocumentTransformer(
                    (document, _, _) =>
                    {
                        document.Info.Title = "B2C Starter Repository API";
                        document.Info.Description =
                            "Unstable: any operation may change without notice.";
                        return Task.CompletedTask;
                    }
                );
            }
        );

        services.AddOpenApi(
            Internal,
            options =>
            {
                options.ShouldInclude = description => description.GroupName == Internal;
                options.AddDocumentTransformer(
                    (document, _, _) =>
                    {
                        document.Info.Title = "B2C Starter Repository internal API";
                        document.Info.Description =
                            "For the product's own clients only. Not a stable contract.";
                        return Task.CompletedTask;
                    }
                );
            }
        );

        return services;
    }
}
