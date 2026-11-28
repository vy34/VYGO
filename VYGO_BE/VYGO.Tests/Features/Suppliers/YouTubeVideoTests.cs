using VYGO.Api.Features.Suppliers.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed class YouTubeVideoTests
{
    [Theory]
    [InlineData("https://www.youtube.com/watch?v=M7lc1UVf-VE&feature=shared")]
    [InlineData("https://youtu.be/M7lc1UVf-VE?si=abc")]
    [InlineData("https://m.youtube.com/watch?v=M7lc1UVf-VE")]
    [InlineData("https://www.youtube.com/shorts/M7lc1UVf-VE")]
    [InlineData("https://www.youtube.com/live/M7lc1UVf-VE")]
    [InlineData("https://www.youtube-nocookie.com/embed/M7lc1UVf-VE")]
    public void NormalizesSupportedLinks(string url) =>
        Assert.Equal("https://www.youtube.com/watch?v=M7lc1UVf-VE", YouTubeVideo.Normalize(url));

    [Theory]
    [InlineData("https://youtube.com.evil.test/watch?v=M7lc1UVf-VE")]
    [InlineData("https://youtube.com@evil.test/watch?v=M7lc1UVf-VE")]
    [InlineData("https://evil.test@youtube.com/watch?v=M7lc1UVf-VE")]
    [InlineData("javascript:alert(1)")]
    [InlineData("https://www.youtube.com/playlist?list=M7lc1UVf-VE")]
    [InlineData("https://www.youtube.com/watch?v=bad")]
    [InlineData("https://youtu.be/M7lc1UVf-VE/more")]
    [InlineData("https://youtube.com:8080/watch?v=M7lc1UVf-VE")]
    [InlineData("https://youtube.com/watch?v=M7lc1UVf-VE%0A")]
    public void RejectsInvalidLinks(string url) => Assert.Null(YouTubeVideo.Normalize(url));
}
