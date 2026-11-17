/**
 * Where the AppHost serves each host that a journey visits. The AppHost fixes these
 * ports, so that a journey can find each host without asking it.
 */

/** The public website, whose homepage is where a visitor arrives. */
export const PUBLIC_WEBSITE_URL = 'http://localhost:4321'

/** The web client's BFF, at its `https` endpoint, as a person opens it. */
export const WEB_CLIENT_URL = 'https://localhost:7200'

/** Mailpit, which keeps every email that the hosts send, and reads it back. */
export const MAILPIT_URL = 'http://localhost:8025'
