using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;

namespace HouseHub.Api.Features.InventoryBarcodes;

public sealed class BarcodeProductImageCache(
    HttpClient httpClient,
    BarcodeProductImageStorageOptions storageOptions)
    : IBarcodeProductImageCache, IDisposable
{
    public const long MaximumImageBytes = 5 * 1024 * 1024;

    private const string PublicUrlPrefix = "/uploads/barcodes/";
    private static readonly string[] SupportedExtensions = [".jpg", ".png", ".webp"];
    private static readonly HashSet<string> AllowedImageHosts = new(
        [
            "images.openfoodfacts.org",
            "static.openfoodfacts.org",
            "img1.r10.io",
            "img2.r10.io",
            "img3.r10.io",
            "img4.r10.io",
            "img5.r10.io",
            "m.media-amazon.com",
            "images-na.ssl-images-amazon.com",
            "images-eu.ssl-images-amazon.com",
            "images-fe.ssl-images-amazon.com",
            "i5.walmartimages.com"
        ],
        StringComparer.OrdinalIgnoreCase);

    private readonly string storageRoot = Path.GetFullPath(storageOptions.RootPath);
    private readonly SemaphoreSlim cacheGate = new(1, 1);

    public async Task<BarcodeProductImageResult> CacheAsync(
        Uri imageUri,
        CancellationToken cancellationToken)
    {
        var unsafeReason = getUnsafeUriReason(imageUri);
        if (unsafeReason is not null)
        {
            return new BarcodeProductImageResult(null, unsafeReason);
        }

        var cacheKey = getCacheKey(imageUri);
        await cacheGate.WaitAsync(cancellationToken);
        try
        {
            var cached = findValidCachedUrl(cacheKey);
            if (cached is not null)
            {
                return new BarcodeProductImageResult(cached, null);
            }

            return await downloadAsync(imageUri, cacheKey, cancellationToken);
        }
        finally
        {
            cacheGate.Release();
        }
    }

    public void Dispose() => cacheGate.Dispose();

    private async Task<BarcodeProductImageResult> downloadAsync(
        Uri imageUri,
        string cacheKey,
        CancellationToken cancellationToken)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, imageUri);
            request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("image/jpeg"));
            request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("image/png"));
            request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("image/webp"));

            using var response = await httpClient.SendAsync(
                request,
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);
            if (isRedirect(response.StatusCode))
            {
                return failed("The product image redirected to a different host and was not downloaded.");
            }
            if (!response.IsSuccessStatusCode)
            {
                return failed($"The product image could not be downloaded (HTTP {(int)response.StatusCode}).");
            }
            if (response.Content.Headers.ContentLength is > MaximumImageBytes)
            {
                return failed("The product image was larger than House Hub's 5 MB safety limit.");
            }

            var contentType = response.Content.Headers.ContentType?.MediaType?.ToLowerInvariant();
            var expectedExtension = contentType switch
            {
                "image/jpeg" or "image/jpg" => ".jpg",
                "image/png" => ".png",
                "image/webp" => ".webp",
                _ => null
            };
            if (expectedExtension is null)
            {
                return failed("The product image used an unsupported file type.");
            }

            await using var source = await response.Content.ReadAsStreamAsync(cancellationToken);
            await using var buffer = new MemoryStream();
            var copyBuffer = new byte[64 * 1024];
            while (true)
            {
                var read = await source.ReadAsync(copyBuffer, cancellationToken);
                if (read == 0)
                {
                    break;
                }
                if (buffer.Length + read > MaximumImageBytes)
                {
                    return failed("The product image was larger than House Hub's 5 MB safety limit.");
                }
                await buffer.WriteAsync(copyBuffer.AsMemory(0, read), cancellationToken);
            }

            var content = buffer.ToArray();
            if (content.Length == 0 || !hasExpectedSignature(content, expectedExtension))
            {
                return failed("The product image contents did not match its file type.");
            }

            Directory.CreateDirectory(storageRoot);
            var fileName = $"{cacheKey}{expectedExtension}";
            var destinationPath = ensureContainedPath(fileName);
            var temporaryPath = ensureContainedPath($".{cacheKey}-{Guid.NewGuid():N}.tmp");
            try
            {
                await File.WriteAllBytesAsync(temporaryPath, content, cancellationToken);
                File.Move(temporaryPath, destinationPath, overwrite: true);
            }
            finally
            {
                tryDelete(temporaryPath);
            }

            return new BarcodeProductImageResult($"{PublicUrlPrefix}{fileName}", null);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return failed("The product image download timed out.");
        }
        catch (HttpRequestException)
        {
            return failed("The product image host could not be reached.");
        }
        catch (IOException)
        {
            return failed("House Hub could not cache the product image.");
        }
        catch (UnauthorizedAccessException)
        {
            return failed("House Hub could not write to the product image cache.");
        }
    }

    private string? findValidCachedUrl(string cacheKey)
    {
        foreach (var extension in SupportedExtensions)
        {
            var fileName = $"{cacheKey}{extension}";
            var path = ensureContainedPath(fileName);
            if (!File.Exists(path))
            {
                continue;
            }

            try
            {
                var fileInfo = new FileInfo(path);
                if (fileInfo.Length is > 0 and <= MaximumImageBytes
                    && hasExpectedSignature(path, extension))
                {
                    return $"{PublicUrlPrefix}{fileName}";
                }
            }
            catch (IOException)
            {
                // A damaged cache entry is treated as a miss and downloaded again.
            }
            catch (UnauthorizedAccessException)
            {
                // A damaged cache entry is treated as a miss and downloaded again.
            }

            tryDelete(path);
        }

        return null;
    }

    private string ensureContainedPath(string fileName)
    {
        var cleanFileName = Path.GetFileName(fileName);
        if (!string.Equals(cleanFileName, fileName, StringComparison.Ordinal))
        {
            throw new IOException("The product image cache path was invalid.");
        }

        var path = Path.GetFullPath(Path.Combine(storageRoot, cleanFileName));
        if (!path.StartsWith(
                $"{storageRoot}{Path.DirectorySeparatorChar}",
                StringComparison.OrdinalIgnoreCase))
        {
            throw new IOException("The product image cache path was invalid.");
        }
        return path;
    }

    private static string? getUnsafeUriReason(Uri imageUri)
    {
        if (!imageUri.IsAbsoluteUri
            || !imageUri.Scheme.Equals(Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)
            || !string.IsNullOrEmpty(imageUri.UserInfo)
            || !imageUri.IsDefaultPort)
        {
            return "The provider's product image URL did not pass House Hub's safety checks.";
        }

        if (IPAddress.TryParse(imageUri.IdnHost, out _)
            || !AllowedImageHosts.Contains(imageUri.IdnHost))
        {
            return "The provider's product image host is not on House Hub's trusted image list.";
        }

        return null;
    }

    private static string getCacheKey(Uri imageUri) =>
        Convert.ToHexString(
                SHA256.HashData(Encoding.UTF8.GetBytes(imageUri.AbsoluteUri)))
            .ToLowerInvariant();

    private static bool hasExpectedSignature(byte[] content, string extension) =>
        extension switch
        {
            ".jpg" => content.Length >= 3
                && content[0] == 0xff
                && content[1] == 0xd8
                && content[2] == 0xff,
            ".png" => content.Length >= 8
                && content.AsSpan(0, 8).SequenceEqual(
                    new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a }),
            ".webp" => content.Length >= 12
                && content.AsSpan(0, 4).SequenceEqual("RIFF"u8)
                && content.AsSpan(8, 4).SequenceEqual("WEBP"u8),
            _ => false
        };

    private static bool hasExpectedSignature(string path, string extension)
    {
        Span<byte> header = stackalloc byte[12];
        using var stream = File.OpenRead(path);
        var read = stream.Read(header);
        return extension switch
        {
            ".jpg" => read >= 3
                && header[0] == 0xff
                && header[1] == 0xd8
                && header[2] == 0xff,
            ".png" => read >= 8
                && header[..8].SequenceEqual(
                    new byte[] { 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a }),
            ".webp" => read >= 12
                && header[..4].SequenceEqual("RIFF"u8)
                && header[8..12].SequenceEqual("WEBP"u8),
            _ => false
        };
    }

    private static bool isRedirect(HttpStatusCode statusCode) =>
        statusCode is HttpStatusCode.Moved
            or HttpStatusCode.Redirect
            or HttpStatusCode.RedirectMethod
            or HttpStatusCode.TemporaryRedirect
            or HttpStatusCode.PermanentRedirect;

    private static BarcodeProductImageResult failed(string warning) => new(null, warning);

    private static void tryDelete(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (IOException)
        {
            // Cache cleanup should never turn a successful product lookup into a failure.
        }
        catch (UnauthorizedAccessException)
        {
            // Cache cleanup should never turn a successful product lookup into a failure.
        }
    }
}
