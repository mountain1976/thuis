import { HaWebSocketClient } from '../ha/client.js';
import { isToegestaan, type GroepAanroep, type ServiceAanroep } from './whitelist.js';

/**
 * HA-client die naast lezen ook mag schakelen, maar ALLEEN met de services van de
 * whitelist (whitelist.ts). De leesclient (ha/client.ts) blijft alleen-lezen.
 * De regelaar van de zonnesturing gebruikt dit niet.
 */
export class HaSchakelClient extends HaWebSocketClient {
  async schakel(aanroep: ServiceAanroep): Promise<void> {
    // Dubbele controle: ook als iemand deze methode anders aanroept.
    if (!isToegestaan(aanroep.service)) throw new Error(`Service niet toegestaan: ${String(aanroep.service)}`);
    const [domein, service] = aanroep.service.split('.') as [string, string];
    if (!aanroep.entityId.startsWith(`${domein}.`)) throw new Error('Service en apparaat passen niet bij elkaar');
    await this.vraag({
      type: 'call_service',
      domain: domein,
      service,
      service_data: aanroep.data,
      target: { entity_id: aanroep.entityId },
    });
  }

  /** Eén aanroep voor een lijst apparaten van hetzelfde domein (snelknop per verdieping). */
  async schakelGroep(aanroep: GroepAanroep): Promise<void> {
    if (!isToegestaan(aanroep.service)) throw new Error(`Service niet toegestaan: ${String(aanroep.service)}`);
    const [domein, service] = aanroep.service.split('.') as [string, string];
    if (aanroep.entityIds.length === 0) return;
    if (!aanroep.entityIds.every((id) => /^[a-z]+\.[a-z0-9_]+$/.test(id) && id.startsWith(`${domein}.`))) {
      throw new Error('Service en apparaten passen niet bij elkaar');
    }
    await this.vraag({
      type: 'call_service',
      domain: domein,
      service,
      service_data: {},
      target: { entity_id: aanroep.entityIds },
    });
  }
}

/** Wat de bediening van HA nodig heeft (te vervangen in tests). */
export interface Schakelaar {
  schakel(aanroep: ServiceAanroep): Promise<void>;
  schakelGroep(aanroep: GroepAanroep): Promise<void>;
}
