using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Calendar;

internal static class CalendarConfiguration
{
    internal static void ConfigureCalendar(this ModelBuilder builder)
    {
        builder.Entity<PersonalCalendarEvent>(e =>
        {
            e.ToTable("PersonalCalendarEvents");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.OwnerId, x.StartLocal });
            e.HasIndex(x => x.NextReminderAt).HasFilter("[NextReminderAt] IS NOT NULL");
            e.Property(x => x.Title).HasMaxLength(160);
            e.Property(x => x.Description).HasMaxLength(3000);
            e.Property(x => x.Location).HasMaxLength(300);
            e.Property(x => x.Color).HasMaxLength(7);
            e.Property(x => x.Repeat).HasMaxLength(10);
            e.Property(x => x.TimeZoneId).HasMaxLength(100);
            e.Property(x => x.RowVersion).IsRowVersion();
            e.HasOne<ApplicationUser>().WithMany().HasForeignKey(x => x.OwnerId).OnDelete(DeleteBehavior.Cascade);
        });
        builder
            .Entity<MarketplaceNotice>()
            .HasOne<PersonalCalendarEvent>()
            .WithMany()
            .HasForeignKey(x => x.CalendarEventId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.Entity<PersonalCalendarCompletion>(e =>
        {
            e.ToTable("PersonalCalendarCompletions");
            e.HasKey(x => new { x.EventId, x.OccurrenceIndex });
            e.HasOne<PersonalCalendarEvent>().WithMany().HasForeignKey(x => x.EventId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}
