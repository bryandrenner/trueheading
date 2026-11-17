using B2cStarter.Api.Joining;

namespace B2cStarter.Api.Tests;

/// <summary>What a user may be called.</summary>
public sealed class DisplayNameTests
{
    [Fact]
    public void TryParse_Trims()
    {
        Assert.True(DisplayName.TryParse("  Ada Lovelace \t", out var name));

        Assert.Equal("Ada Lovelace", name.Value);
    }

    // `é` as `e` and a combining acute accent becomes the precomposed `é`.
    [Fact]
    public void TryParse_NormalizesToNfc()
    {
        Assert.True(DisplayName.TryParse("Renée", out var name));

        Assert.Equal("Renée", name.Value);
    }

    [Fact]
    public void TryParse_AcceptsTheMostCharacters()
    {
        var longest = new string('a', DisplayName.MaxLength);

        Assert.True(DisplayName.TryParse(longest, out var name));
        Assert.Equal(longest, name.Value);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("Ada\nLovelace")]
    [InlineData("Ada\u0000")]
    public void TryParse_Refuses(string? input)
    {
        Assert.False(DisplayName.TryParse(input, out _));
    }

    [Fact]
    public void TryParse_RefusesOneCharacterTooMany()
    {
        Assert.False(DisplayName.TryParse(new string('a', DisplayName.MaxLength + 1), out _));
    }

    // The test host runs with ICU, as the API's image does.
    [Fact]
    public void EnsureNormalizationWorks_WithIcu_DoesNotThrow()
    {
        DisplayName.EnsureNormalizationWorks();
    }
}
