"use client";

import * as React from "react";
import {
  createConversation,
  deleteConversation,
  listConversations,
  type ConversationRecord,
} from "@/lib/api";

interface ConversationsContextValue {
  conversations: ConversationRecord[];
  activeId: string | null;
  loadingList: boolean;
  listError: string | null;
  refreshConversations: () => Promise<ConversationRecord[]>;
  setActiveId: (id: string | null) => void;
  upsertConversation: (conv: ConversationRecord) => void;
  patchConversation: (id: string, patch: Partial<ConversationRecord>) => void;
  createNewConversation: () => Promise<ConversationRecord>;
  removeConversation: (id: string) => Promise<void>;
}

const ConversationsContext = React.createContext<ConversationsContextValue | null>(null);

export function ConversationsProvider({ children }: { children: React.ReactNode }) {
  const [conversations, setConversations] = React.useState<ConversationRecord[]>([]);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [loadingList, setLoadingList] = React.useState(true);
  const [listError, setListError] = React.useState<string | null>(null);

  const refreshConversations = React.useCallback(async () => {
    setListError(null);
    try {
      const data = await listConversations();
      setConversations(data.conversations);
      return data.conversations;
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Could not load conversations.");
      return [];
    } finally {
      setLoadingList(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshConversations();
  }, [refreshConversations]);

  const upsertConversation = React.useCallback((conv: ConversationRecord) => {
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === conv.id);
      if (!exists) return [conv, ...prev];
      return prev.map((c) => (c.id === conv.id ? conv : c));
    });
  }, []);

  const patchConversation = React.useCallback(
    (id: string, patch: Partial<ConversationRecord>) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      );
    },
    [],
  );

  const createNewConversation = React.useCallback(async () => {
    const { conversation } = await createConversation();
    setConversations((prev) => [conversation, ...prev]);
    setActiveId(conversation.id);
    return conversation;
  }, []);

  const removeConversation = React.useCallback(async (id: string) => {
    await deleteConversation(id);
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      setActiveId((current) => (current === id ? (remaining[0]?.id ?? null) : current));
      return remaining;
    });
  }, []);

  const value = React.useMemo<ConversationsContextValue>(
    () => ({
      conversations,
      activeId,
      loadingList,
      listError,
      refreshConversations,
      setActiveId,
      upsertConversation,
      patchConversation,
      createNewConversation,
      removeConversation,
    }),
    [
      conversations,
      activeId,
      loadingList,
      listError,
      refreshConversations,
      upsertConversation,
      patchConversation,
      createNewConversation,
      removeConversation,
    ],
  );

  return (
    <ConversationsContext.Provider value={value}>
      {children}
    </ConversationsContext.Provider>
  );
}

export function useConversations() {
  const ctx = React.useContext(ConversationsContext);
  if (!ctx) {
    throw new Error("useConversations must be used inside ConversationsProvider.");
  }
  return ctx;
}
