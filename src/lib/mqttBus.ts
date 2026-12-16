import mqtt, { type MqttClient } from 'mqtt';
import type { ClientMessage, ServerMessage } from '../../shared/types';
import type { GuestAuth } from '../hooks/connectionTypes';

/**
 * Public MQTT-over-WebSocket brokers used by the zero-backend host mode.
 * Two independent brokers are used at once: any one of them is enough to
 * reach the host, so a single flaky broker just adds a little extra chatter.
 */
export const MQTT_BROKER_URLS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
];

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Short random identifier for envelopes, clients and keys. */
export function newId(length = 12): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  return out;
}

export function roomTopics(code: string): { up: string; down: string } {
  const suffix = code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'XXXXX';
  return { up: `madeup/v2/${suffix}/up`, down: `madeup/v2/${suffix}/down` };
}

export type UpEnvelope =
  | { id: string; clientId: string; kind: 'hello'; auth: GuestAuth }
  | { id: string; clientId: string; kind: 'action'; action: ClientMessage };

export interface DownEnvelope {
  id: string;
  /** Guest client id this message is for, or '*' for everyone. */
  target: string;
  message: ServerMessage;
}

interface MqttBusOptions<T> {
  role: 'host' | 'guest';
  code: string;
  onEnvelope: (envelope: T) => void;
  onConnectivity: (online: boolean) => void;
}

/**
 * Thin dual-broker wrapper around mqtt.js.
 *
 * - Hosts subscribe to `up` and publish to `down`.
 * - Guests subscribe to `down` and publish to `up`.
 * - Every message carries a random envelope id; duplicates (from QoS retries or
 *   arriving on both brokers) are dropped by id.
 */
export class MqttBus<TIn extends { id: string }, TOut extends { id: string } = TIn> {
  private readonly clients: MqttClient[] = [];
  private readonly connectedUrls = new Set<string>();
  private readonly topics: { up: string; down: string };
  private readonly seenIds = new Set<string>();
  private readonly seenQueue: string[] = [];
  private ended = false;

  constructor(private readonly options: MqttBusOptions<TIn>) {
    this.topics = roomTopics(options.code);
  }

  start(): void {
    const subscribeTopic = this.options.role === 'host' ? this.topics.up : this.topics.down;
    MQTT_BROKER_URLS.forEach((url, index) => {
      const roleChar = this.options.role === 'host' ? 'h' : 'g';
      // MQTT 3.1.1 brokers sometimes cap client ids at 23 chars.
      const clientId = `mu${newId(10)}${index}${roleChar}`;
      let client: MqttClient;
      try {
        client = mqtt.connect(url, {
          clientId,
          clean: true,
          keepalive: 30,
          reconnectPeriod: 2500,
          connectTimeout: 8000,
          protocolVersion: 4,
          resubscribe: false,
        });
      } catch {
        return;
      }
      this.clients.push(client);

      client.on('connect', () => {
        if (this.ended) return;
        client.subscribe(subscribeTopic, { qos: 1 }, (error) => {
          if (this.ended || error) return;
          this.connectedUrls.add(url);
          this.notifyConnectivity();
        });
      });

      client.on('message', (_topic, payload) => {
        if (!this.ended) this.handlePayload(payload);
      });

      const markDown = () => {
        if (this.connectedUrls.delete(url)) this.notifyConnectivity();
      };
      client.on('close', markDown);
      client.on('offline', markDown);
      client.on('end', markDown);
      client.on('error', () => {
        // Offline brokers are expected; mqtt.js keeps reconnecting on its own.
      });
    });
  }

  publish(envelope: TOut): void {
    if (this.ended) return;
    const raw = JSON.stringify(envelope);
    const topic = this.options.role === 'host' ? this.topics.down : this.topics.up;
    for (const client of this.clients) {
      if (!client.connected) continue;
      try {
        client.publish(topic, raw, { qos: 1 });
      } catch {
        // The other broker (or the next reconnect) will carry it instead.
      }
    }
  }

  isOnline(): boolean {
    return this.connectedUrls.size > 0;
  }

  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.connectedUrls.clear();
    for (const client of this.clients) {
      try {
        client.end(true);
      } catch {
        // Already closed.
      }
    }
    this.clients.length = 0;
  }

  private notifyConnectivity(): void {
    if (!this.ended) this.options.onConnectivity(this.isOnline());
  }

  private handlePayload(payload: Uint8Array | string): void {
    let raw: string;
    if (typeof payload === 'string') raw = payload;
    else {
      try {
        raw = new TextDecoder().decode(payload);
      } catch {
        return;
      }
    }
    if (raw.length > 60_000) return;
    let envelope: unknown;
    try {
      envelope = JSON.parse(raw);
    } catch {
      return;
    }
    if (!envelope || typeof envelope !== 'object') return;
    const id = (envelope as { id?: unknown }).id;
    if (typeof id !== 'string' || id.length === 0 || id.length > 48) return;
    if (this.seenIds.has(id)) return;
    this.seenIds.add(id);
    this.seenQueue.push(id);
    if (this.seenQueue.length > 700) {
      const old = this.seenQueue.shift();
      if (old) this.seenIds.delete(old);
    }
    this.options.onEnvelope(envelope as TIn);
  }
}
