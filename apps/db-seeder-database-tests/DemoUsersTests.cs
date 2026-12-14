using System.Text;
using B2cStarter.DbSeeder.DataSets;

namespace B2cStarter.DbSeeder.Database.Tests;

/// <summary>
/// What the demo users' definitions say, which needs no database, so that these tests
/// start no container, as each of <see cref="DemoDataSetTests"/> does.
/// </summary>
public sealed class DemoUsersTests
{
    [Fact]
    public void DemoUsers_HaveDistinctNumbersAndEmails_AndNormalizedNames()
    {
        Assert.Equal(
            DemoDataSet.Users.Count,
            DemoDataSet.Users.Select(u => u.Number).Distinct().Count()
        );
        Assert.Equal(
            DemoDataSet.Users.Count,
            DemoDataSet
                .Users.Select(u => u.Email)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Count()
        );
        Assert.All(
            DemoDataSet.Users,
            u =>
                Assert.Equal(u.DisplayName.Trim().Normalize(NormalizationForm.FormC), u.DisplayName)
        );
    }
}
