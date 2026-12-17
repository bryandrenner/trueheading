import { fileURLToPath } from 'node:url'
import { portInSlot, readCloneSlot } from '@workspace/commands/clone-slot'

/**
 * Where the AppHost serves each host that a journey visits. The AppHost fixes these
 * ports, so that a journey can find each host without asking it. Each is slot 0's port,
 * moved to this clone's slot, so that the journeys use this clone's system, even while
 * another clone's runs beside it.
 */

const SLOT = readCloneSlot(
  fileURLToPath(new URL('../../../../', import.meta.url)),
)

/** The public website, whose homepage is where a visitor arrives. */
export const PUBLIC_WEBSITE_URL = `http://localhost:${String(portInSlot(SLOT, 4321))}`

/** The web client's BFF, at its `https` endpoint, as a person opens it. */
export const WEB_CLIENT_URL = `https://localhost:${String(portInSlot(SLOT, 7200))}`

/**
 * The web client's health check, at its `http` endpoint, since the HTTPS development
 * certificate may not be trusted. Once it's healthy, so is every host that it needs.
 */
export const WEB_CLIENT_HEALTH_URL = `http://localhost:${String(portInSlot(SLOT, 5200))}/health`

/** Mailpit, which keeps every email that the hosts send, and reads it back. */
export const MAILPIT_URL = `http://localhost:${String(portInSlot(SLOT, 8025))}`
