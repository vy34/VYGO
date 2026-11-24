using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using VYGO.Api.Features.Auth.Models;

namespace VYGO.Api.Features.Banking.Realtime;

// Delivery uses server-selected authenticated user IDs. Clients cannot subscribe to another buyer/seller.
[Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller + "," + UserRoles.Admin)]
public sealed class BankPaymentsHub : Hub
{
    public Task Heartbeat() => Task.CompletedTask;
}
