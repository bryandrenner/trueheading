using System.ComponentModel.DataAnnotations;

namespace B2cStarter.WebClient;

/// <summary>
/// Where the API is. The AppHost sets it, and so does the BFF's launch profile, to the
/// API's own launch profile's port.
/// </summary>
internal sealed class ApiOptions
{
    public const string SectionName = "Api";

    [Required(ErrorMessage = "Set Api__Url to the API's URL.")]
    [Url(ErrorMessage = "Set Api__Url to an absolute URL.")]
    public string Url { get; set; } = "";
}
