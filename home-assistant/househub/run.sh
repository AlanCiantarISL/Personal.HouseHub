#!/bin/sh
set -eu
umask 077
data_dir=/config/data
if [ "${HOUSEHUB_PREVIEW:-0}" = "1" ]; then
    # Separate app slug, data tree and no live integration settings, even if copied by mistake.
    data_dir=/config/preview
    export BarcodeLookup__AllowExternal=false
    printf '{}\n' > /app/appsettings.Local.json
elif [ -f /config/settings.json ]; then
    jq -e 'type == "object"' /config/settings.json >/dev/null
    cp /config/settings.json /app/appsettings.Local.json
else
    printf '{}\n' > /app/appsettings.Local.json
fi
mkdir -p "$data_dir"
ParentMode__Pin="$(jq -er '.parent_pin | select(type == "string" and length > 0)' /data/options.json)" || {
    echo 'Set parent_pin in the app Configuration tab before starting HouseHub.' >&2
    exit 1
}
export ParentMode__Pin
export ConnectionStrings__HouseHub="Data Source=$data_dir/househub.db"
export DataProtection__KeysPath="$data_dir/keys"
exec dotnet HouseHub.Api.dll
