import { QueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { headers } from "next/headers";

import {
  cancelResearchRun,
  retryDevice,
  retryResearchRun,
  runSlashCommand,
  sendMessage,
  stopStream,
} from "@/app/(app)/chats/actions";
import type { ChatMessage } from "@/components/screens/ChatsScreen";
import { ChatsScreen } from "@/components/screens/ChatsScreen";
import { createContext } from "@/server/trpc/context";
import { type AppRouter, appRouter } from "@/server/trpc/routers/_app";

/** TODO(data-wiring): no chat backend exists anywhere in this repo yet. */
async function getConversation(_conversationId: string | undefined) {
  return {
    messages: [] as ChatMessage[],
    composerStatus: "idle" as const,
  };
}

type DeviceState = inferRouterOutputs<AppRouter>["device"]["status"]["state"];

/**
 * SHELL08-001's four-state probe contract → the screen's three-state union,
 * consumed (never re-classified): ok/degraded are both the online screen
 * state (a reachable-but-unhealthy device must never raise the asleep
 * banner), 'unreachable' names the sleeping device, 'auth_failed' the
 * distinct unauthorized render.
 */
function toScreenDeviceStatus(state: DeviceState) {
  if (state === "unreachable") return "asleep" as const;
  if (state === "auth_failed") return "unauthorized" as const;
  return "online" as const;
}

export default async function ChatsPage({
  params,
}: {
  params: Promise<{ conversationId?: string[] }>;
}) {
  const { conversationId } = await params;
  const id = conversationId?.[0];

  // The honest device status (SHELL08-002): the same server-caller probe
  // the library page rides — device.status resolves IN BAND on device
  // failure under its own 3s budget, so the banner reflects the real state
  // and the hardcoded 'online' stub is gone. messages/composerStatus stay
  // stubbed until sprint 15.
  const requestHeaders = new Headers();
  (await headers()).forEach((value, key) => {
    requestHeaders.set(key, value);
  });
  const queryClient = new QueryClient();
  const proxy = createTRPCOptionsProxy({
    router: appRouter,
    ctx: () =>
      createContext(
        new Request("http://localhost/chats", { headers: requestHeaders }),
      ),
    queryClient,
  });
  const status = await queryClient.fetchQuery(
    proxy.device.status.queryOptions({}),
  );

  const { messages, composerStatus } = await getConversation(id);

  return (
    <ChatsScreen
      composerStatus={composerStatus}
      deviceStatus={toScreenDeviceStatus(status.state)}
      messages={messages}
      onCancelResearch={cancelResearchRun.bind(null, id ?? "")}
      onRetryDevice={retryDevice}
      onRetryResearch={retryResearchRun.bind(null, id ?? "")}
      onRunCommand={runSlashCommand}
      onSend={sendMessage.bind(null, id)}
      onStop={stopStream.bind(null, id)}
    />
  );
}
