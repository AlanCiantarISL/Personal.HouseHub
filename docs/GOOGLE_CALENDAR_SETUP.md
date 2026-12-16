# Google Calendar setup

Google Calendar remains the source of truth for family events. House Hub reads enabled calendars for Home and the Calendar page, and can create a simple event directly in a writable calendar. It stores an encrypted refresh token and local calendar-to-family mappings, not a second copy of the event history.

## 1. Create the Google OAuth client

1. Open the [Google Cloud Console](https://console.cloud.google.com/), create or choose a project, and enable **Google Calendar API**.
2. Configure the OAuth consent screen. For a private household installation, keep the app in testing and add the Google account you will connect as a test user.
3. Create an OAuth client with application type **Web application**.
4. Add the exact authorised redirect URI used by the House Hub API:

   - Local development: `http://localhost:5098/api/integrations/google-calendar/callback`
   - Docker on the hosting PC: `http://localhost:8080/api/integrations/google-calendar/callback`

Google validates the redirect URI exactly. For a later Raspberry Pi installation, perform the one-time connection through a localhost tunnel or configure a proper HTTPS hostname; a `.local` HTTP callback is not accepted by Google’s web OAuth validation.

## 2. Store credentials outside the repository

From the House Hub folder:

```powershell
dotnet user-secrets set "GoogleCalendar:ClientId" "YOUR_CLIENT_ID" --project src/HouseHub.Api
dotnet user-secrets set "GoogleCalendar:ClientSecret" "YOUR_CLIENT_SECRET" --project src/HouseHub.Api
```

For Docker, copy `.env.example` to `.env`, fill in the Google values locally and keep `.env` private.

## 3. Connect and map calendars

1. Start House Hub and open **Settings**.
2. Unlock **Parent Mode**.
3. Select **Google Calendar** and grant the requested calendar-read and event-create access.
4. Enable only the calendars that should appear on Home.
5. Give each calendar a family label, colour and optional profile picture, then save.

The next refresh uses real Google events for Today, Tomorrow and the full calendar views. Recurring events are expanded by Google before House Hub receives them. Event descriptions and locations remain exactly where the event creator entered them.

## Creating events

The dashboard quick action saves a title/date/time directly to the selected writable calendar. The Calendar page can also include duration, all-day status, location and notes. House Hub does not maintain a parallel event record.

Calendars with an `owner` or `writer` access role are offered as destinations. Read-only calendars remain visible but cannot receive a new event.

An installation connected before event creation was added may need to disconnect and reconnect once so Google grants the additional event scope. House Hub reports this explicitly if Google rejects a write for missing scope.

## Security and recovery

- OAuth client secrets remain in user-secrets, ignored local configuration or deployment environment variables.
- The Google refresh token is encrypted with ASP.NET Core Data Protection before SQLite storage.
- Back up the Data Protection keys with SQLite; local and Docker installations keep both in the House Hub data directory/volume.
- Disconnecting Google Calendar removes the encrypted token and local mappings. It does not change or delete Google events.
