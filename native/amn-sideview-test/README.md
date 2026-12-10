# Side View isolated vehicle test project

This folder documents the test component set. Installable components are the sibling native directories:

- `amn-sideview-render-test`: dedicated renderer source, socket, IVI surface/layer namespace `0x5356xxxx`, and root-only client identity `amn-sideview-overlay-test`.
- `amn-sideview-cam-test`: dedicated camera decoder, control socket, status/log/state paths and MGVF frame file.
- `amn-sideview-overlay-test`: dedicated root overlay reader and renderer client.
- `amn-sideview-session-test`: app-triggered supervisor; only its session control socket is enabled. It starts/stops the three test services and enforces a five-minute maximum session.
- `apps/amn_sideview_test`: a manually launched app with explicit Start/Stop test controls and unique app data.

The production components `amn_sideview`, `amn-sideview-cam`, `amn-sideview-overlay` and `mgu-render` are not changed by this package set. The test renderer shares only the Wayland compositor itself; all app sockets, runtime directories, MGVF paths, logs and IVI IDs are distinct. It disables touch/controller/embed and refuses every client except its root test overlay. The test camera is centered at 1088x408, leaving screen margins available for the app's stop control; the supervisor also stops it after five minutes.

Build with the component manifests in the matching component directories in a Linux environment compatible with the head unit. The old committed camera binary must not be reused. Vehicle validation is still required for IVI ID availability, layer ordering against the active renderer/HMI, service permissions, camera ownership and recovery. No local or in-vehicle tests have been run for this project.
