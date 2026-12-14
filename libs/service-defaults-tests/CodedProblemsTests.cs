namespace B2cStarter.ServiceDefaults.Tests;

public sealed class CodedProblemsTests
{
    [Fact]
    public void Of_HasItsCode_BesideWhateverElseTheClientNeeds()
    {
        var problem = CodedProblems.Of(
            409,
            "teamNameTaken",
            "Another team has that name.",
            new Dictionary<string, object?> { ["suggestion"] = "Ada's other team" }
        );

        Assert.Equal(409, problem.StatusCode);
        Assert.Equal("Another team has that name.", problem.ProblemDetails.Title);
        Assert.Equal("teamNameTaken", problem.ProblemDetails.Extensions["code"]);
        Assert.Equal("Ada's other team", problem.ProblemDetails.Extensions["suggestion"]);
    }
}
