import { ingestTelemetry } from '../../../telemetry/ingest';
import { exportBrowserSpans } from '../../../telemetry/server-telemetry';

/**
 * The browser's beacons (`beaconExporter`): spans of one origin's pages, read as untrusted input
 * and sent to the server's exporter. No rate limit yet (see "Planned" in AGENTS.md).
 */
export async function POST(request: Request): Promise<Response> {
  return ingestTelemetry(request, exportBrowserSpans);
}
