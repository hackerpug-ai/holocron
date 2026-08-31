import { RoutePlaceholder } from "@/components/RoutePlaceholder";

export default function ChatsPage() {
  return (
    <RoutePlaceholder
      route="/chats/[[...conversationId]]"
      name="Chats"
      ucs={[
        "UC-CHAT-01",
        "UC-CHAT-02",
        "UC-CHAT-03",
        "UC-CHAT-04",
        "UC-CHAT-05",
      ]}
      intent="The agent answers and executes with no approve step. Tool calls appear as single collapsed lines; long research runs are dispatched to the device and reported on record-keyed cards."
      states={[
        "empty",
        "idle",
        "streaming",
        "tool-in-flight",
        "device-unreachable",
        "cancelled",
      ]}
    />
  );
}
