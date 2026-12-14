using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace B2cStarter.Database;

internal sealed class MembershipConfiguration : IEntityTypeConfiguration<Membership>
{
    public void Configure(EntityTypeBuilder<Membership> membership)
    {
        membership.ToTable("memberships");
        membership.Property(m => m.Id).ValueGeneratedNever();
        membership.Property(m => m.Role).HasMaxLength(16).HasConversion(TeamRoleNames);

        membership.HasOne(m => m.Team).WithMany(t => t.Memberships).HasForeignKey(m => m.TeamId);
        membership.HasOne(m => m.User).WithMany(u => u.Memberships).HasForeignKey(m => m.UserId);

        // A user has one place in a team.
        membership.HasIndex(m => new { m.TeamId, m.UserId }).IsUnique();
        membership.HasIndex(m => m.UserId);
    }

    // Stored by fixed names, for the reasons that `BusinessItemConfiguration` gives.
    private static readonly ValueConverter<TeamRole, string> TeamRoleNames = new(
        role =>
            role == TeamRole.Owner ? "owner"
            : role == TeamRole.Member ? "member"
            : "viewer",
        name =>
            name == "owner" ? TeamRole.Owner
            : name == "member" ? TeamRole.Member
            : TeamRole.Viewer
    );
}
