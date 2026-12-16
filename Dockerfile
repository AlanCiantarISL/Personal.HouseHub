FROM node:24-alpine AS client-build
WORKDIR /src/client
COPY src/househub.client/package.json src/househub.client/package-lock.json ./
RUN npm ci
COPY src/househub.client/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS api-build
WORKDIR /src
COPY global.json ./
COPY src/HouseHub.Api/HouseHub.Api.csproj src/HouseHub.Api/
RUN dotnet restore src/HouseHub.Api/HouseHub.Api.csproj
COPY src/HouseHub.Api/ src/HouseHub.Api/
COPY --from=client-build /src/client/dist src/HouseHub.Api/wwwroot/
RUN dotnet publish src/HouseHub.Api/HouseHub.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
EXPOSE 8080
ENV ASPNETCORE_HTTP_PORTS=8080
RUN mkdir -p /app/data && chown -R app:app /app
COPY --from=api-build --chown=app:app /app/publish .
USER app
ENTRYPOINT ["dotnet", "HouseHub.Api.dll"]
