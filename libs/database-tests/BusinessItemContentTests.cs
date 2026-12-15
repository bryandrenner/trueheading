using System.Globalization;
using B2cStarter.Database;

namespace B2cStarter.Database.Tests;

/// <summary>
/// What a BusinessItem may hold, checked before anything reaches the database, with each
/// mistake an error by its field. Uniqueness needs the database, so it's tested in
/// <c>apps/api-database-tests</c>.
/// </summary>
public sealed class BusinessItemContentTests
{
    private static readonly DateTimeOffset Start = new(2026, 11, 17, 9, 30, 0, TimeSpan.Zero);

    private static readonly BusinessItemFields Valid = new(
        CanonicalId: "widget-1",
        Name: "Widget",
        Start: Start,
        End: Start.AddHours(2),
        Measure: "12.5",
        Rank: 3,
        Tier: "B",
        Notes: "Fragile.",
        Draft: false
    );

    private static readonly BusinessItemFields Nothing = new(
        CanonicalId: null,
        Name: null,
        Start: null,
        End: null,
        Measure: null,
        Rank: null,
        Tier: null,
        Notes: null,
        Draft: false
    );

    [Fact]
    public void TryParse_WithEveryField_GivesTheContent()
    {
        Assert.True(BusinessItemContent.TryParse(Valid, out var content, out var errors));

        Assert.Empty(errors);
        Assert.False(content.IsDraft);
        Assert.Equal("widget-1", content.CanonicalId);
        Assert.Equal("Widget", content.Name);
        Assert.Equal(Start, content.StartsAt);
        Assert.Equal(Start.AddHours(2), content.EndsAt);
        Assert.Equal(12.5m, content.Measure);
        Assert.Equal(3, content.Rank);
        Assert.Equal(BusinessItemTier.B, content.Tier);
        Assert.Equal("Fragile.", content.Notes);
    }

    [Fact]
    public void TryParse_WithNothing_IsRequired_ForEveryFieldButNotes()
    {
        var errors = ErrorsOf(Nothing);

        Assert.Equal(
            [
                ("canonicalId", "required"),
                ("name", "required"),
                ("start", "required"),
                ("end", "required"),
                ("measure", "required"),
                ("rank", "required"),
                ("tier", "required"),
            ],
            errors
        );
    }

    [Fact]
    public void TryParse_ADraftWithOnlyACanonicalId_GivesTheDraft()
    {
        Assert.True(
            BusinessItemContent.TryParse(
                Nothing with
                {
                    CanonicalId = "widget-1",
                    Draft = true,
                },
                out var content,
                out var errors
            )
        );

        Assert.Empty(errors);
        Assert.True(content.IsDraft);
        Assert.Equal("widget-1", content.CanonicalId);
        Assert.Equal(
            (null, null, null, null, null, null, null),
            (
                content.Name,
                content.StartsAt,
                content.EndsAt,
                content.Measure,
                content.Rank,
                content.Tier,
                content.Notes
            )
        );
    }

    // Since a draft is found by its ID, and its canonical ID is checked once it's finished.
    [Fact]
    public void TryParse_ADraftWithoutACanonicalId_LeavesItOut()
    {
        Assert.True(
            BusinessItemContent.TryParse(Nothing with { Draft = true }, out var content, out _)
        );

        Assert.Null(content.CanonicalId);
    }

    [Fact]
    public void TryParse_ADraftWithEmptyText_LeavesItOut()
    {
        Assert.True(
            BusinessItemContent.TryParse(
                Nothing with
                {
                    CanonicalId = "widget-1",
                    Name = "  ",
                    Measure = "",
                    Tier = "",
                    Draft = true,
                },
                out var content,
                out _
            )
        );

        Assert.Equal((null, null, null), (content.Name, content.Measure, content.Tier));
    }

    [Fact]
    public void TryParse_ADraft_IsStillCheckedForWhatItHas()
    {
        var errors = ErrorsOf(
            Nothing with
            {
                CanonicalId = "-new",
                Name = "Line one\nline two",
                Start = Start,
                End = Start.AddMinutes(-1),
                Measure = "twelve",
                Rank = 2.5,
                Tier = "D",
                Notes = new string('n', 4001),
                Draft = true,
            }
        );

        Assert.Equal(
            [
                ("canonicalId", "invalid"),
                ("name", "invalid"),
                ("end", "beforeStart"),
                ("measure", "invalid"),
                ("rank", "invalid"),
                ("tier", "invalid"),
                ("notes", "invalid"),
            ],
            errors
        );
    }

    [Fact]
    public void TryParse_ADraftWithAnEndButNoStart_IsValid()
    {
        Assert.Empty(
            ErrorsOf(Nothing with { CanonicalId = "widget-1", End = Start, Draft = true })
        );
    }

    [Theory]
    [InlineData("w")]
    [InlineData("Widget.v2_final-3")]
    [InlineData("9lives")]
    public void TryParse_ASlugLikeCanonicalId_IsValid(string canonicalId)
    {
        Assert.Empty(ErrorsOf(Valid with { CanonicalId = canonicalId }));
    }

    [Theory]
    [InlineData("-widget")]
    [InlineData(".widget")]
    [InlineData("wid get")]
    [InlineData("widget/1")]
    [InlineData("wídget")]
    public void TryParse_AMalformedCanonicalId_IsInvalid(string canonicalId)
    {
        Assert.Equal(
            [("canonicalId", "invalid")],
            ErrorsOf(Valid with { CanonicalId = canonicalId })
        );
    }

    [Fact]
    public void TryParse_ACanonicalIdOf64Characters_IsValid_But65IsInvalid()
    {
        Assert.Empty(ErrorsOf(Valid with { CanonicalId = new string('w', 64) }));
        Assert.Equal(
            [("canonicalId", "invalid")],
            ErrorsOf(Valid with { CanonicalId = new string('w', 65) })
        );
    }

    // The web client's other pages, such as `/business-items/~/new`, are under `~`, which
    // no canonical ID can be, so none is reserved for a page, as these once were.
    [Theory]
    [InlineData("new")]
    [InlineData("NEW")]
    [InlineData("Trash")]
    public void TryParse_ACanonicalIdThatOnceNamedAPage_IsValid(string canonicalId)
    {
        Assert.Empty(ErrorsOf(Valid with { CanonicalId = canonicalId }));
    }

    [Fact]
    public void TryParse_TrimsText_AndNormalizesItToNfc()
    {
        var fields = Valid with
        {
            CanonicalId = " widget-1 ",
            // `é` as `e` and a combining acute accent.
            Name = "  Café ",
            Notes = " Open late. \n",
        };

        Assert.True(BusinessItemContent.TryParse(fields, out var content, out _));

        Assert.Equal("widget-1", content.CanonicalId);
        Assert.Equal("Café", content.Name);
        Assert.Equal("Open late.", content.Notes);
    }

    [Theory]
    [InlineData("Line one\nline two")]
    [InlineData("Tab\there")]
    public void TryParse_ANameOnMoreThanOneLine_IsInvalid(string name)
    {
        Assert.Equal([("name", "invalid")], ErrorsOf(Valid with { Name = name }));
    }

    [Fact]
    public void TryParse_ANameOf201Characters_IsInvalid()
    {
        Assert.Empty(ErrorsOf(Valid with { Name = new string('n', 200) }));
        Assert.Equal([("name", "invalid")], ErrorsOf(Valid with { Name = new string('n', 201) }));
    }

    [Fact]
    public void TryParse_AnEndBeforeTheStart_IsAnErrorOfTheEnd()
    {
        Assert.Equal([("end", "beforeStart")], ErrorsOf(Valid with { End = Start.AddMinutes(-1) }));
    }

    [Fact]
    public void TryParse_AnEndAtTheStart_IsValid()
    {
        Assert.Empty(ErrorsOf(Valid with { End = Start }));
    }

    [Fact]
    public void TryParse_KeepsTimesInUtc_ToTheMicrosecond()
    {
        var fields = Valid with
        {
            Start = new DateTimeOffset(2026, 11, 17, 3, 30, 0, TimeSpan.FromHours(-6)).AddTicks(
                12_345_678
            ),
        };

        Assert.True(BusinessItemContent.TryParse(fields, out var content, out _));

        Assert.Equal(TimeSpan.Zero, content.StartsAt?.Offset);
        Assert.Equal(Start.AddTicks(12_345_670), content.StartsAt);
    }

    [Theory]
    [InlineData("0", "0")]
    [InlineData(" -3.25 ", "-3.25")]
    [InlineData("12345678901234.5678", "12345678901234.5678")]
    public void TryParse_ADecimalMeasure_IsValid_WithEveryDigit(string measure, string expected)
    {
        Assert.True(
            BusinessItemContent.TryParse(Valid with { Measure = measure }, out var content, out _)
        );

        Assert.Equal(decimal.Parse(expected, CultureInfo.InvariantCulture), content.Measure);
    }

    [Theory]
    [InlineData("twelve")]
    [InlineData("12,5")]
    [InlineData("1e3")]
    [InlineData("12.34567")]
    [InlineData("123456789012345")]
    [InlineData("+1")]
    [InlineData(".5")]
    public void TryParse_AMeasureThatIsntADecimal_IsInvalid(string measure)
    {
        Assert.Equal([("measure", "invalid")], ErrorsOf(Valid with { Measure = measure }));
    }

    [Theory]
    [InlineData(2.5)]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(2147483648d)]
    [InlineData(double.NaN)]
    public void TryParse_ARankThatIsntAWholeNumberFromOne_IsInvalid(double rank)
    {
        Assert.Equal([("rank", "invalid")], ErrorsOf(Valid with { Rank = rank }));
    }

    [Fact]
    public void TryParse_TheLargestRank_IsValid()
    {
        Assert.True(
            BusinessItemContent.TryParse(Valid with { Rank = int.MaxValue }, out var content, out _)
        );

        Assert.Equal(int.MaxValue, content.Rank);
    }

    [Theory]
    [InlineData("D")]
    [InlineData("a")]
    [InlineData("AB")]
    public void TryParse_ATierOtherThanABOrC_IsInvalid(string tier)
    {
        Assert.Equal([("tier", "invalid")], ErrorsOf(Valid with { Tier = tier }));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void TryParse_NoNotes_IsValid_AsNone(string? notes)
    {
        Assert.True(
            BusinessItemContent.TryParse(Valid with { Notes = notes }, out var content, out _)
        );

        Assert.Null(content.Notes);
    }

    [Fact]
    public void TryParse_NotesOnSeveralLines_AreValid_UpTo4000Characters()
    {
        Assert.Empty(ErrorsOf(Valid with { Notes = "One.\r\nTwo.\n\tThree." }));
        Assert.Empty(ErrorsOf(Valid with { Notes = new string('n', 4000) }));
        Assert.Equal(
            [("notes", "invalid")],
            ErrorsOf(Valid with { Notes = new string('n', 4001) })
        );
    }

    [Fact]
    public void Parse_InvalidContent_IsABug_NamingEachField()
    {
        var error = Assert.Throws<ArgumentException>(() =>
            BusinessItemContent.Parse(Valid with { CanonicalId = "", Rank = 0.5 })
        );

        Assert.Contains("canonicalId", error.Message, StringComparison.Ordinal);
        Assert.Contains("rank", error.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("12.5000", "12.5")]
    [InlineData("12.0000", "12")]
    [InlineData("-0.0100", "-0.01")]
    [InlineData("12345678901234.5678", "12345678901234.5678")]
    public void FormatMeasure_UsesNoMoreDigitsThanItNeeds(string stored, string formatted)
    {
        Assert.Equal(
            formatted,
            BusinessItemContent.FormatMeasure(decimal.Parse(stored, CultureInfo.InvariantCulture))
        );
    }

    private static List<(string Field, string Code)> ErrorsOf(BusinessItemFields fields)
    {
        return BusinessItemContent.TryParse(fields, out _, out var errors)
            ? []
            : [.. errors.Select(error => (error.Field, error.Code))];
    }
}
