# Home Assistant setup

Home Assistant is the source of truth for live household signals and selected controls. House Hub currently supports:

- current weather and a seven-day daily forecast;
- live grid, home load, solar and battery energy flows plus daily totals;
- compact home battery, solar, appliance and household-device status;
- an allow-listed quick menu for climate and vacuum entities;
- an optional Audi Q4 status/climate provider, which may remain disabled while its upstream integration is broken.

Settings reports Home Assistant as connected when any real subsystem responds. Audi availability does not determine the overall connection state.

## Private local configuration

Copy the `HomeAssistant` section from:

```text
src/HouseHub.Api/appsettings.Local.example.json
```

into the ignored:

```text
src/HouseHub.Api/appsettings.Local.json
```

Set:

```json
{
  "HomeAssistant": {
    "BaseUrl": "http://homeassistant.local:8123",
    "AccessToken": "PASTE_A_LONG_LIVED_TOKEN_HERE"
  }
}
```

The internal LAN URL is appropriate because House Hub talks to Home Assistant from inside the home. In Home Assistant, create a long-lived access token from the signed-in user profile/security page. Treat it like a password and never commit or paste it into a tracked file.

Restart the House Hub API after changing entity configuration.

### Docker or Raspberry Pi

The normal Compose deployment intentionally starts even when no local Home Assistant file exists. To use these private mappings in Docker, first create `src/HouseHub.Api/appsettings.Local.json`, then start with the optional read-only override:

```powershell
docker compose -f compose.yaml -f compose.local.yaml up --build
```

The override mounts the ignored file at `/app/appsettings.Local.json`; it does not bake the Home Assistant token into the image. Use a LAN IP address for `BaseUrl` if the container cannot resolve a `.local` hostname.

## Weather

```json
{
  "HomeAssistant": {
    "Weather": {
      "Enabled": true,
      "EntityId": "weather.forecast_home",
      "DisplayName": "Home"
    }
  }
}
```

The entity must use the `weather.*` domain. House Hub reads its current condition and calls Home Assistant’s daily `weather.get_forecasts` action for the forecast popup. When this responds, Settings and the forecast identify it as live Home Assistant data rather than preview weather.

## Energy page

The Energy page expects all configured power, percentage and daily-energy entities:

```json
{
  "HomeAssistant": {
    "Energy": {
      "Enabled": true,
      "GridPowerEntityId": "sensor.grid_power",
      "HomeLoadPowerEntityId": "sensor.home_load_power",
      "SolarPowerEntityId": "sensor.solar_power",
      "BatteryPowerEntityId": "sensor.battery_power",
      "BatteryStateOfChargeEntityId": "sensor.battery_state_of_charge",
      "SolarEnergyTodayEntityId": "sensor.solar_energy_today",
      "GridImportTodayEntityId": "sensor.grid_import_today",
      "FeedInTodayEntityId": "sensor.feed_in_today",
      "SelfUsedTodayEntityId": "sensor.self_used_today"
    }
  }
}
```

House Hub reads each entity’s unit and normalises W/kW/MW and Wh/kWh/MWh on the server.

## Status bar signals

```json
{
  "HomeAssistant": {
    "HomeBattery": {
      "Enabled": true,
      "DisplayName": "Home battery",
      "StateOfChargeEntityId": "sensor.home_battery_state_of_charge",
      "LowAtPercent": 20
    },
    "Solar": {
      "Enabled": true,
      "DisplayName": "Solar",
      "PowerEntityId": "sensor.solar_flow_power"
    },
    "Appliance": {
      "Enabled": true,
      "DisplayName": "Washing",
      "RunningEntityId": "binary_sensor.washing_machine_running",
      "StartAutomationEntityId": "automation.washing_machine_start"
    },
    "DeviceBatteries": [
      {
        "DisplayName": "Yanica iPad Pro",
        "EntityId": "sensor.yanica_ipad_battery_level",
        "Kind": "tablet",
        "LowAtPercent": 20
      }
    ]
  }
}
```

`DeviceBatteries` accepts any number of records. `Kind` selects an icon and accepts `phone`, `watch`, `tablet`, `laptop` or `device`. The shell collapses them into a single Devices chip showing the lowest readable level; tapping it shows all devices.

The appliance start-automation entity is optional. When present, its last trigger time helps explain how long the appliance has been running.

## AC and vacuum quick controls

```json
{
  "HomeAssistant": {
    "QuickControls": {
      "Climate": [
        {
          "Id": "living-room-ac",
          "DisplayName": "Living Room AC",
          "EntityId": "climate.living_room_ac"
        }
      ],
      "Vacuums": [
        {
          "Id": "cleany-robot",
          "DisplayName": "Cleany Robot",
          "EntityId": "vacuum.cleany_robot",
          "BatteryEntityId": "sensor.cleany_robot_battery"
        }
      ]
    }
  }
}
```

IDs are stable House Hub identifiers; entity IDs are the exact Home Assistant entities. Climate controls call only `climate.turn_on`/`climate.turn_off`, and vacuum controls call only the start/return-to-base operations implemented by the server. Writes require Parent Mode.

House Hub never exposes a generic Home Assistant service caller. Adding an entity to Home Assistant does not automatically grant House Hub control over it.

## Optional Audi Q4

Keep `Vehicle.Enabled` set to `false` while the Audi integration is broken. House Hub retains the Q4 placeholder without making vehicle requests. When the integration works again, enable it and fill the exact state and allow-listed climate script entity IDs shown in `appsettings.Local.example.json`.

If the Q4 tile displays a dash, verify the Audi integration under Home Assistant **Settings → Devices & services**. This does not make the overall Home Assistant connection unhealthy when weather, energy or other house systems are live.

## Troubleshooting

- **Needs setup:** the Base URL/token or all supported subsystem mappings are absent.
- **Configured:** at least one subsystem is configured, but Home Assistant or its entity is currently unavailable.
- **Connected:** at least one real weather, energy, status or quick-control endpoint returned live data.
- Verify entity IDs in Home Assistant Developer Tools → States.
- Use the House Hub API host—not the iPad—to test whether the internal Home Assistant URL is reachable.
- Restart the API after editing `appsettings.Local.json`.
