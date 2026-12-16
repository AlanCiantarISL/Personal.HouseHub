#!/bin/sh
set -eu
umask 077
mkdir -p /config/data
# Keep secrets in the app's private configuration directory, outside the image.
if [ -f /config/settings.json ]; then
    jq -e 'type == "object"' /config/settings.json >/dev/null
    cp /config/settings.json /app/appsettings.Local.json
else
    printf '{}\n' > /app/appsettings.Local.json
fi
ParentMode__Pin="$(jq -er '.parent_pin | select(type == "string" and length > 0)' /data/options.json)" || {
    echo 'Set parent_pin in the app Configuration tab before starting HouseHub.' >&2
    exit 1
}
export ParentMode__Pin
export ConnectionStrings__HouseHub='Data Source=/config/data/househub.db'
export DataProtection__KeysPath='/config/data/keys'
exec dotnet HouseHub.Api.dll
