FROM --platform=$BUILDPLATFORM node:24-alpine AS client-build
WORKDIR /src/client
COPY src/househub.client/package*.json ./
RUN npm ci
COPY src/househub.client/ ./
RUN mv public/pwa-icons public/icons && npm run build

FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:10.0 AS api-build
ARG TARGETARCH
WORKDIR /src
COPY global.json ./
COPY src/HouseHub.Api/HouseHub.Api.csproj src/HouseHub.Api/
RUN dotnet restore src/HouseHub.Api/HouseHub.Api.csproj --arch $TARGETARCH
COPY src/HouseHub.Api/ src/HouseHub.Api/
COPY --from=client-build /src/client/dist src/HouseHub.Api/wwwroot/
RUN dotnet publish src/HouseHub.Api/HouseHub.Api.csproj -c Release --arch $TARGETARCH --self-contained false -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
ARG BUILD_VERSION=0.2.0
ARG BUILD_ARCH
LABEL io.hass.version="${BUILD_VERSION}" io.hass.type="app" io.hass.arch="${BUILD_ARCH}"
RUN apt-get update && apt-get install -y --no-install-recommends jq curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=api-build /app/publish .
COPY run.sh /run.sh
RUN sed -i 's/\r$//' /run.sh && chmod 755 /run.sh
ENV ASPNETCORE_ENVIRONMENT=Production ASPNETCORE_HTTP_PORTS=8080 HOUSEHUB_PREVIEW=0
EXPOSE 8080
ENTRYPOINT ["/run.sh"]
