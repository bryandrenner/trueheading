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
}
