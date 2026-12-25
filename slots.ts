// What the page remembers on this device: whether the agent panel shows.
import { bool } from "@earendil-works/pi-roam/v1";
import { plugin } from "@earendil-works/pi-roam/v1/web";

export const PanelShown = plugin("pratik.fogtown").pageSlot("panel-shown", {
	initial: true,
	stored: { version: 1, schema: bool() },
});
