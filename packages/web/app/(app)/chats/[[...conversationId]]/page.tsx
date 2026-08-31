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

/** TODO(data-wiring): no chat backend exists anywhere in this repo yet. */
async function getConversation(_conversationId: string | undefined) {
  return {
    messages: [] as ChatMessage[],
    composerStatus: "idle" as const,
    deviceStatus: "online" as const,
  };
}

export default async function ChatsPage({
  params,
}: {
  params: Promise<{ conversationId?: string[] }>;
}) {
  const { conversationId } = await params;
  const id = conversationId?.[0];
  const { messages, composerStatus, deviceStatus } = await getConversation(id);

  return (
    <ChatsScreen
      composerStatus={composerStatus}
      deviceStatus={deviceStatus}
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
