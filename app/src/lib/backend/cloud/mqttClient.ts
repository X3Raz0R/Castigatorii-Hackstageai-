/**
 * The real MQTT client (mqtt.js over WebSocket) behind the `MqttFactory` seam.
 * Kept apart from mqtt.ts so the engine and its tests never load the library.
 */
import { connect } from 'mqtt';
import type { MqttClient } from 'mqtt';
import type { MqttFactory, MqttLike, PacketLike } from './mqtt';

type Payload = Parameters<MqttClient['publish']>[1];
type Listen = (event: string, cb: (...args: never[]) => void) => unknown;

export const realMqtt: MqttFactory = (url, o) => {
  const client = connect(url, {
    clientId: o.clientId,
    clean: o.clean,
    keepalive: o.keepalive,
    connectTimeout: o.connectTimeout,
    username: o.username,
    password: o.password,
    will: o.will,
    // 3.1.1: with clean = false the broker keeps the session without extra properties.
    protocolVersion: 4,
    // mqtt.js only retries at a fixed interval; the engine does exponential
    // backoff by opening a new client, and resubscribes itself.
    reconnectPeriod: 0,
    resubscribe: false,
    // A stale location is worthless: the engine keeps the newest fix itself.
    queueQoSZero: false,
  });
  const listen = client.on.bind(client) as unknown as Listen;

  const adapter: MqttLike = {
    get connected() {
      return client.connected;
    },
    on(event: string, cb: (...args: never[]) => void) {
      listen(event, cb);
    },
    publish(topic, payload, opts, cb) {
      // mqtt.js types say Buffer, but any Uint8Array is written to the socket as is.
      client.publish(topic, payload as Payload, opts, (err) => cb?.(err ?? null));
    },
    subscribe(subs, cb) {
      const map: Record<string, { qos: 0 | 1 }> = {};
      for (const [topic, qos] of Object.entries(subs)) map[topic] = { qos };
      client.subscribe(map, (err) => cb?.(err));
    },
    unsubscribe(topicList, cb) {
      client.unsubscribe(topicList, (err) => cb?.(err ?? null));
    },
    ping() {
      client.sendPing();
    },
    end(force) {
      client.end(force);
    },
  };
  return adapter;
};

export type { PacketLike };
