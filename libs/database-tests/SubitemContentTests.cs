using B2cStarter.Database;

namespace B2cStarter.Database.Tests;

/// <summary>
/// What a subitem may hold, checked before anything reaches the database, with each mistake
/// an error by its field. Uniqueness needs the database, so it's tested in
/// <c>apps/api-database-tests</c>.
/// </summary>
public sealed class SubitemContentTests
{
    private static readonly SubitemFields Valid = new(
        CanonicalId: "march-delivery",
        Name: "March delivery",
        Month: "2027-03",
        Draft: false
    );

    private static readonly SubitemFields Nothing = new(null, null, null, Draft: false);

    [Fact]
    public void TryParse_WithEveryField_GivesTheContent_WithTheFirstDayOfItsMonth()
    {
        Assert.True(SubitemContent.TryParse(Valid, out var content, out var errors));

        Assert.Empty(errors);
        Assert.Equal("march-delivery", content.CanonicalId);
        Assert.Equal("March delivery", content.Name);
        Assert.Equal(new DateOnly(2027, 3, 1), content.Month);
        Assert.False(content.IsDraft);
    }

    [Fact]
    public void TryParse_WithNothing_IsRequired_ForEveryField()
    {
        var errors = ErrorsOf(Nothing);

        Assert.Equal(
            [("canonicalId", "required"), ("name", "required"), ("month", "required")],
            errors
        );
    }

    [Fact]
    public void TryParse_WithOnlySpaces_IsRequired_ForEveryField()
    {
        var errors = ErrorsOf(new SubitemFields(" ", "\t", "  ", Draft: false));

        Assert.Equal(
            [("canonicalId", "required"), ("name", "required"), ("month", "required")],
            errors
        );
    }

    [Fact]
    public void TryParse_TrimsText_AndNormalizesTheNameToNfc()
    {
        // "é" as an "e" and a combining accent, which NFC composes.
        Assert.True(
            SubitemContent.TryParse(
                Valid with
                {
                    CanonicalId = "  march-delivery ",
                    Name = " Café ",
                    Month = " 2027-03 ",
                },
                out var content,
                out _
            )
        );

        Assert.Equal(("march-delivery", "Café"), (content.CanonicalId, content.Name));
    }

    // By the rules of a BusinessItem's canonical ID, which the vision says they share.
    [Theory]
    [InlineData("-march")]
    [InlineData(".march")]
    [InlineData("march delivery")]
    [InlineData("march/delivery")]
    [InlineData("märz")]
    public void TryParse_AMalformedCanonicalId_IsInvalid(string canonicalId) =>
        Assert.Equal(
            [("canonicalId", "invalid")],
            ErrorsOf(Valid with { CanonicalId = canonicalId })
        );

    [Fact]
    public void TryParse_ACanonicalIdOf64Characters_IsFine_But65AreInvalid()
    {
        Assert.Empty(ErrorsOf(Valid with { CanonicalId = new string('a', 64) }));
        Assert.Equal(
            [("canonicalId", "invalid")],
            ErrorsOf(Valid with { CanonicalId = new string('a', 65) })
        );
    }

    [Theory]
    [InlineData("March\ndelivery")]
    [InlineData("March\tdelivery")]
    public void TryParse_ANameThatIsntOneLine_IsInvalid(string name) =>
        Assert.Equal([("name", "invalid")], ErrorsOf(Valid with { Name = name }));

    [Fact]
    public void TryParse_ANameOf200Characters_IsFine_But201AreInvalid()
    {
        Assert.Empty(ErrorsOf(Valid with { Name = new string('a', 200) }));
        Assert.Equal([("name", "invalid")], ErrorsOf(Valid with { Name = new string('a', 201) }));
    }

    [Theory]
    [InlineData("2027-3")]
    [InlineData("27-03")]
    [InlineData("2027-13")]
    [InlineData("2027-00")]
    [InlineData("0000-01")]
    [InlineData("2027-03-01")]
    [InlineData("2027/03")]
    [InlineData("March 2027")]
    [InlineData("２０２７-03")]
    public void TryParse_AMonthThatIsntAYearAndAMonth_IsInvalid(string month) =>
        Assert.Equal([("month", "invalid")], ErrorsOf(Valid with { Month = month }));

    [Theory]
    [InlineData("0001-01", 1, 1)]
    [InlineData("9999-12", 9999, 12)]
    public void TryParse_TheFirstAndLastMonthsThatADateHas_AreFine(
        string month,
        int year,
        int number
    )
    {
        Assert.True(SubitemContent.TryParse(Valid with { Month = month }, out var content, out _));

        Assert.Equal(new DateOnly(year, number, 1), content.Month);
    }

    [Fact]
    public void TryParse_WithAMistakeInEachField_GivesEachFieldsError_InTheirOrder() =>
        Assert.Equal(
            [("canonicalId", "invalid"), ("name", "invalid"), ("month", "invalid")],
            ErrorsOf(new SubitemFields("-x", "a\nb", "March", Draft: false))
        );

    [Fact]
    public void TryParse_ADraftWithNothing_GivesTheDraft_LeavingOutEachField()
    {
        Assert.True(
            SubitemContent.TryParse(Nothing with { Draft = true }, out var content, out var errors)
        );

        Assert.Empty(errors);
        Assert.True(content.IsDraft);
        Assert.Equal((null, null, null), (content.CanonicalId, content.Name, content.Month));
    }

    [Fact]
    public void TryParse_ADraftWithOnlySpaces_LeavesOutEachField()
    {
        Assert.True(
            SubitemContent.TryParse(
                new SubitemFields(" ", "\t", "  ", Draft: true),
                out var content,
                out _
            )
        );

        Assert.Equal((null, null, null), (content.CanonicalId, content.Name, content.Month));
    }

    [Fact]
    public void TryParse_ADraftWithSomeFields_KeepsThem()
    {
        Assert.True(
            SubitemContent.TryParse(
                Nothing with
                {
                    Month = "2027-03",
                    Draft = true,
                },
                out var content,
                out _
            )
        );

        Assert.Equal(
            (null, null, new DateOnly(2027, 3, 1)),
            (content.CanonicalId, content.Name, content.Month)
        );
    }

    // Only "required" is relaxed, as the vision says.
    [Fact]
    public void TryParse_ADraft_IsStillCheckedForWhatItHas() =>
        Assert.Equal(
            [("canonicalId", "invalid"), ("name", "invalid"), ("month", "invalid")],
            ErrorsOf(new SubitemFields("-x", "a\nb", "March", Draft: true))
        );

    [Fact]
    public void FormatMonth_WritesTheYearAndTheMonth() =>
        Assert.Equal("0042-03", SubitemContent.FormatMonth(new DateOnly(42, 3, 1)));

    [Fact]
    public void Parse_OfAMistake_ThrowsNamingTheField()
    {
        var error = Assert.Throws<ArgumentException>(() =>
            SubitemContent.Parse(Valid with { Month = "March" })
        );

        Assert.Contains("month:", error.Message, StringComparison.Ordinal);
    }

    private static List<(string Field, string Code)> ErrorsOf(SubitemFields fields)
    {
        _ = SubitemContent.TryParse(fields, out _, out var errors);
        return [.. errors.Select(error => (error.Field, error.Code))];
    }
}
