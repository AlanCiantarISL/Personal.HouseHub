using System.Net;
using System.Net.Http.Headers;
using HouseHub.Api.Features.InventoryBarcodes;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class BarcodeProductImageCacheTests
{
    [Fact]
    public async Task ValidTrustedImageIsPersistedAndReused()
    {
        var root = createTemporaryRoot();
        try
        {
            var handler = new CountingImageHandler(() =>
            {
                var response = new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new ByteArrayContent([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02])
                };
                response.Content.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
                return response;
            });
            using var httpClient = new HttpClient(handler);
            using var cache = new BarcodeProductImageCache(
                httpClient,
                new BarcodeProductImageStorageOptions(root));
            var uri = new Uri("https://images.openfoodfacts.org/images/product.jpg");

            var first = await cache.CacheAsync(uri, CancellationToken.None);
            var second = await cache.CacheAsync(uri, CancellationToken.None);

            Assert.NotNull(first.LocalUrl);
            Assert.Equal(first, second);
            Assert.Equal(1, handler.RequestCount);
            Assert.Single(Directory.GetFiles(root));
            Assert.EndsWith(".jpg", Directory.GetFiles(root)[0], StringComparison.Ordinal);
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public async Task UntrustedHostIsRejectedBeforeNetworkAccess()
    {
        var root = createTemporaryRoot();
        try
        {
            var handler = new CountingImageHandler(() =>
                throw new InvalidOperationException("Network access was not expected."));
            using var httpClient = new HttpClient(handler);
            using var cache = new BarcodeProductImageCache(
                httpClient,
                new BarcodeProductImageStorageOptions(root));

            var result = await cache.CacheAsync(
                new Uri("https://127.0.0.1/private.jpg"),
                CancellationToken.None);

            Assert.Null(result.LocalUrl);
            Assert.Contains("trusted", result.Warning, StringComparison.OrdinalIgnoreCase);
            Assert.Equal(0, handler.RequestCount);
            Assert.Empty(Directory.GetFiles(root));
        }
        finally
        {
            Directory.Delete(root, recursive: true);
        }
    }

    [Fact]
    public async Task InvalidSignatureAndOversizedContentAreNotWritten()
    {
        var invalidRoot = createTemporaryRoot();
        var oversizedRoot = createTemporaryRoot();
        try
        {
            using var invalidHttp = new HttpClient(new CountingImageHandler(() =>
            {
                var response = new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new ByteArrayContent("not an image"u8.ToArray())
                };
                response.Content.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
                return response;
            }));
            using var invalidCache = new BarcodeProductImageCache(
                invalidHttp,
                new BarcodeProductImageStorageOptions(invalidRoot));

            var invalid = await invalidCache.CacheAsync(
                new Uri("https://images.openfoodfacts.org/invalid.jpg"),
                CancellationToken.None);

            using var oversizedHttp = new HttpClient(new CountingImageHandler(() =>
            {
                var response = new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new ByteArrayContent([0xff, 0xd8, 0xff])
                };
                response.Content.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
                response.Content.Headers.ContentLength =
                    BarcodeProductImageCache.MaximumImageBytes + 1;
                return response;
            }));
            using var oversizedCache = new BarcodeProductImageCache(
                oversizedHttp,
                new BarcodeProductImageStorageOptions(oversizedRoot));
            var oversized = await oversizedCache.CacheAsync(
                new Uri("https://images.openfoodfacts.org/too-big.jpg"),
                CancellationToken.None);

            Assert.Null(invalid.LocalUrl);
            Assert.Contains("did not match", invalid.Warning, StringComparison.OrdinalIgnoreCase);
            Assert.Empty(Directory.GetFiles(invalidRoot));
            Assert.Null(oversized.LocalUrl);
            Assert.Contains("5 MB", oversized.Warning, StringComparison.Ordinal);
            Assert.Empty(Directory.GetFiles(oversizedRoot));
        }
        finally
        {
            Directory.Delete(invalidRoot, recursive: true);
            Directory.Delete(oversizedRoot, recursive: true);
        }
    }

    private static string createTemporaryRoot()
    {
        var root = Path.Combine(
            Path.GetTempPath(),
            $"househub-barcode-image-tests-{Guid.NewGuid():N}");
        Directory.CreateDirectory(root);
        return root;
    }

    private sealed class CountingImageHandler(
        Func<HttpResponseMessage> respond) : HttpMessageHandler
    {
        public int RequestCount { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            RequestCount++;
            return Task.FromResult(respond());
        }
    }
}
