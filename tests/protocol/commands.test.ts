import { describe, expect, it } from "vitest";
import {
  buildRemoteKeyCommand,
  serializeCommand,
} from "../../src/protocol/commands";
import { DIRECTION_TO_KEY, REMOTE_KEYS } from "../../src/protocol/keys";

describe("protocol/commands", () => {
  it("builds exact Samsung ms.remote.control Click payload", () => {
    const cmd = buildRemoteKeyCommand(REMOTE_KEYS.ENTER);
    expect(cmd).toEqual({
      method: "ms.remote.control",
      params: {
        Cmd: "Click",
        DataOfCmd: "KEY_ENTER",
        Option: "false",
        TypeOfRemote: "SendRemoteKey",
      },
    });
    expect(JSON.parse(serializeCommand(cmd))).toEqual(cmd);
  });

  it("supports Press and Release actions for hold sequences", () => {
    expect(buildRemoteKeyCommand(REMOTE_KEYS.POWER, "Press").params.Cmd).toBe(
      "Press",
    );
    expect(buildRemoteKeyCommand(REMOTE_KEYS.POWER, "Release").params.Cmd).toBe(
      "Release",
    );
  });

  it("maps all 4 D-pad directions to the expected Samsung key codes", () => {
    expect(DIRECTION_TO_KEY).toEqual({
      up: "KEY_UP",
      down: "KEY_DOWN",
      left: "KEY_LEFT",
      right: "KEY_RIGHT",
    });
    expect(REMOTE_KEYS.RETURN).toBe("KEY_RETURN");
  });
});
