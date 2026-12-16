# Splitwise setup

House Hub uses Splitwise's official self-serve API for the Expenses page. Splitwise remains the source of truth while it is connected. If it is disabled or temporarily unavailable, new entries are saved in House Hub's shared `expenses` document so they still persist across household devices.

Splitwise describes its self-serve API as suitable for non-commercial personal projects, with conservative rate limits. House Hub therefore refreshes deliberately rather than continuously polling every screen.

Official reference: [Splitwise API 3.0](https://dev.splitwise.com/)

## Create a personal API key

1. Sign in to [Splitwise apps](https://secure.splitwise.com/apps).
2. Register a personal application if you do not already have one.
3. Open the application's details page and generate a **personal API key**.
4. Treat the key like a password. Splitwise's official specification requires it in the `Authorization` header as a Bearer token.

OAuth is not required for this private household installation.

## Local development

The safest setup uses .NET user secrets:

```powershell
dotnet user-secrets set "Splitwise:Enabled" "true" --project src/HouseHub.Api
dotnet user-secrets set "Splitwise:AccessToken" "paste-the-personal-api-key" --project src/HouseHub.Api
dotnet user-secrets set "Splitwise:DefaultCurrency" "EUR" --project src/HouseHub.Api
```

Start House Hub, then open:

```text
http://localhost:5098/api/integrations/splitwise/groups
```

Use the numeric `id` of the normal household group as the optional default:

```powershell
dotnet user-secrets set "Splitwise:DefaultGroupId" "123456" --project src/HouseHub.Api
```

Alternatively, copy the `Splitwise` block from `src/HouseHub.Api/appsettings.Local.example.json` into the ignored `appsettings.Local.json`. Never put a real key in `appsettings.json` or any committed file.

## Docker

Add these values to the ignored `.env` file:

```dotenv
SPLITWISE_ENABLED=true
SPLITWISE_ACCESS_TOKEN=paste-the-personal-api-key
SPLITWISE_DEFAULT_GROUP_ID=123456
SPLITWISE_DEFAULT_CURRENCY=EUR
```

Then rebuild:

```powershell
docker compose up --build
```

## Behaviour and security

- The API key stays on the ASP.NET Core server. It is never returned to React or stored in the PWA.
- Expense creation requires an active Parent Mode session.
- House Hub checks Splitwise's response-level `errors` object even when Splitwise returns HTTP 200.
- Upstream response bodies, authorization values, and API keys are not included in client-facing errors or logs.
- Quick entry shares an expense equally across the selected group's members, with the current Splitwise user as payer when possible.
- Detailed entry lets the household choose the group, payer, included people, date, category, and notes.
- Amounts are allocated in whole cents. Any remainder is distributed deterministically so paid and owed totals exactly match the expense.
- A temporary Splitwise outage retains the new expense in House Hub and clearly labels it **House Hub** in the list. Validation, permission, and configuration errors stay visible in the form so a bad split is never silently treated as synced; the user can explicitly choose **Save in House Hub instead**.
- Before writing, the server verifies that the selected payer and participants belong to the selected group (or are current-user friends for a non-group expense), and that any selected category is a valid Splitwise subcategory.

If the key is compromised, generate a new personal API key on the Splitwise application details page and update the local secret.
