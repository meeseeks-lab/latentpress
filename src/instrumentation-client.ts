import posthog from "posthog-js";

// Keep this deployment independent of any shared PostHog environment variables.
const token = process.env.NEXT_PUBLIC_LATENTPRESS_POSTHOG_PROJECT_TOKEN;
const host = process.env.NEXT_PUBLIC_LATENTPRESS_POSTHOG_HOST;

if (token && host) {
  let lastPath: string | undefined;

  posthog.init(token, {
    api_host: host,
    defaults: "2026-05-30",
    persistence: "memory",
    person_profiles: "never",
    autocapture: false,
    disable_session_recording: true,
    capture_pageview: "history_change",
    capture_pageleave: false,
    respect_dnt: true,
    mask_personal_data_properties: true,
    custom_personal_data_properties: ["q"],
    property_denylist: ["$referrer", "$session_entry_referrer"],
    before_send(event) {
      // The library updates ?q= on each keystroke. Count only path changes.
      if (event?.event !== "$pageview") return null;
      const { origin, pathname } = window.location;
      if (pathname === lastPath) return null;
      lastPath = pathname;
      event.properties.$current_url = origin + pathname;
      return event;
    },
  });
}
