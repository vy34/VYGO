using System.ComponentModel.DataAnnotations;
using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed class OrderChangeCommandValidationTests
{
    [Theory]
    [InlineData("Withdraw")]
    [InlineData("Accept")]
    [InlineData("Reject")]
    public void ReviewActions_AllowOmittedReason(string action)
    {
        var command = new OrderChangeCommand { ExpectedVersion = "version", Action = action };
        var errors = new List<ValidationResult>();
        Assert.True(Validator.TryValidateObject(command, new ValidationContext(command), errors, true));
        Assert.Empty(errors);
    }

    [Fact]
    public void Reason_StillRejectsMoreThan500Characters()
    {
        var command = new OrderChangeCommand { ExpectedVersion = "version", Reason = new string('a', 501) };
        var errors = new List<ValidationResult>();
        Assert.False(Validator.TryValidateObject(command, new ValidationContext(command), errors, true));
        Assert.Contains(errors, error => error.MemberNames.Contains(nameof(OrderChangeCommand.Reason)));
    }
}
