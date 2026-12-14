using System.ComponentModel.DataAnnotations;

namespace B2cStarter.DbSeeder;

/// <summary>Which data sets to apply, by name, such as <c>demo</c>.</summary>
internal sealed class SeedOptions
{
    public const string SectionName = "Seed";

    [Required]
    [MinLength(
        1,
        ErrorMessage = "Set Seed__DataSets__0 to the name of a data set to apply, such as demo."
    )]
    public IList<string> DataSets { get; init; } = [];
}
