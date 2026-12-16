# HouseHub private HTTPS

Uses the official Tailscale container in userspace mode. Serve forwards the private HTTPS address to HouseHub on the Green at port 8099. Funnel is disabled. No router forwarding, host networking, subnet routes, exit node, or DNS changes are needed.

Persistent Tailscale identity is stored in `/config/state`, normally accessible at `/addon_configs/local_househub_tailscale/state`. Back up this directory securely: it contains device credentials. Never run two containers with copies of the same identity simultaneously.

When migrating from the PC, stop its Tailscale container before copying the complete `/var/lib/tailscale` directory here. Keep the PC container stopped. If login is required, use the authentication link in this app's logs to join the existing tailnet.

Enable Start on boot and Watchdog. Devices opening the HTTPS address must be connected to the same tailnet. The local HouseHub HTTP address remains available independently.

If the Green's reserved LAN IP or HouseHub's host port changes, update `serve.json`, increment the app version, and rebuild. Verify Google Calendar callback and frontend URLs match the HTTPS address. HTTPS certificates must be enabled in the tailnet.
