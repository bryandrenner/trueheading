namespace B2cStarter.ServiceDefaults.Tests;

public sealed class ProblemCodesTests
{
    [Theory]
    [InlineData(400, "badRequest")]
    [InlineData(404, "notFound")]
    [InlineData(412, "preconditionFailed")]
    [InlineData(428, "preconditionRequired")]
    [InlineData(429, "tooManyRequests")]
    [InlineData(500, "internalError")]
    [InlineData(503, "serviceUnavailable")]
    public void ForStatus_NamesAKnownStatus(int status, string expected) =>
        Assert.Equal(expected, ProblemCodes.ForStatus(status));

    [Theory]
    [InlineData(418, "clientError")]
    [InlineData(499, "clientError")]
    [InlineData(502, "serverError")]
    [InlineData(599, "serverError")]
    public void ForStatus_FallsBackToTheStatusClass(int status, string expected) =>
        Assert.Equal(expected, ProblemCodes.ForStatus(status));

    [Theory]
    [InlineData(200)]
    [InlineData(399)]
    [InlineData(600)]
    public void ForStatus_RejectsAStatusThatIsNotAnError(int status) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => ProblemCodes.ForStatus(status));
}
