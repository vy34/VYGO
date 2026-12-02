using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Assistant.Models;

namespace VYGO.Api.Features.Assistant.Persistence;

internal static class AssistantConfiguration
{
    internal static void ConfigureAssistant(this ModelBuilder builder) =>
        builder.Entity<MessageTranslation>(entity =>
        {
            entity.Property(x => x.SourceKind).HasMaxLength(20).IsRequired();
            entity.Property(x => x.SourceId).HasMaxLength(64).IsRequired();
            entity.Property(x => x.Target).HasMaxLength(2).IsRequired();
            entity.Property(x => x.SourceLanguage).HasMaxLength(8).IsRequired();
            entity.Property(x => x.SourceHash).HasMaxLength(64).IsRequired();
            // Translations can be longer than the 3,000-character source (e.g. Vietnamese → English expansion).
            entity.Property(x => x.Text).HasMaxLength(6000).IsRequired();
            entity.Property(x => x.Model).HasMaxLength(100).IsRequired();
            entity
                .HasIndex(x => new
                {
                    x.SourceKind,
                    x.SourceId,
                    x.Target,
                })
                .IsUnique();
        });
}
