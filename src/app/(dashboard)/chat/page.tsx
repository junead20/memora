"use client";

// Chat page: conversation sidebar + RAG chat pane.
// Streaming uses the AI SDK UI-message protocol; citations arrive as message metadata.
import React, { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useSession } from "next-auth/react";
import {
  Send,
  MessageSquare,
  Sparkles,
  BookOpen,
  Trash2,
  Plus,
  ArrowRight,
  User,
  Brain,
  Square,
  Loader2,
  History,
  X,
  Copy,
  Check,
  ExternalLink,
} from "lucide-react";
import Button from "@/components/ui/Button";
import Badge from "@/components/ui/Badge";
import Modal from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/Confirm";
import { useApi } from "@/hooks/useApi";
import { splitCitations, relativeTime, DEPARTMENT_LABELS } from "@/lib/utils";
import type { MemoraUIMessage, ChatSource } from "@/lib/types";

const chatTransport = new DefaultChatTransport<MemoraUIMessage>({ api: "/api/chat" });

/** Renders inline markdown (**bold**, `code`, _italic_) and clickable [n] citation pills. */
function InlineFormatted({
  text,
  sources,
  onSelectSource,
}: {
  text: string;
  sources: ChatSource[];
  onSelectSource: (source: ChatSource, index: number) => void;
}) {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g;
  const segments = text.split(tokenRegex).filter((s) => s.length > 0);

  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) {
          return (
            <strong key={idx} style={{ fontWeight: 600, color: "var(--text-primary)" }}>
              <InlineFormatted text={seg.slice(2, -2)} sources={sources} onSelectSource={onSelectSource} />
            </strong>
          );
        }
        if (seg.startsWith("`") && seg.endsWith("`") && seg.length > 2) {
          return (
            <code
              key={idx}
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "0.85em",
                padding: "1px 5px",
                borderRadius: "4px",
                background: "var(--surface-pill)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              {seg.slice(1, -1)}
            </code>
          );
        }
        if (seg.startsWith("_") && seg.endsWith("_") && seg.length > 2) {
          return (
            <em key={idx} style={{ color: "var(--text-secondary)", fontStyle: "italic" }}>
              {seg.slice(1, -1)}
            </em>
          );
        }
        return (
          <Fragment key={idx}>
            {splitCitations(seg).map((part, i) =>
              part.cite ? (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    const src = sources[part.cite! - 1];
                    if (src) onSelectSource(src, part.cite! - 1);
                  }}
                  title={sources[part.cite - 1]?.documentTitle ?? "View source"}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    minWidth: "18px",
                    height: "18px",
                    padding: "0 5px",
                    margin: "0 3px",
                    borderRadius: "var(--radius-full)",
                    background: "var(--accent-primary-subtle)",
                    color: "var(--accent-primary)",
                    fontSize: "10px",
                    fontWeight: 700,
                    verticalAlign: "1px",
                    cursor: sources[part.cite - 1] ? "pointer" : "default",
                  }}
                >
                  {part.cite}
                </button>
              ) : (
                <Fragment key={i}>{part.text}</Fragment>
              ),
            )}
          </Fragment>
        );
      })}
    </>
  );
}

/** Clean block-level markdown renderer for assistant responses. */
function FormattedAnswer({
  text,
  sources,
  onSelectSource,
}: {
  text: string;
  sources: ChatSource[];
  onSelectSource: (source: ChatSource, index: number) => void;
}) {
  const blocks = text.split(/\n{2,}/).filter((b) => b.trim().length > 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
      {blocks.map((block, bIdx) => {
        const lines = block.split("\n").filter((l) => l.trim().length > 0);
        const allBullets = lines.every((l) => /^[-*•]\s+/.test(l.trim()));
        const allNumbered = lines.every((l) => /^\d+\.\s+/.test(l.trim()));
        const isQuote = lines.every((l) => l.trim().startsWith(">"));

        if (allBullets) {
          return (
            <ul key={bIdx} style={{ display: "flex", flexDirection: "column", gap: "6px", paddingLeft: "var(--space-4)", listStyle: "disc" }}>
              {lines.map((line, lIdx) => (
                <li key={lIdx} style={{ display: "list-item" }}>
                  <InlineFormatted text={line.trim().replace(/^[-*•]\s+/, "")} sources={sources} onSelectSource={onSelectSource} />
                </li>
              ))}
            </ul>
          );
        }

        if (allNumbered) {
          return (
            <ol key={bIdx} style={{ display: "flex", flexDirection: "column", gap: "6px", paddingLeft: "var(--space-5)", listStyle: "decimal" }}>
              {lines.map((line, lIdx) => (
                <li key={lIdx} style={{ display: "list-item" }}>
                  <InlineFormatted text={line.trim().replace(/^\d+\.\s+/, "")} sources={sources} onSelectSource={onSelectSource} />
                </li>
              ))}
            </ol>
          );
        }

        if (isQuote) {
          return (
            <blockquote
              key={bIdx}
              style={{
                borderLeft: "3px solid var(--accent-primary)",
                paddingLeft: "var(--space-3)",
                color: "var(--text-secondary)",
                fontStyle: "italic",
              }}
            >
              <InlineFormatted
                text={lines.map((l) => l.trim().replace(/^>\s?/, "")).join(" ")}
                sources={sources}
                onSelectSource={onSelectSource}
              />
            </blockquote>
          );
        }

        return (
          <p key={bIdx} style={{ margin: 0 }}>
            {lines.map((line, lIdx) => (
              <Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                <InlineFormatted text={line} sources={sources} onSelectSource={onSelectSource} />
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

function textOfParts(parts: MemoraUIMessage["parts"]): string {
  return parts
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("");
}

function ChatPane({
  initialConversationId,
  onConversationCreated,
  onAnswerFinished,
  onOpenMobileHistory,
  onNewChat,
}: {
  /** Conversation to open; null starts a new one. Fixed for the lifetime of the pane. */
  initialConversationId: string | null;
  onConversationCreated: (id: string) => void;
  onAnswerFinished: () => void;
  onOpenMobileHistory: () => void;
  onNewChat: () => void;
}) {
  const toast = useToast();
  const { data: session } = useSession();
  const [input, setInput] = useState("");
  // The pane tracks its own conversation id: a "new" chat learns the id the server
  // assigned once the first answer starts streaming.
  const [conversationId, setConversationId] = useState<string | null>(initialConversationId);
  // Existing conversations load their history exactly once; new chats start loaded.
  const [historyLoaded, setHistoryLoaded] = useState(initialConversationId === null);
  const historyRequested = useRef(false);
  const { data: suggestionData } = useApi<{ suggestions: string[] }>("/api/chat/suggestions");
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [activeSource, setActiveSource] = useState<{ source: ChatSource; index: number } | null>(null);

  const chat = useChat<MemoraUIMessage>({
    transport: chatTransport,
    onFinish: ({ message }) => {
      const created = message.metadata?.conversationId;
      if (created) {
        setConversationId(created);
        onConversationCreated(created);
      }
      onAnswerFinished();
    },
    onError: (error) =>
      toast.error(error.message || "The assistant could not answer. Please try again."),
  });

  useEffect(() => {
    if (historyRequested.current) return; // never re-run when the id updates mid-chat
    historyRequested.current = true;
    if (!initialConversationId) return;

    let cancelled = false;
    fetch(`/api/chat/history?conversationId=${initialConversationId}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("Conversation not found"))))
      .then((data: { messages?: MemoraUIMessage[] }) => {
        if (cancelled) return;
        chat.setMessages(data.messages ?? []);
        setHistoryLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        chat.setMessages([]);
        setHistoryLoaded(true);
        toast.error("Could not load this conversation.");
      });
    return () => {
      cancelled = true;
    };
    // Mount-only by design: `chat.setMessages` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.messages, chat.status]);

  const busy = chat.status === "submitted" || chat.status === "streaming";
  const loadingHistory = !historyLoaded;

  // The id to write the next question into. The last assistant message already carries
  // it in its metadata from the first streamed chunk, which covers Stop/errors too.
  const lastMessage = chat.messages[chat.messages.length - 1];
  const liveConversationId =
    conversationId ??
    (lastMessage?.role === "assistant" ? (lastMessage.metadata?.conversationId ?? null) : null);

  const submit = (text?: string) => {
    const value = (text ?? input).trim();
    if (!value || busy) return;
    setInput("");
    // Sent per request: a chat that started as "new" keeps writing into the
    // conversation the server created for its first answer.
    chat.sendMessage({ text: value }, { body: { conversationId: liveConversationId } });
  };

  const firstName = session?.user?.name?.split(" ")[0];

  return (
    <section
      className="glass flex-1"
      style={{
        borderRadius: "var(--radius-lg)",
        border: "1px solid var(--border-subtle)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        position: "relative",
        minWidth: 0,
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "var(--space-4) var(--space-6)",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          gap: "var(--space-3)",
        }}
      >
        <div
          style={{
            background: "var(--accent-primary-subtle)",
            padding: "var(--space-2)",
            borderRadius: "var(--radius-md)",
            color: "var(--accent-primary)",
            display: "flex",
          }}
        >
          <Brain style={{ width: 20, height: 20 }} />
        </div>
        <div style={{ flex: 1 }}>
          <h2 className="heading-4" style={{ fontSize: "var(--text-base)", fontWeight: 600 }}>
            Memora Assistant
          </h2>
          <p className="text-secondary" style={{ fontSize: "11px" }}>
            Answers only from approved documents you&apos;re allowed to see · every claim is cited
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileHistory}
            className="hide-desktop btn btn-secondary btn-icon"
            aria-label="Conversation history"
            title="Conversations"
            style={{ width: 32, height: 32, padding: 0 }}
          >
            <History style={{ width: 15, height: 15 }} />
          </button>
          <button
            type="button"
            onClick={onNewChat}
            className="hide-desktop btn btn-secondary btn-icon"
            aria-label="New chat"
            title="New chat"
            style={{ width: 32, height: 32, padding: 0 }}
          >
            <Plus style={{ width: 15, height: 15 }} />
          </button>
          {busy && (
            <Button variant="secondary" className="btn-sm" onClick={() => chat.stop()}>
              <Square style={{ width: 12, height: 12, marginRight: 6 }} />
              Stop
            </Button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: "auto", padding: "var(--space-6)" }} className="flex flex-col gap-6">
        {loadingHistory ? (
          <div style={{ margin: "auto", color: "var(--text-muted)" }} className="flex items-center gap-2">
            <Loader2 className="animate-spin" style={{ width: 18, height: 18 }} />
            <span style={{ fontSize: "var(--text-sm)" }}>Loading conversation…</span>
          </div>
        ) : chat.messages.length === 0 ? (
          <div style={{ margin: "auto", maxWidth: "540px", textAlign: "center", padding: "var(--space-8) 0" }}>
            <div
              style={{
                background: "var(--gradient-primary)",
                color: "white",
                width: "56px",
                height: "56px",
                borderRadius: "50%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto var(--space-6) auto",
                boxShadow: "var(--shadow-glow)",
              }}
            >
              <Sparkles style={{ width: 24, height: 24 }} />
            </div>
            <h3 className="heading-3" style={{ fontSize: "var(--text-xl)", marginBottom: "var(--space-2)" }}>
              {firstName ? `Ask your team's memory, ${firstName}` : "Ask your team's memory"}
            </h3>
            <p className="text-secondary" style={{ fontSize: "var(--text-sm)", marginBottom: "var(--space-8)" }}>
              Answers come from your organization&apos;s indexed documents with citations back to the
              source — not from guesswork.
            </p>
            <div className="grid" style={{ gridTemplateColumns: "1fr", gap: "var(--space-3)" }}>
              {(suggestionData?.suggestions ?? []).map((q) => (
                <button
                  key={q}
                  onClick={() => submit(q)}
                  className="glass btn-ghost"
                  style={{
                    padding: "var(--space-3) var(--space-4)",
                    borderRadius: "var(--radius-md)",
                    textAlign: "left",
                    fontSize: "var(--text-sm)",
                    lineHeight: "var(--leading-snug)",
                    border: "1px solid var(--border-subtle)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "var(--space-2)",
                  }}
                >
                  <span>{q}</span>
                  <ArrowRight style={{ width: 14, height: 14, color: "var(--accent-primary)", flexShrink: 0 }} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          chat.messages.map((message) => {
            const isUser = message.role === "user";
            const sources = (message.metadata?.sources ?? []) as ChatSource[];
            const text = textOfParts(message.parts);
            const isStreaming =
              !isUser && busy && message.id === chat.messages[chat.messages.length - 1]?.id && text === "";

            if (isStreaming) return null; // the typing indicator below covers this state

            return (
              <div
                key={message.id}
                style={{
                  display: "flex",
                  gap: "var(--space-4)",
                  alignSelf: isUser ? "flex-end" : "flex-start",
                  maxWidth: "88%",
                  flexDirection: isUser ? "row-reverse" : "row",
                }}
                className="animate-fade-in"
              >
                {/* Avatar */}
                <div
                  style={{
                    width: "32px",
                    height: "32px",
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    background: isUser ? "var(--bg-tertiary)" : "var(--gradient-primary)",
                    color: isUser ? "var(--text-primary)" : "white",
                    border: isUser ? "1px solid var(--border-subtle)" : "none",
                  }}
                >
                  {isUser ? <User style={{ width: 16, height: 16 }} /> : <Brain style={{ width: 16, height: 16 }} />}
                </div>

                <div className="flex flex-col gap-2" style={{ minWidth: 0 }}>
                  <div
                    className="glass"
                    style={{
                      padding: "var(--space-4) var(--space-5)",
                      borderRadius: "var(--radius-lg)",
                      fontSize: "var(--text-sm)",
                      lineHeight: "var(--leading-relaxed)",
                      background: isUser ? "var(--chat-user-bg)" : "var(--chat-assistant-bg)",
                      border: isUser
                        ? "1px solid var(--border-subtle)"
                        : "1px solid var(--chat-assistant-border)",
                      color: "var(--text-primary)",
                      whiteSpace: isUser ? "pre-wrap" : "normal",
                      overflowWrap: "break-word",
                    }}
                  >
                    {isUser ? (
                      text
                    ) : (
                      <FormattedAnswer
                        text={text}
                        sources={sources}
                        onSelectSource={(source, index) => setActiveSource({ source, index })}
                      />
                    )}
                  </div>

                  {/* Meta line: answer mode + latency + copy */}
                  {!isUser && message.metadata?.answerMode && (
                    <div className="flex items-center justify-between gap-3" style={{ fontSize: "10px", color: "var(--text-muted)", paddingLeft: "var(--space-2)" }}>
                      <span>
                        {message.metadata.answerMode === "gpt-4o" ? "GPT-4o synthesis" : "Extractive answer"}
                        {message.metadata.latencyMs
                          ? ` · ${(message.metadata.latencyMs / 1000).toFixed(1)}s`
                          : ""}
                        {message.metadata.retrievalMs ? ` · retrieval ${message.metadata.retrievalMs} ms` : ""}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(text);
                          setCopiedMessageId(message.id);
                          setTimeout(() => setCopiedMessageId((prev) => (prev === message.id ? null : prev)), 1500);
                        }}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          color: copiedMessageId === message.id ? "var(--accent-success)" : "var(--text-muted)",
                          fontSize: "10px",
                          fontWeight: 600,
                        }}
                        aria-label="Copy answer"
                      >
                        {copiedMessageId === message.id ? (
                          <><Check style={{ width: 11, height: 11 }} /> Copied</>
                        ) : (
                          <><Copy style={{ width: 11, height: 11 }} /> Copy</>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Citation chips */}
                  {!isUser && sources.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px", paddingLeft: "var(--space-2)" }}>
                      <span
                        style={{
                          fontSize: "10px",
                          color: "var(--text-muted)",
                          fontWeight: 600,
                          display: "flex",
                          alignItems: "center",
                          gap: "4px",
                        }}
                      >
                        <BookOpen style={{ width: 10, height: 10 }} /> Sources (click to inspect)
                      </span>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                        {sources.map((source, index) => (
                          <button
                            key={source.chunkId}
                            type="button"
                            onClick={() => setActiveSource({ source, index })}
                            title={`${source.authorName} · ${source.matchType} match · ${(
                              source.similarity * 100
                            ).toFixed(0)}% relevance${source.page ? ` · page ${source.page}` : ""}${
                              source.heading ? ` · ${source.heading}` : ""
                            }`}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "var(--space-1)",
                              padding: "3px 8px",
                              background: "var(--chat-chip-bg)",
                              border: "1px solid var(--border-subtle)",
                              borderRadius: "var(--radius-sm)",
                              fontSize: "10px",
                              color: "var(--text-secondary)",
                              maxWidth: "100%",
                              cursor: "pointer",
                            }}
                          >
                            <b style={{ color: "var(--accent-primary)" }}>[{index + 1}]</b>
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "220px" }}>
                              {source.documentTitle}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {/* Typing indicator */}
        {busy && (() => {
          const last = chat.messages[chat.messages.length - 1];
          const waiting = chat.status === "submitted" || (last?.role === "assistant" && textOfParts(last.parts) === "");
          return waiting ? (
            <div style={{ display: "flex", gap: "var(--space-4)", alignSelf: "flex-start" }}>
              <div
                style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "var(--gradient-primary)",
                  color: "white",
                }}
              >
                <Brain style={{ width: 16, height: 16 }} />
              </div>
              <div
                className="glass"
                style={{
                  padding: "var(--space-4) var(--space-5)",
                  borderRadius: "var(--radius-lg)",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                {[0, 0.3, 0.6].map((delay) => (
                  <div
                    key={delay}
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: "var(--text-secondary)",
                      animation: `typing-dot 1s infinite alternate ${delay}s`,
                    }}
                  />
                ))}
              </div>
            </div>
          ) : null;
        })()}

        {chat.error && (
          <div
            className="badge badge-danger"
            style={{ alignSelf: "center", padding: "var(--space-3) var(--space-4)", fontSize: "var(--text-xs)" }}
          >
            {chat.error.message}
            <button
              onClick={() => chat.clearError()}
              style={{ marginLeft: "var(--space-3)", textDecoration: "underline", fontWeight: 600 }}
            >
              Dismiss
            </button>
          </div>
        )}

        <div ref={chatBottomRef} />
      </div>

      {/* Composer */}
      <div
        style={{
          padding: "var(--space-4) var(--space-6)",
          borderTop: "1px solid var(--border-subtle)",
          background: "var(--chat-composer-bg)",
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex gap-3 items-end"
        >
          <textarea
            className="input"
            placeholder="Ask about a process, policy, or who to contact… (Enter to send, Shift+Enter for a new line)"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
            disabled={busy}
            aria-label="Message"
            style={{ resize: "none", minHeight: "44px", maxHeight: "140px", lineHeight: 1.5 }}
          />
          <Button
            type="submit"
            className="btn-primary"
            disabled={busy || !input.trim()}
            style={{ padding: "0 var(--space-5)", height: "44px" }}
            aria-label="Send message"
          >
            <Send style={{ width: 18, height: 18 }} />
          </Button>
        </form>
        <p style={{ fontSize: "10px", color: "var(--text-muted)", marginTop: "var(--space-2)" }}>
          Signed in as {session?.user?.email} · {session?.user?.role} · {session?.user?.department}
        </p>
      </div>

      {/* Source Provenance Modal */}
      <Modal
        isOpen={activeSource !== null}
        onClose={() => setActiveSource(null)}
        title={activeSource ? `[${activeSource.index + 1}] ${activeSource.source.documentTitle}` : "Source"}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setActiveSource(null)}>
              Close
            </Button>
            <Button
              className="btn-primary"
              onClick={() => {
                setActiveSource(null);
                window.location.href = "/knowledge";
              }}
            >
              <ExternalLink style={{ width: 14, height: 14 }} />
              Open Knowledge Library
            </Button>
          </div>
        }
      >
        {activeSource && (
          <div className="flex flex-col gap-3" style={{ fontSize: "var(--text-sm)" }}>
            <div className="flex gap-2 flex-wrap">
              <Badge variant="primary">{DEPARTMENT_LABELS[activeSource.source.department] ?? activeSource.source.department}</Badge>
              <Badge variant="secondary">{activeSource.source.matchType} match</Badge>
              <Badge variant="success">{(activeSource.source.similarity * 100).toFixed(0)}% relevance</Badge>
              {activeSource.source.page && <Badge variant="secondary">Page {activeSource.source.page}</Badge>}
            </div>
            {activeSource.source.heading && (
              <div style={{ padding: "var(--space-3)", borderRadius: "var(--radius-md)", background: "var(--surface-sunken)", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: "11px", color: "var(--text-muted)", marginBottom: "2px" }}>Section</div>
                <div style={{ fontWeight: 600 }}>{activeSource.source.heading}</div>
              </div>
            )}
            <div style={{ fontSize: "var(--text-xs)", color: "var(--text-secondary)" }}>
              Authored by <strong>{activeSource.source.authorName}</strong> &middot; Chunk #{activeSource.source.chunkIndex + 1} &middot;{" "}
              Uploaded {new Date(activeSource.source.createdAt).toLocaleDateString()}
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}

export default function ChatPage() {
  const toast = useToast();
  const confirm = useConfirm();
  // `pane` decides which ChatPane instance is mounted; `activeId` only drives the
  // sidebar highlight. They are separate on purpose: when a new chat receives its
  // server id the highlight must move, but the pane must NOT remount mid-answer.
  const [pane, setPane] = useState<{ key: string; conversationId: string | null }>({
    key: "new-0",
    conversationId: null,
  });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const { data, loading: loadingList, reload } = useApi<{
    conversations: { id: string; title: string; updatedAt: string }[];
  }>("/api/chat/history");
  const conversations = data?.conversations ?? [];

  const paneCounter = useRef(0);
  const openConversation = (id: string | null) => {
    paneCounter.current += 1;
    setPane({ key: `${id ?? "new"}-${paneCounter.current}`, conversationId: id });
    setActiveId(id);
    setMobileHistoryOpen(false);
  };

  const handleAnswerFinished = useCallback(() => {
    reload();
  }, [reload]);

  const handleDelete = async (id: string, event: React.MouseEvent) => {
    event.stopPropagation();
    const ok = await confirm({
      title: "Delete conversation?",
      message: "The conversation and all of its messages will be permanently removed.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/chat/history?id=${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete");
      if (activeId === id) openConversation(null);
      reload();
      toast.success("Conversation deleted");
    } catch {
      toast.error("Could not delete the conversation.");
    }
  };

  return (
    <div
      style={{
        display: "flex",
        height: "calc(100vh - var(--header-height) - var(--space-12))",
        gap: "var(--space-6)",
        position: "relative",
      }}
    >
      {/* Conversations sidebar */}
      {mobileHistoryOpen && (
        <div
          className="hide-desktop"
          onClick={() => setMobileHistoryOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            background: "var(--bg-overlay)",
            zIndex: 250,
            backdropFilter: "blur(4px)",
          }}
        />
      )}
      <aside
        className={`glass ${mobileHistoryOpen ? "chat-sidebar-mobile-open" : "hide-mobile"}`}
        style={{
          width: "270px",
          borderRadius: "var(--radius-lg)",
          border: "1px solid var(--border-subtle)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          flexShrink: 0,
        }}
      >
        <div style={{ padding: "var(--space-4)", borderBottom: "1px solid var(--border-subtle)", display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
          <Button onClick={() => openConversation(null)} className="btn-primary w-full" style={{ justifyContent: "center" }}>
            <Plus style={{ width: 16, height: 16 }} />
            New chat
          </Button>
          <button
            type="button"
            onClick={() => setMobileHistoryOpen(false)}
            className="hide-desktop btn-ghost btn-icon"
            aria-label="Close conversation list"
            style={{ flexShrink: 0 }}
          >
            <X style={{ width: 16, height: 16 }} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "var(--space-3)" }} className="flex flex-col gap-2">
          {loadingList && conversations.length === 0 ? (
            <>
              <div className="skeleton" style={{ height: "40px" }} />
              <div className="skeleton" style={{ height: "40px", width: "85%" }} />
            </>
          ) : conversations.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                color: "var(--text-muted)",
                fontSize: "var(--text-xs)",
                marginTop: "var(--space-8)",
                padding: "0 var(--space-4)",
              }}
            >
              No conversations yet. Ask your first question to start one.
            </div>
          ) : (
            conversations.map((conversation) => {
              const isActive = activeId === conversation.id;
              return (
                <div
                  key={conversation.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => openConversation(conversation.id)}
                  onKeyDown={(e) => e.key === "Enter" && openConversation(conversation.id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "var(--space-2) var(--space-3)",
                    borderRadius: "var(--radius-md)",
                    fontSize: "var(--text-sm)",
                    color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                    background: isActive ? "var(--accent-primary-subtle)" : "transparent",
                    border: isActive ? "1px solid var(--chat-assistant-border)" : "1px solid transparent",
                    cursor: "pointer",
                  }}
                  className={!isActive ? "btn-ghost" : undefined}
                >
                  <div className="flex items-center gap-2" style={{ overflow: "hidden", minWidth: 0, flex: 1 }}>
                    <MessageSquare
                      style={{
                        width: 14,
                        height: 14,
                        color: isActive ? "var(--accent-primary)" : "var(--text-muted)",
                        flexShrink: 0,
                      }}
                    />
                    <span
                      style={{ overflow: "hidden", minWidth: 0 }}
                      title={`${conversation.title} · ${relativeTime(conversation.updatedAt)}`}
                    >
                      <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {conversation.title}
                      </span>
                      <span style={{ display: "block", fontSize: "9px", color: "var(--text-muted)" }}>
                        {relativeTime(conversation.updatedAt)}
                      </span>
                    </span>
                  </div>
                  <button
                    onClick={(e) => handleDelete(conversation.id, e)}
                    style={{ color: "var(--text-muted)", padding: "2px", borderRadius: "4px", flexShrink: 0 }}
                    className="btn-ghost"
                    aria-label={`Delete conversation: ${conversation.title}`}
                  >
                    <Trash2 style={{ width: 12, height: 12 }} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Chat pane — remounted per conversation so history loads cleanly */}
      <ChatPane
        key={pane.key}
        initialConversationId={pane.conversationId}
        onConversationCreated={setActiveId}
        onAnswerFinished={handleAnswerFinished}
        onOpenMobileHistory={() => setMobileHistoryOpen(true)}
        onNewChat={() => openConversation(null)}
      />

      <style jsx global>{`
        @media (max-width: 768px) {
          .chat-sidebar-mobile-open {
            position: fixed !important;
            top: var(--space-4);
            bottom: var(--space-4);
            left: var(--space-4);
            z-index: 260;
            background: var(--bg-secondary) !important;
            box-shadow: var(--shadow-xl);
          }
        }
        @keyframes typing-dot {
          0% {
            transform: translateY(0px);
            opacity: 0.4;
          }
          100% {
            transform: translateY(-4px);
            opacity: 1;
          }
        }
      `}</style>
    </div>
  );
}
