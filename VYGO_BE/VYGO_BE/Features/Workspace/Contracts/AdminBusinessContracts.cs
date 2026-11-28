namespace VYGO.Api.Features.Workspace.Contracts;

public sealed record ModerateRequest(string Action, string Reason, string ExpectedVersion);

public enum ModerationOutcome
{
    Saved,
    NotFound,

    /// <summary>The target is an administrator or the acting admin.</summary>
    Protected,

    /// <summary>The business changed since it was read, or is already in the requested state.</summary>
    Changed,
}
