using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using OpenIddict.EntityFrameworkCore.Models;

namespace B2cStarter.IdentityStore;

/// <summary>
/// The identity host's database: ASP.NET Core Identity's identities, the pending
/// sign-ins and email changes that prove an email, OpenIddict's clients, authorizations, and tokens, and
/// the identity host's data protection keys.
/// A change to its model needs a migration, which the DB migrator applies before
/// each start and rollout (see "Add a database migration", in
/// docs/engineering/how-tos/local-development.md).
/// </summary>
/// <remarks>
/// Product users refer to an identity by its ID, the OIDC <c>sub</c>, with no foreign
/// key across the two databases. Identity's roles are left out, since nothing signs in
/// by role yet, and so are its passkeys, which need the base class with a passkey type,
/// until passkeys arrive.
/// </remarks>
public sealed class IdentityStoreDbContext(DbContextOptions<IdentityStoreDbContext> options)
    : IdentityUserContext<IdentityUser<Guid>, Guid>(options),
        IDataProtectionKeyContext
{
    /// <summary>
    /// The keys that protect the identity host's cookies and tokens, shared by every
    /// instance of it, through <c>PersistKeysToDbContext</c>.
    /// </summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    /// <summary>Requests to sign in with an email, until the worker purges them.</summary>
    public DbSet<PendingSignIn> PendingSignIns => Set<PendingSignIn>();

    /// <summary>Requests to change an identity's email, until the worker purges them.</summary>
    public DbSet<PendingEmailChange> PendingEmailChanges => Set<PendingEmailChange>();

    /// <summary>
    /// Identity's schema, as of .NET 10. Fixed here, rather than read from the host's
    /// Identity options, which <c>dotnet ef</c> and the DB migrator don't have, so that
    /// every one of them builds the same model.
    /// </summary>
    protected override Version SchemaVersion => IdentitySchemaVersions.Version3;

    // Here, rather than where each host configures the context, so that the DB
    // migrator, the identity host, and `dotnet ef` all see the same names.
    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder) =>
        optionsBuilder.UseSnakeCaseNamingConvention();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);

        base.OnModelCreating(builder);
        builder.UseOpenIddict<Guid>();

        // The naming convention puts each column in lowercase with underscores, as
        // PostgreSQL's own names are, so that a query needn't quote them. These name
        // the tables in the domain's terms, rather than Identity's `AspNetUsers` and
        // the like.
        builder.Entity<IdentityUser<Guid>>().ToTable("identities");
        builder.Entity<IdentityUserClaim<Guid>>().ToTable("identity_claims");
        builder.Entity<IdentityUserLogin<Guid>>().ToTable("identity_logins");
        builder.Entity<IdentityUserToken<Guid>>().ToTable("identity_tokens");

        builder.Entity<OpenIddictEntityFrameworkCoreApplication<Guid>>().ToTable("oidc_clients");
        builder
            .Entity<OpenIddictEntityFrameworkCoreAuthorization<Guid>>()
            .ToTable("oidc_authorizations");
        builder.Entity<OpenIddictEntityFrameworkCoreScope<Guid>>().ToTable("oidc_scopes");
        builder.Entity<OpenIddictEntityFrameworkCoreToken<Guid>>().ToTable("oidc_tokens");

        builder.Entity<DataProtectionKey>().ToTable("data_protection_keys");

        builder.Entity<PendingSignIn>(pendingSignIn =>
        {
            pendingSignIn.ToTable("pending_sign_ins");

            // Each is how a link, or a browser entering a code, finds its sign-in. 256
            // random bits make a clash as good as impossible, and this makes it an error.
            pendingSignIn.HasIndex(signIn => signIn.LinkTokenHash).IsUnique();
            pendingSignIn.HasIndex(signIn => signIn.BrowserBindingHash).IsUnique();

            // For superseding an address's earlier requests, and counting what it's sent.
            pendingSignIn.HasIndex(signIn => new { signIn.NormalizedEmail, signIn.RequestedAt });

            // At most that of an email address, which SMTP limits to 254 characters.
            pendingSignIn.Property(signIn => signIn.Email).HasMaxLength(256);
            pendingSignIn.Property(signIn => signIn.NormalizedEmail).HasMaxLength(256);
            pendingSignIn.Property(signIn => signIn.ReturnUrl).HasMaxLength(4096);
        });

        builder.Entity<PendingEmailChange>(pendingEmailChange =>
        {
            pendingEmailChange.ToTable("pending_email_changes");

            // A change goes when its identity does.
            pendingEmailChange
                .HasOne<IdentityUser<Guid>>()
                .WithMany()
                .HasForeignKey(change => change.IdentityId)
                .OnDelete(DeleteBehavior.Cascade);

            // How a link, or a browser entering a code, finds its change.
            pendingEmailChange.HasIndex(change => change.LinkTokenHash).IsUnique();
            pendingEmailChange.HasIndex(change => change.BrowserBindingHash).IsUnique();

            // For superseding an identity's earlier requests.
            pendingEmailChange.HasIndex(change => change.IdentityId);

            // For counting what's been sent to an address.
            pendingEmailChange.HasIndex(change => new
            {
                change.NormalizedEmail,
                change.RequestedAt,
            });

            pendingEmailChange.Property(change => change.Email).HasMaxLength(256);
            pendingEmailChange.Property(change => change.NormalizedEmail).HasMaxLength(256);
            pendingEmailChange.Property(change => change.ReturnUrl).HasMaxLength(4096);
        });
    }
}
