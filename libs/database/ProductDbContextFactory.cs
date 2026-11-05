using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace B2cStarter.Database;

/// <summary>
/// How <c>dotnet ef</c> creates the context, to add a migration, which reaches no
/// database, so this names none. The DB migrator applies the migrations, with a
/// context of its own.
/// </summary>
public sealed class ProductDbContextFactory : IDesignTimeDbContextFactory<ProductDbContext>
{
    public ProductDbContext CreateDbContext(string[] args) =>
        new(new DbContextOptionsBuilder<ProductDbContext>().UseNpgsql().Options);
}
