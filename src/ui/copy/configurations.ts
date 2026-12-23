import type { ConfigChildId } from "@/lib/nav";

export const configurationsCopy = {
  title: "Configurations",
  noAccess: "Only admins can change configurations.",
  descriptions: {
    deviceTypes: "Define the kinds of device your organization tracks.",
    mapItems: "Manage the furniture and objects placed on room maps.",
    characters: "Choose the colours and hair styles members can pick for their character.",
    theme: "Turn a seasonal colour theme on or off for everyone.",
    music: "Upload and manage the tracks your office can play.",
    points: "Turn cookies on or off and set how many cookies each rule gives.",
    gaming: "Set up SiLoteri and other games played with cookies.",
    announcements: "Publish or withdraw the What's new message everyone sees.",
    ai: "Connect your own AI provider key for AI helpers.",
    maintenance: "Close the organization to everyone except admins for a while.",
  } satisfies Record<ConfigChildId, string>,
};
