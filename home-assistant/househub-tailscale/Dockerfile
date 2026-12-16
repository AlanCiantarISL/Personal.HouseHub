FROM tailscale/tailscale:v1.98.9
ARG BUILD_VERSION=0.1.0
ARG BUILD_ARCH
LABEL io.hass.version="${BUILD_VERSION}" io.hass.type="app" io.hass.arch="${BUILD_ARCH}"
ENV TS_ACCEPT_DNS=false \
    TS_AUTH_ONCE=true \
    TS_HOSTNAME=househub \
    TS_SERVE_CONFIG=/app/serve.json \
    TS_STATE_DIR=/config/state \
    TS_SOCKET=/var/run/tailscale/tailscaled.sock \
    TS_USERSPACE=true
COPY serve.json /app/serve.json
