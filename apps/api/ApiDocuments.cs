using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace B2cStarter.Api;

/// <summary>
/// The API's two OpenAPI documents. Each operation belongs to exactly one,
/// by its route group's <c>WithGroupName</c>, and an operation with no group
/// name is in neither.
/// </summary>
/// <remarks>
/// The build writes both to <c>openapi/</c>, and they're committed.
/// </remarks>
internal static class ApiDocuments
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
                DescribeEnumsAsStrings(options);
                options.AddDocumentTransformer(
                    (document, _, _) =>
                    {
                        document.Info.Title = "B2C Starter API";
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
                DescribeEnumsAsStrings(options);
                options.AddDocumentTransformer(
                    (document, _, _) =>
                    {
                        document.Info.Title = "B2C Starter internal API";
                        document.Info.Description =
                            "For the product's own clients only. Not a stable contract.";
                        return Task.CompletedTask;
                    }
                );
            }
        );

        return services;
    }

    // The API writes each enum as a string, but the generator lists its values without
    // saying so, which leaves a generated client unsure of their type. For a nullable
    // enum, such as a draft's tier, it also lists `null` among the values of the shared
    // schema, though the property that uses it already allows `null` through `oneOf`.
    private static void DescribeEnumsAsStrings(OpenApiOptions options) =>
        options.AddSchemaTransformer(
            (schema, context, _) =>
            {
                var type = context.JsonTypeInfo.Type;
                if ((Nullable.GetUnderlyingType(type) ?? type).IsEnum)
                {
                    schema.Type = JsonSchemaType.String;
                    schema.Enum = schema.Enum?.Where(value => value is not null).ToList();
                }

                return Task.CompletedTask;
            }
        );
}
