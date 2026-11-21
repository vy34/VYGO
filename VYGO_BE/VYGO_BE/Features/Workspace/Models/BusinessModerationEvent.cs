namespace VYGO.Api.Features.Workspace.Models;

public sealed class BusinessModerationEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BusinessUserId { get; set; }
    public Guid ActorId { get; set; }
    public string ActorName { get; set; } = "";
    public string Action { get; set; } = "";
    public string Reason { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}
