import { withSentryConfig } from "@sentry/nextjs/config";

export default withSentryConfig({}, {
  org: "demicampo",
  project: "fimo",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
});
