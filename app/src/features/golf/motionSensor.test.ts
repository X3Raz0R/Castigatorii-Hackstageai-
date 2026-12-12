import { expect, it } from 'vitest';
import { readMotion } from './motionSensor';
import { createSwing } from './swing';

/** What Android's WebView reports: gyroscope x, y, z arrive as alpha, beta, gamma. */
const event = (t: number, gyro: [number, number, number], up: [number, number, number]) =>
  ({
    timeStamp: t,
    rotationRate: { alpha: gyro[0], beta: gyro[1], gamma: gyro[2] },
    acceleration: { x: 0, y: 0, z: 0 },
    accelerationIncludingGravity: { x: up[0] * 9.8, y: up[1] * 9.8, z: up[2] * 9.8 },
  }) as unknown as DeviceMotionEvent;

it.each([
  ['upright', [0, 1, 0]],
  ['leaning', [0, 0.707, 0.707]],
  ['flat', [0, 0, 1]],
  ['pointing at the floor', [0, -1, 0]],
] as [string, [number, number, number]][])('turning 40 degrees to the right aims 40 degrees to the right, phone %s', (_, up) => {
  const swing = createSwing();
  let yaw = 0;
  // Clockwise seen from above, 40 degrees per second for one second.
  const gyro = up.map((u) => u * -40) as [number, number, number];
  for (let t = 0; t <= 1000; t += 10) yaw = swing(readMotion(event(t + 1, gyro, up), false)!).yaw;
  expect(yaw).toBeCloseTo(40, 0);
});
