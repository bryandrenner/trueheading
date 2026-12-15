namespace B2cStarter.ServiceDefaults.Tests;

public sealed class FieldProblemsTests
{
    [Fact]
    public void Of_SaysEachFieldsErrors_InEnglishAndAsCodes_InTheSameOrder()
    {
        var problem = FieldProblems.Of([
            new FieldError("name", FieldErrorCodes.Required, "Enter a name."),
            new FieldError("rank", FieldErrorCodes.Invalid, "Enter a whole number."),
            new FieldError("name", "taken", "Another has that name."),
        ]);

        Assert.Equal(400, problem.StatusCode);
        Assert.Equal(
            new Dictionary<string, string[]>
            {
                ["name"] = ["Enter a name.", "Another has that name."],
                ["rank"] = ["Enter a whole number."],
            },
            problem.ProblemDetails.Errors
        );
        Assert.Equal(
            new Dictionary<string, string[]>
            {
                ["name"] = ["required", "taken"],
                ["rank"] = ["invalid"],
            },
            problem.ProblemDetails.Extensions["errorCodes"]
        );
    }

    [Fact]
    public void Coded_HasItsCode_AndSaysEachFieldsErrors_AsOfDoes()
    {
        var problem = FieldProblems.Coded(
            409,
            "restoreConflict",
            "It can't be restored.",
            [
                new FieldError("canonicalId", "taken", "Another has this canonical ID."),
                new FieldError("rank", "taken", "Another has this rank."),
            ]
        );

        Assert.Equal(409, problem.StatusCode);
        Assert.Equal("It can't be restored.", problem.ProblemDetails.Title);
        Assert.Equal("restoreConflict", problem.ProblemDetails.Extensions["code"]);
        Assert.Equal(
            new Dictionary<string, string[]>
            {
                ["canonicalId"] = ["Another has this canonical ID."],
                ["rank"] = ["Another has this rank."],
            },
            problem.ProblemDetails.Extensions["errors"]
        );
        Assert.Equal(
            new Dictionary<string, string[]> { ["canonicalId"] = ["taken"], ["rank"] = ["taken"] },
            problem.ProblemDetails.Extensions["errorCodes"]
        );
    }

    [Fact]
    public void Coded_WithoutAnError_Throws() =>
        Assert.Throws<ArgumentException>(() =>
            FieldProblems.Coded(409, "restoreConflict", "It can't be restored.", [])
        );
}
