import { TRANSPORT_MODE } from '../lib/party';
import type { ConnectionCallbacks, PartyConnection } from './connectionTypes';
import { useMqttConnection } from './useMqttConnection';
import { useWorkerConnection } from './useWorkerConnection';

export type {
  Auth,
  AuthKind,
  ConnectionError,
  ConnectionStatus,
  PartyConnection,
} from './connectionTypes';

/**
 * One hook, two interchangeable transports:
 *  - `mqtt` (default): static host mode, no backend deploy required.
 *  - `worker`: authoritative PartyServer Worker (VITE_TRANSPORT=worker).
 *
 * Both underlying hooks are always called to keep the Rules of Hooks happy;
 * only the selected one ever connects. The inactive one stays idle.
 */
export function usePartyConnection(callbacks: ConnectionCallbacks): PartyConnection {
  const mqtt = useMqttConnection(callbacks);
  const worker = useWorkerConnection(callbacks);
  return TRANSPORT_MODE === 'worker' ? worker : mqtt;
}
