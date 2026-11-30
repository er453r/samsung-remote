export const REMOTE_KEYS = {
  POWER: "KEY_POWER",
  UP: "KEY_UP",
  DOWN: "KEY_DOWN",
  LEFT: "KEY_LEFT",
  RIGHT: "KEY_RIGHT",
  ENTER: "KEY_ENTER",
  RETURN: "KEY_RETURN",
} as const;

export type RemoteKey = (typeof REMOTE_KEYS)[keyof typeof REMOTE_KEYS];

export type Direction = "up" | "down" | "left" | "right";

export const DIRECTION_TO_KEY: Readonly<Record<Direction, RemoteKey>> = {
  up: REMOTE_KEYS.UP,
  down: REMOTE_KEYS.DOWN,
  left: REMOTE_KEYS.LEFT,
  right: REMOTE_KEYS.RIGHT,
};
