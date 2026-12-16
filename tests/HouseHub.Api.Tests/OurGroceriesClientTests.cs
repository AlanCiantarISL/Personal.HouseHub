using System.Net;
using System.Text;
using HouseHub.Api.Configuration;
using HouseHub.Api.Features.OurGroceries;
using Microsoft.Extensions.Options;
using Xunit;

namespace HouseHub.Api.Tests;

public sealed class OurGroceriesClientTests
{
    [Fact]
    public async Task ClientSignsInDiscoversTeamAndReadsLists()
    {
        var requests = new List<CapturedRequest>();
        var handler = new SequenceHttpHandler(
            requests,
            response(HttpStatusCode.OK),
            response(HttpStatusCode.OK, "<script>var g_teamId = \"family-team-1\";</script>", "text/html"),
            response(HttpStatusCode.OK,
                """
                {
                  "shoppingLists": [
                    { "id": "groceries", "name": "Groceries", "activeCount": 4, "versionId": "v12" },
                    { "id": "hardware", "name": "Hardware", "activeCount": 0, "versionId": "v3" }
                  ]
                }
                """));
        using var client = createClient(handler);

        var lists = await client.GetListsAsync(CancellationToken.None);

        Assert.Collection(
            lists,
            list => Assert.Equal(new OurGroceriesListSummary("groceries", "Groceries", 4, "v12"), list),
            list => Assert.Equal(new OurGroceriesListSummary("hardware", "Hardware", 0, "v3"), list));
        Assert.Equal(3, requests.Count);
        Assert.Equal(HttpMethod.Post, requests[0].Method);
        Assert.Equal("/sign-in", requests[0].Path);
        Assert.Contains("emailAddress=family%40example.test", requests[0].Body);
        Assert.Contains("password=private-password", requests[0].Body);
        Assert.Equal(HttpMethod.Get, requests[1].Method);
        Assert.Equal("/your-lists/", requests[1].Path);
        Assert.Contains("\"command\":\"getOverview\"", requests[2].Body);
        Assert.Contains("\"teamId\":\"family-team-1\"", requests[2].Body);
        Assert.Equal("XMLHttpRequest", requests[2].RequestedWith);
    }

    [Fact]
    public async Task ClientReadsActiveAndCrossedOffItems()
    {
        var handler = authenticatedHandler(
            response(HttpStatusCode.OK,
                """
                {
                  "list": {
                    "id": "groceries",
                    "name": "Groceries",
                    "items": [
                      {
                        "id": "milk",
                        "value": "Milk 2L",
                        "name": "Milk",
                        "note": "Semi-skimmed",
                        "barcode": "5012345678900",
                        "photoId": "milk-photo",
                        "crossedOffAt": null,
                        "categoryId": "dairy"
                      },
                      {
                        "id": "bread",
                        "value": "Bread",
                        "name": "Bread",
                        "crossedOffAt": 1784741000000,
                        "categoryId": "bakery"
                      }
                    ]
                  }
                }
                """));
        using var client = createClient(handler);

        var list = await client.GetListAsync("groceries", CancellationToken.None);

        Assert.Equal("Groceries", list.Name);
        Assert.False(list.Items[0].CrossedOff);
        Assert.True(list.Items[1].CrossedOff);
        Assert.Equal("dairy", list.Items[0].CategoryId);
        Assert.Equal("Milk 2L", list.Items[0].Value);
        Assert.Equal("Milk", list.Items[0].Name);
        Assert.Equal("Semi-skimmed", list.Items[0].Note);
        Assert.Equal("5012345678900", list.Items[0].Barcode);
        Assert.Equal("milk-photo", list.Items[0].PhotoId);
        Assert.Null(list.Items[0].CrossedOffAt);
        Assert.Equal(1784741000000, list.Items[1].CrossedOffAt);
    }

    [Fact]
    public async Task ClientDiscoversAndReadsTheCategoryList()
    {
        var requests = new List<CapturedRequest>();
        var handler = authenticatedHandler(
            requests,
            response(HttpStatusCode.OK,
                """
                {
                  "shoppingLists": [],
                  "categoryListId": "categories-1"
                }
                """),
            response(HttpStatusCode.OK,
                """
                {
                  "list": {
                    "id": "categories-1",
                    "name": "Categories",
                    "items": [
                      { "id": "ambient", "name": "Ambient" },
                      { "id": "dairy", "value": "Dairy" },
                      { "id": "frozen", "name": "Frozen Food" },
                      { "id": "household", "name": "Household" }
                    ]
                  }
                }
                """));
        using var client = createClient(handler);

        var categories = await client.GetCategoriesAsync(CancellationToken.None);

        Assert.Equal(
            [
                new OurGroceriesCategory("ambient", "Ambient"),
                new OurGroceriesCategory("dairy", "Dairy"),
                new OurGroceriesCategory("frozen", "Frozen Food"),
                new OurGroceriesCategory("household", "Household")
            ],
            categories);
        Assert.Contains("\"command\":\"getOverview\"", requests[2].Body);
        Assert.Equal("/your-lists/list/categories-1", requests[3].Path);
        Assert.Contains("\"command\":\"getList\"", requests[3].Body);
        Assert.Contains("\"listId\":\"categories-1\"", requests[3].Body);
    }

    [Fact]
    public async Task ClientDownloadsAnAuthenticatedPhoto()
    {
        var requests = new List<CapturedRequest>();
        var expected = new byte[] { 0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02 };
        var handler = authenticatedHandler(
            requests,
            binaryResponse(HttpStatusCode.OK, expected, "image/jpeg"));
        using var client = createClient(handler);

        var photo = await client.GetPhotoAsync("photo-123", CancellationToken.None);

        Assert.Equal("image/jpeg", photo.ContentType);
        Assert.Equal(expected, photo.Content);
        Assert.Equal(HttpMethod.Get, requests[2].Method);
        Assert.Equal("/your-lists/photo/photo-123", requests[2].Path);
    }

    [Fact]
    public async Task ClientRejectsUnsupportedAndOversizedPhotoResponses()
    {
        using var unsupportedClient = createClient(authenticatedHandler(
            response(HttpStatusCode.OK, "not an image", "text/html")));
        await Assert.ThrowsAsync<OurGroceriesIntegrationException>(() =>
            unsupportedClient.GetPhotoAsync("photo-123", CancellationToken.None));

        using var oversizedClient = createClient(authenticatedHandler(
            binaryResponse(HttpStatusCode.OK, new byte[8 * 1024 * 1024 + 1], "image/jpeg")));
        await Assert.ThrowsAsync<OurGroceriesPhotoTooLargeException>(() =>
            oversizedClient.GetPhotoAsync("photo-123", CancellationToken.None));
    }

    [Fact]
    public async Task AddItemUsesObservedQuantityTextConvention()
    {
        var requests = new List<CapturedRequest>();
        var handler = authenticatedHandler(
            requests,
            response(HttpStatusCode.OK, "{ \"itemId\": \"eggs-12\" }"));
        using var client = createClient(handler);

        var itemId = await client.AddItemAsync("groceries", "Eggs", 12, CancellationToken.None);

        Assert.Equal("eggs-12", itemId);
        Assert.Contains("\"command\":\"insertItem\"", requests[2].Body);
        Assert.Contains("\"value\":\"Eggs (x12)\"", requests[2].Body);
    }

    [Fact]
    public async Task ClientSendsCrossedOffAndDeleteCommands()
    {
        var requests = new List<CapturedRequest>();
        var handler = authenticatedHandler(
            requests,
            response(HttpStatusCode.OK, "{ \"itemId\": \"milk\" }"),
            response(HttpStatusCode.OK, "{}"));
        using var client = createClient(handler);

        await client.SetItemCrossedOffAsync("groceries", "milk", true, CancellationToken.None);
        await client.DeleteItemAsync("groceries", "milk", CancellationToken.None);

        Assert.Contains("\"command\":\"setItemCrossedOff\"", requests[2].Body);
        Assert.Contains("\"crossedOff\":true", requests[2].Body);
        Assert.Contains("\"command\":\"deleteItem\"", requests[3].Body);
    }

    [Fact]
    public async Task DisabledConfigurationNeverContactsOurGroceries()
    {
        var requests = new List<CapturedRequest>();
        var handler = new SequenceHttpHandler(requests);
        using var client = createClient(handler, enabled: false);

        await Assert.ThrowsAsync<OurGroceriesNotConfiguredException>(() =>
            client.GetListsAsync(CancellationToken.None));

        Assert.Empty(requests);
    }

    [Fact]
    public async Task InvalidIdentifiersAreRejectedBeforeAnyNetworkRequest()
    {
        var requests = new List<CapturedRequest>();
        var handler = new SequenceHttpHandler(requests);
        using var client = createClient(handler);

        await Assert.ThrowsAsync<OurGroceriesValidationException>(() =>
            client.GetListAsync("../another-list", CancellationToken.None));

        Assert.Empty(requests);
    }

    [Fact]
    public async Task UpstreamFailuresDoNotExposeCredentialsOrResponseBodies()
    {
        var secretResponse = "private-password and private server detail";
        var handler = authenticatedHandler(response(HttpStatusCode.InternalServerError, secretResponse));
        using var client = createClient(handler);

        var exception = await Assert.ThrowsAsync<OurGroceriesIntegrationException>(() =>
            client.GetListsAsync(CancellationToken.None));

        Assert.DoesNotContain("private-password", exception.Message);
        Assert.DoesNotContain("private server detail", exception.Message);
    }

    private static OurGroceriesClient createClient(HttpMessageHandler handler, bool enabled = true)
    {
        var httpClient = new HttpClient(handler)
        {
            BaseAddress = new Uri("https://www.ourgroceries.com", UriKind.Absolute)
        };
        return new OurGroceriesClient(httpClient, Options.Create(new OurGroceriesOptions
        {
            Enabled = enabled,
            Email = "family@example.test",
            Password = "private-password",
            Lists = new OurGroceriesListOptions
            {
                Supermarket = "Supermarket",
                Pharmacy = "Pharmacy",
                Hardware = "Homemate"
            }
        }));
    }

    private static SequenceHttpHandler authenticatedHandler(params HttpResponseMessage[] commandResponses) =>
        authenticatedHandler([], commandResponses);

    private static SequenceHttpHandler authenticatedHandler(
        List<CapturedRequest> requests,
        params HttpResponseMessage[] commandResponses)
    {
        var responses = new List<HttpResponseMessage>
        {
            response(HttpStatusCode.OK),
            response(HttpStatusCode.OK, "var g_teamId = \"family-team-1\";", "text/html")
        };
        responses.AddRange(commandResponses);
        return new SequenceHttpHandler(requests, [.. responses]);
    }

    private static HttpResponseMessage response(
        HttpStatusCode statusCode,
        string content = "",
        string mediaType = "application/json") => new(statusCode)
        {
            Content = new StringContent(content, Encoding.UTF8, mediaType)
        };

    private static HttpResponseMessage binaryResponse(
        HttpStatusCode statusCode,
        byte[] content,
        string mediaType) => new(statusCode)
        {
            Content = new ByteArrayContent(content)
            {
                Headers = { ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(mediaType) }
            }
        };

    private sealed record CapturedRequest(
        HttpMethod Method,
        string Path,
        string Body,
        string? RequestedWith);

    private sealed class SequenceHttpHandler(
        List<CapturedRequest> requests,
        params HttpResponseMessage[] responses) : HttpMessageHandler
    {
        private readonly Queue<HttpResponseMessage> remainingResponses = new(responses);

        public SequenceHttpHandler(params HttpResponseMessage[] responses)
            : this([], responses)
        {
        }

        protected override async Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            var body = request.Content is null
                ? string.Empty
                : await request.Content.ReadAsStringAsync(cancellationToken);
            request.Headers.TryGetValues("X-Requested-With", out var requestedWith);
            requests.Add(new CapturedRequest(
                request.Method,
                request.RequestUri?.AbsolutePath ?? string.Empty,
                body,
                requestedWith?.SingleOrDefault()));
            if (remainingResponses.Count == 0)
            {
                throw new InvalidOperationException("The test client made an unexpected HTTP request.");
            }

            return remainingResponses.Dequeue();
        }
    }
}
