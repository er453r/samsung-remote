import type { RemoteKey } from "./keys";
import type { RemoteControlCommand, RemoteKeyAction } from "./types";

export function buildRemoteKeyCommand(
  key: RemoteKey,
  cmd: RemoteKeyAction = "Click",
): RemoteControlCommand {
  return {
    method: "ms.remote.control",
    params: {
      Cmd: cmd,
      DataOfCmd: key,
      Option: "false",
      TypeOfRemote: "SendRemoteKey",
    },
  };
}

export function serializeCommand(command: RemoteControlCommand): string {
  return JSON.stringify(command);
}
