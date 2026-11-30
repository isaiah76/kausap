import { useState, useEffect, useRef, type ChangeEvent, type CSSProperties, type DragEvent, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  Upload,
  Trash2,
  FileText,
  RotateCcw,
  Pencil,
  ChevronDown,
  Smile,
  Briefcase,
  Coffee,
  Zap,
  AlignLeft,
  AlignJustify,
  Menu as MenuIcon,
  X,
  RefreshCw,
  Globe,
  FileSpreadsheet,
} from "lucide-react";
import { apiFetch } from "../../../lib/api";
import { useAgent, useDocuments } from "../../../lib/queries";
import { queryKeys } from "../../../lib/queryKeys";
import { optimisticUpdate } from "../../../lib/optimistic";
import { useIdempotentMutation } from "../../../hooks/useIdempotentMutation";
import type { AgentProfile, DocumentDetail, DocumentRow } from "../../../types/api";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { useConfirm } from "../../../context/ConfirmContext";
import { LockedOverlay } from "../LockedOverlay";
import { Card, EmptyState, ErrorState, Skeleton, SkeletonGroup, Spinner, CustomSelect } from "../ui";
import { formatBytes, formatDate } from "../../../lib/format";

const DEFAULT_SYSTEM_PROMPT = `You are a helpful, courteous, and accurate customer support assistant for our Facebook page.
- Always base your answers on the provided business documentation.
- If information is missing from the knowledge base, politely inform the customer that you do not have those details available.
- Answer concisely, clearly, and naturally.
- Conclude every thought completely without cutting off mid-sentence.`;

const LANGUAGES = [
  { value: "auto", label: "Auto" },
  { value: "en", label: "English" },
  { value: "fil_en", label: "Taglish (Tagalog + English)" },
  { value: "fil", label: "Tagalog / Filipino" },
  { value: "ceb", label: "Cebuano / Bisaya" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "ja", label: "Japanese" },
  { value: "zh", label: "Chinese (Simplified)" },
  { value: "pt", label: "Portuguese" },
  { value: "ar", label: "Arabic" },
];

const TONES = [
  { value: "friendly", label: "Friendly", icon: Smile },
  { value: "professional", label: "Professional", icon: Briefcase },
  { value: "casual", label: "Casual", icon: Coffee },
  { value: "enthusiastic", label: "Enthusiastic", icon: Zap },
];

const ANSWER_LENGTHS = [
  { value: "concise", label: "Short", icon: AlignLeft },
  { value: "balanced", label: "Medium", icon: AlignJustify },
  { value: "detailed", label: "Detailed", icon: MenuIcon },
];

function ToggleSwitch({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      style={{
        width: "40px",
        height: "24px",
        borderRadius: "999px",
        backgroundColor: checked
          ? "var(--success, #22c55e)"
          : "var(--overlay-md, rgba(255, 255, 255, 0.15))",
        border: "none",
        position: "relative",
        cursor: disabled ? "not-allowed" : "pointer",
        padding: 0,
        transition: "background-color 0.2s ease",
        display: "inline-flex",
        alignItems: "center",
        flexShrink: 0,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <span
        style={{
          width: "18px",
          height: "18px",
          borderRadius: "50%",
          backgroundColor: "#ffffff",
          boxShadow: "0 1px 3px rgba(0, 0, 0, 0.35)",
          transform: checked ? "translateX(19px)" : "translateX(3px)",
          transition: "transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
          display: "block",
        }}
      />
    </button>
  );
}

export function AgentConfigTab() {
  const { isStarter, currentUser } = useAuth();
  const isOwner = currentUser?.role === "OWNER";
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();

  const queryClient = useQueryClient();
  const [activeSubTab, setActiveSubTab] = useState<"profile" | "knowledge">("profile");

  // Profile Form State
  const [agentName, setAgentName] = useState("AI agent");
  const [isEnabled, setIsEnabled] = useState(true);
  const [handoffEnabled, setHandoffEnabled] = useState(true);
  const [instructions, setInstructions] = useState(DEFAULT_SYSTEM_PROMPT);
  const [language, setLanguage] = useState("fil_en");
  const [tone, setTone] = useState("friendly");
  const [answerLength, setAnswerLength] = useState("concise");

  // Focus & expanded states for hiding icons
  const [nameFocused, setNameFocused] = useState(false);
  const [editingInstructions, setEditingInstructions] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const instructionsCardRef = useRef<HTMLDivElement>(null);

  // Knowledge Base State & Drag Drop
  const agentQuery = useAgent({ enabled: !isStarter });
  const documentsQuery = useDocuments({ enabled: !isStarter });
  const documents = documentsQuery.data ?? [];
  const [docError, setDocError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Website / Google Sheet imports
  const [linkKind, setLinkKind] = useState<"url" | "sheet" | null>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkCrawl, setLinkCrawl] = useState(false);

  // Document Editing State
  const [editingDoc, setEditingDoc] = useState<DocumentRow | null>(null);
  const [editFileName, setEditFileName] = useState("");
  const [editContent, setEditContent] = useState("");
  const [loadingDocContent, setLoadingDocContent] = useState(false);

  // Click outside to collapse instructions
  useEffect(() => {
    if (!editingInstructions) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        instructionsCardRef.current &&
        !instructionsCardRef.current.contains(e.target as Node)
      ) {
        setEditingInstructions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [editingInstructions]);

  // Fill the form once from the server. Later refetches must not overwrite unsaved edits.
  const hydrated = useRef(false);
  useEffect(() => {
    const data = agentQuery.data;
    if (!data || hydrated.current) return;
    hydrated.current = true;
    setAgentName(data.name || "AI agent");
    setIsEnabled(data.isEnabled ?? true);
    setHandoffEnabled(data.handoffEnabled ?? true);
    setInstructions(data.instructions?.trim() || DEFAULT_SYSTEM_PROMPT);
    setLanguage(data.language || "fil_en");
    setTone(data.tone || "friendly");
    setAnswerLength(data.answerLength || "concise");
  }, [agentQuery.data]);

  const invalidateDocuments = () => queryClient.invalidateQueries({ queryKey: queryKeys.documents });

  const handleResetPrompt = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    setInstructions(DEFAULT_SYSTEM_PROMPT);
    toast.info("Prompt reset to default instructions.");
  };

  const saveProfile = useMutation({
    mutationFn: () =>
      apiFetch<AgentProfile>("/workspace/agent", {
        method: "PUT",
        body: JSON.stringify({
          name: agentName,
          isEnabled,
          handoffEnabled,
          instructions,
          language,
          tone,
          answerLength,
        }),
      }),
    onSuccess: (saved) => {
      // The checklist reads this query, so it updates immediately.
      queryClient.setQueryData(queryKeys.agent, saved);
      toast.success("AI Agent configuration saved.");
      setEditingInstructions(false);
    },
    onError: (err) => toast.error(`Could not save configuration: ${err.message}`),
  });
  const savingProfile = saveProfile.isPending;

  const handleSaveProfile = (e?: FormEvent) => {
    e?.preventDefault();
    saveProfile.mutate();
  };

  const upload = useIdempotentMutation({
    mutationFn: (file: File, idempotencyKey) => {
      const formData = new FormData();
      formData.append("file", file);
      return apiFetch("/documents/upload", { method: "POST", body: formData, idempotencyKey });
    },
    onSuccess: async (_data, file) => {
      await invalidateDocuments();
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast.success(`"${file.name}" uploaded and indexed.`);
    },
    onError: (err) => setDocError(err.message),
  });
  const uploading = upload.isPending;

  const handleProcessFile = (file?: File | null) => {
    if (!file) return;

    if (!file.name.match(/\.(txt|md|csv|docx|pdf|png|jpe?g|webp)$/i)) {
      setDocError(
        "Supported files: .txt, .md, .csv, .docx, .pdf, and images (.png, .jpg, .webp).",
      );
      return;
    }

    setDocError("");
    upload.mutate(file);
  };

  const importLink = useIdempotentMutation({
    mutationFn: (input: { kind: "url" | "sheet"; url: string; crawl: boolean }, idempotencyKey) =>
      apiFetch(input.kind === "url" ? "/documents/url" : "/documents/sheet", {
        method: "POST",
        body: JSON.stringify({ url: input.url, crawl: input.kind === "url" && input.crawl }),
        idempotencyKey,
      }),
    onSuccess: async (_data, input) => {
      await invalidateDocuments();
      toast.success(input.kind === "url" ? "Website imported and indexed." : "Sheet imported and indexed.");
      setLinkKind(null);
      setLinkUrl("");
      setLinkCrawl(false);
    },
    onError: (err) => setDocError(err.message),
  });
  const importing = importLink.isPending;

  const handleImportLink = (e: FormEvent) => {
    e.preventDefault();
    if (!linkUrl.trim() || !linkKind) return;
    setDocError("");
    importLink.mutate({ kind: linkKind, url: linkUrl.trim(), crawl: linkCrawl });
  };

  const resync = useIdempotentMutation({
    mutationFn: (doc: DocumentRow, idempotencyKey) =>
      apiFetch(`/documents/${doc.id}/resync`, { method: "POST", idempotencyKey }),
    onSuccess: async (_data, doc) => {
      await invalidateDocuments();
      toast.success(`"${doc.fileName}" re-synced.`);
    },
    onError: (err) => setDocError(err.message),
  });
  const resyncingId = resync.isPending ? resync.variables?.id : null;

  const handleResync = (doc: DocumentRow) => {
    setDocError("");
    resync.mutate(doc);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleProcessFile(file);
  };

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploading && !isStarter) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (uploading || isStarter) return;

    const file = e.dataTransfer.files?.[0];
    if (file) handleProcessFile(file);
  };

  const handleOpenEditDoc = async (doc: DocumentRow) => {
    setEditingDoc(doc);
    setEditFileName(doc.fileName);
    setEditContent("");
    setLoadingDocContent(true);

    try {
      const data = await apiFetch<DocumentDetail & { chunks?: { content: string }[] }>(`/documents/${doc.id}`);
      if (data.content) {
        setEditContent(data.content);
      } else if (Array.isArray(data.chunks)) {
        setEditContent(data.chunks.map((c) => c.content).join("\n\n"));
      }
    } catch (err) {
      toast.error((err as Error).message || "Failed to load document content.");
    } finally {
      setLoadingDocContent(false);
    }
  };

  const saveDoc = useMutation({
    mutationFn: (doc: DocumentRow) =>
      apiFetch(`/documents/${doc.id}`, {
        method: "PUT",
        body: JSON.stringify({ fileName: editFileName.trim() || doc.fileName, content: editContent }),
      }),
    onSuccess: async () => {
      toast.success(`"${editFileName}" updated successfully.`);
      setEditingDoc(null);
      await invalidateDocuments();
    },
    onError: (err) => toast.error(err.message || "Failed to update document."),
  });
  const savingDoc = saveDoc.isPending;

  const handleSaveDocEdit = (e: FormEvent) => {
    e.preventDefault();
    if (editingDoc) saveDoc.mutate(editingDoc);
  };

  // The row disappears at once; it comes back with an error toast if the server refuses.
  const removeDoc = useMutation({
    mutationFn: (doc: DocumentRow) => apiFetch(`/documents/${doc.id}`, { method: "DELETE" }),
    ...optimisticUpdate<DocumentRow[], DocumentRow>(queryClient, queryKeys.documents, (old, doc) =>
      old?.filter((d) => d.id !== doc.id),
    ),
    onSuccess: (_data, doc) => toast.success(`Removed "${doc.fileName}".`),
  });

  const handleDeleteDoc = async (doc: DocumentRow) => {
    const ok = await confirm({
      title: `Remove "${doc.fileName}"?`,
      description:
        "The AI will no longer use this file when answering customers.",
      confirmLabel: "Remove file",
      danger: true,
    });
    if (!ok) return;
    removeDoc.mutate(doc, { onError: (err) => toast.error((err as Error).message) });
  };

  const currentToneObj = TONES.find((t) => t.value === tone) || TONES[0];
  const currentLengthObj =
    ANSWER_LENGTHS.find((l) => l.value === answerLength) || ANSWER_LENGTHS[0];
  const ToneIcon = currentToneObj.icon;
  const LengthIcon = currentLengthObj.icon;

  const cardStyle: CSSProperties = {
    background: "var(--overlay-xs)",
    border: "1px solid var(--line)",
    borderRadius: "12px",
    padding: "1rem 1.15rem",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    position: "relative",
    transition: "border-color 0.15s ease, background 0.15s ease",
  };

  const labelStyle: CSSProperties = {
    color: "var(--muted)",
    fontSize: "0.78rem",
    fontWeight: 500,
    marginBottom: "0.35rem",
    letterSpacing: "-0.01em",
  };

  const valueStyle: CSSProperties = {
    color: "var(--fg)",
    fontSize: "0.94rem",
    fontWeight: 600,
    display: "flex",
    alignItems: "center",
    gap: "0.55rem",
    margin: 0,
  };

  return (
    <div className={`dash-locked-container ${isStarter ? "is-locked" : ""}`}>
      {isStarter && (
        <LockedOverlay
          title="AI Agent configuration is locked"
          description="Customize your Facebook AI agent persona, behavior, prompt instructions, and upload knowledge base files on the Pro plan."
          onUpgrade={() => navigate({ to: "/dashboard/settings" })}
        />
      )}

      <div className={`dash-view ${isStarter ? "dash-blurred" : ""}`}>
        <Card>
          {/* Sub-tab Navigation (Enclosed inside the card header) */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              paddingBottom: "1.25rem",
              marginBottom: "1.5rem",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <button
              type="button"
              className={`btn btn-sm ${activeSubTab === "profile" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setActiveSubTab("profile")}
            >
              Agent Profile
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeSubTab === "knowledge" ? "btn-primary" : "btn-ghost"}`}
              onClick={() => setActiveSubTab("knowledge")}
            >
              Knowledge ({documents.length})
            </button>
          </div>

          {/* Profile Tab */}
          {activeSubTab === "profile" && !isStarter && agentQuery.isPending && (
            <SkeletonGroup label="Loading agent settings">
              <div className="dash-skeleton-row">
                <Skeleton height={64} style={{ flex: 1 }} />
                <Skeleton height={64} style={{ flex: 1 }} />
                <Skeleton height={64} style={{ flex: 1 }} />
              </div>
              <Skeleton height={110} />
              <div className="dash-skeleton-row">
                <Skeleton height={64} style={{ flex: 1 }} />
                <Skeleton height={64} style={{ flex: 1 }} />
                <Skeleton height={64} style={{ flex: 1 }} />
              </div>
            </SkeletonGroup>
          )}
          {activeSubTab === "profile" && !isStarter && agentQuery.isError && (
            <ErrorState
              title="Could not load agent settings"
              error={agentQuery.error}
              onRetry={() => agentQuery.refetch()}
            />
          )}
          {activeSubTab === "profile" && (isStarter || agentQuery.isSuccess) && (
            <form
              onSubmit={handleSaveProfile}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "1rem",
              }}
            >
              {/* Row 1: Name & Status */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                  gap: "0.85rem",
                }}
              >
                {/* Name Card */}
                <div
                  style={{
                    ...cardStyle,
                    cursor: "text",
                  }}
                  onClick={() => nameInputRef.current?.focus()}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <div
                      style={{ flex: 1, minWidth: 0, paddingRight: "0.5rem" }}
                    >
                      <span style={labelStyle}>Agent Name</span>
                      <input
                        ref={nameInputRef}
                        type="text"
                        value={agentName}
                        onFocus={() => setNameFocused(true)}
                        onBlur={() => setNameFocused(false)}
                        onChange={(e) => setAgentName(e.target.value)}
                        placeholder="AI agent"
                        disabled={isStarter}
                        style={{
                          ...valueStyle,
                          width: "100%",
                          background: "transparent",
                          border: "none",
                          outline: "none",
                          padding: 0,
                          fontFamily: "inherit",
                        }}
                      />
                    </div>
                    {!nameFocused && (
                      <Pencil
                        size={15}
                        style={{ color: "var(--muted-2)", flexShrink: 0 }}
                      />
                    )}
                  </div>
                </div>

                {/* Status Card */}
                <div style={cardStyle}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <div>
                      <span style={labelStyle}>Status</span>
                      <div style={valueStyle}>
                        {isEnabled ? "Accepting chats" : "Paused"}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={isEnabled}
                      onChange={setIsEnabled}
                      disabled={isStarter}
                    />
                  </div>
                </div>

                {/* Human handoff Card */}
                <div style={cardStyle}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <div>
                      <span style={labelStyle}>Human handoff</span>
                      <div style={valueStyle}>
                        {handoffEnabled
                          ? "Offers a person when asked"
                          : "Always keeps answering"}
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={handoffEnabled}
                      onChange={setHandoffEnabled}
                      disabled={isStarter}
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: Instructions */}
              <div style={cardStyle} ref={instructionsCardRef}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    cursor: "pointer",
                  }}
                  onClick={() =>
                    !isStarter && setEditingInstructions((prev) => !prev)
                  }
                >
                  <div
                    style={{ flex: 1, minWidth: 0, paddingRight: "0.85rem" }}
                  >
                    <span style={labelStyle}>System Instructions</span>
                    {!editingInstructions ? (
                      <div
                        style={{
                          ...valueStyle,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          display: "block",
                          fontWeight: 500,
                        }}
                      >
                        {instructions ||
                          "You are a calm, welcoming support specialist who..."}
                      </div>
                    ) : null}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.6rem",
                    }}
                  >
                    {editingInstructions ? (
                      <button
                        type="button"
                        onClick={handleResetPrompt}
                        style={{
                          background: "none",
                          border: "none",
                          color: "var(--brand)",
                          fontSize: "0.78rem",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: "0.3rem",
                          padding: 0,
                        }}
                      >
                        <RotateCcw size={13} /> Reset to default
                      </button>
                    ) : (
                      <Pencil
                        size={15}
                        style={{ color: "var(--muted-2)", flexShrink: 0 }}
                      />
                    )}
                  </div>
                </div>

                {editingInstructions && (
                  <div style={{ marginTop: "0.85rem" }}>
                    <textarea
                      rows={6}
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder="Enter instructions for how the AI agent should reply..."
                      disabled={isStarter}
                      style={{
                        width: "100%",
                        background: "var(--surface)",
                        border: "1px solid var(--line)",
                        borderRadius: "10px",
                        color: "var(--fg)",
                        padding: "0.75rem 0.85rem",
                        fontSize: "0.88rem",
                        fontFamily: "var(--sans)",
                        resize: "vertical",
                        outline: "none",
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Row 3: Language */}
              <div style={{ ...cardStyle }}>
                <span style={labelStyle}>Language</span>
                <CustomSelect
                  value={language}
                  onChange={setLanguage}
                  disabled={isStarter}
                  fullWidth
                  options={LANGUAGES}
                />
              </div>

              {/* Row 4: Tone of Voice & Answer Length */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                  gap: "0.85rem",
                }}
              >
                {/* Tone Card */}
                <div style={{ ...cardStyle }}>
                  <span style={labelStyle}>Tone of voice</span>
                  <CustomSelect
                    value={tone}
                    onChange={setTone}
                    disabled={isStarter}
                    fullWidth
                    options={TONES.map((t) => ({
                      value: t.value,
                      label: t.label,
                      icon: t.icon,
                    }))}
                  />
                </div>

                {/* Answer Length Card */}
                <div style={{ ...cardStyle }}>
                  <span style={labelStyle}>Answer length</span>
                  <CustomSelect
                    value={answerLength}
                    onChange={setAnswerLength}
                    disabled={isStarter}
                    fullWidth
                    options={ANSWER_LENGTHS.map((len) => ({
                      value: len.value,
                      label: len.label,
                      icon: len.icon,
                    }))}
                  />
                </div>
              </div>

              {/* Save Button */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  marginTop: "0.5rem",
                  paddingTop: "0.75rem",
                  borderTop: "1px solid var(--line)",
                }}
              >
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={savingProfile || isStarter || !isOwner}
                  title={isOwner ? undefined : "Only the workspace owner can change the agent."}
                >
                  {savingProfile && <Spinner size={14} />}
                  {savingProfile ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>
          )}

          {/* Knowledge Base Tab */}
          {activeSubTab === "knowledge" && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "1.5rem",
              }}
            >
              {/* Drag & Drop Upload Container */}
              <div className="dash-upload-box" style={{ marginBottom: 0 }}>
                <div
                  className="dash-file-dropzone"
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() =>
                    !uploading && !isStarter && fileInputRef.current?.click()
                  }
                  style={{
                    padding: "3.5rem 2rem",
                    borderRadius: "14px",
                    border: `2px dashed ${
                      isDragging
                        ? "var(--brand, #c084fc)"
                        : "var(--line-strong)"
                    }`,
                    background: isDragging
                      ? "var(--overlay-md)"
                      : "var(--overlay-xs)",
                    cursor: isStarter || uploading ? "not-allowed" : "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.85rem",
                    textAlign: "center",
                    transition: "all 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
                  }}
                >
                  <div
                    style={{
                      width: "48px",
                      height: "48px",
                      borderRadius: "50%",
                      background: "var(--overlay-md)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: isDragging ? "var(--brand)" : "var(--fg)",
                      transition: "color 0.2s ease",
                    }}
                  >
                    {uploading ? <Spinner size={24} /> : <Upload size={22} />}
                  </div>

                  <div>
                    <div
                      style={{
                        fontSize: "1rem",
                        fontWeight: 600,
                        color: "var(--fg)",
                        marginBottom: "0.25rem",
                      }}
                    >
                      {uploading
                        ? "Indexing and generating embeddings..."
                        : isDragging
                          ? "Drop file to upload immediately"
                          : "Click to upload or drag & drop files here"}
                    </div>
                    <div style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
                      Text, Markdown, CSV, Word (.docx), PDF, or a photo of a menu or price list (up to 10MB)
                    </div>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md,.csv,.docx,.pdf,.png,.jpg,.jpeg,.webp"
                    onChange={handleFileInputChange}
                    disabled={uploading || isStarter}
                    style={{ display: "none" }}
                  />
                </div>
                <div style={{ display: "flex", gap: "0.6rem", marginTop: "0.85rem", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={importing || isStarter}
                    onClick={() => setLinkKind(linkKind === "url" ? null : "url")}
                  >
                    <Globe size={15} /> Add website
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={importing || isStarter}
                    onClick={() => setLinkKind(linkKind === "sheet" ? null : "sheet")}
                  >
                    <FileSpreadsheet size={15} /> Add Google Sheet
                  </button>
                </div>

                {linkKind && (
                  <form
                    onSubmit={handleImportLink}
                    style={{ display: "flex", flexDirection: "column", gap: "0.6rem", marginTop: "0.75rem" }}
                  >
                    <input
                      type="url"
                      className="dash-field-textarea"
                      style={{ height: "42px", padding: "0.5rem 0.85rem" }}
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder={
                        linkKind === "url"
                          ? "https://yourshop.com/menu"
                          : "https://docs.google.com/spreadsheets/d/..."
                      }
                      required
                    />
                    <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                      {linkKind === "sheet"
                        ? 'Share the sheet as "Anyone with the link can view". Each row becomes searchable knowledge.'
                        : "Imports the page text. Re-sync later to pick up changes."}
                    </div>
                    {linkKind === "url" && (
                      <label style={{ display: "flex", gap: "0.5rem", alignItems: "center", fontSize: "0.85rem", color: "var(--fg)" }}>
                        <input
                          type="checkbox"
                          checked={linkCrawl}
                          onChange={(e) => setLinkCrawl(e.target.checked)}
                        />
                        Also read pages this page links to on the same site (up to 15)
                      </label>
                    )}
                    <div>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={importing}>
                        {importing ? <Spinner size={14} /> : null}
                        {importing ? "Importing..." : "Import"}
                      </button>
                    </div>
                  </form>
                )}
                {docError && <div className="dash-error-msg">{docError}</div>}
              </div>

              {/* Table Container Wrapper */}
              <div
                style={{
                  border: "1px solid var(--line)",
                  borderRadius: "12px",
                  overflow: "hidden",
                  background: "var(--overlay-xs)",
                }}
              >
                {documentsQuery.isPending && !isStarter ? (
                  <SkeletonGroup label="Loading documents" className="dash-skeleton-stack dash-skeleton-pad">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="dash-skeleton-row">
                        <Skeleton width="35%" height={14} />
                        <Skeleton width="12%" height={14} />
                        <Skeleton width="18%" height={14} />
                      </div>
                    ))}
                  </SkeletonGroup>
                ) : documentsQuery.isError && !isStarter ? (
                  <ErrorState
                    title="Could not load documents"
                    error={documentsQuery.error}
                    onRetry={() => documentsQuery.refetch()}
                  />
                ) : documents.length === 0 ? (
                  <EmptyState
                    icon={FileText}
                    title="No knowledge yet"
                    description={
                      isStarter
                        ? "Upgrade to Pro to add business knowledge files."
                        : "Upload a file, add a website, or link a Google Sheet so the AI can answer from it."
                    }
                  />
                ) : (
                  <table className="dash-table" style={{ margin: 0 }}>
                    <thead>
                      <tr>
                        <th>File name</th>
                        <th>Size</th>
                        <th>Uploaded</th>
                        <th className="dash-table-action-col">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {documents.map((doc) => (
                        <tr key={doc.id}>
                          <td className="dash-table-title">
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              {doc.sourceType === "URL" && <Globe size={14} />}
                              {doc.sourceType === "SHEET" && <FileSpreadsheet size={14} />}
                              {doc.fileName}
                            </span>
                          </td>
                          <td>{formatBytes(doc.fileSize)}</td>
                          <td>
                            {doc.lastSyncedAt
                              ? `Synced ${formatDate(doc.lastSyncedAt)}`
                              : formatDate(doc.createdAt)}
                          </td>
                          <td className="dash-table-action-col">
                            <div
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "0.35rem",
                              }}
                            >
                              {doc.sourceType && doc.sourceType !== "FILE" && (
                                <button
                                  type="button"
                                  className="dash-icon-btn"
                                  onClick={() => handleResync(doc)}
                                  disabled={resyncingId === doc.id}
                                  aria-label={`Re-sync ${doc.fileName}`}
                                  title="Fetch the latest version"
                                >
                                  {resyncingId === doc.id ? <Spinner size={15} /> : <RefreshCw size={15} />}
                                </button>
                              )}
                              <button
                                type="button"
                                className="dash-icon-btn"
                                onClick={() => handleOpenEditDoc(doc)}
                                aria-label={`Edit ${doc.fileName}`}
                                title="Edit document"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                className="dash-icon-btn delete"
                                onClick={() => handleDeleteDoc(doc)}
                                aria-label={`Remove ${doc.fileName}`}
                                title="Delete document"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </Card>

        {/* Document Edit Modal */}
        {editingDoc && (
          <div
            className="dash-modal-backdrop"
            onClick={() => !savingDoc && setEditingDoc(null)}
          >
            <div
              className="dash-modal"
              style={{
                maxWidth: "680px",
                width: "100%",
                padding: "1.75rem",
                display: "flex",
                flexDirection: "column",
                gap: "1.25rem",
              }}
              role="dialog"
              aria-label="Edit Knowledge Document"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <h3
                  style={{ margin: 0, fontSize: "1.15rem", color: "var(--fg)" }}
                >
                  Edit Knowledge File
                </h3>
                <button
                  type="button"
                  className="dash-icon-btn"
                  onClick={() => !savingDoc && setEditingDoc(null)}
                  aria-label="Close modal"
                >
                  <X size={18} />
                </button>
              </div>

              {editingDoc.sourceType && editingDoc.sourceType !== "FILE" && (
                <div style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
                  This content was imported from a link. Re-syncing replaces any edits made here.
                </div>
              )}

              {loadingDocContent ? (
                <div
                  className="dash-loading-row"
                  style={{ padding: "3rem 0", color: "var(--muted)" }}
                >
                  <Spinner size={18} /> Loading document contents...
                </div>
              ) : (
                <form
                  onSubmit={handleSaveDocEdit}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "1rem",
                  }}
                >
                  <div className="dash-field" style={{ marginTop: 0 }}>
                    <label className="dash-field-label">File Name</label>
                    <input
                      type="text"
                      className="dash-field-textarea"
                      style={{ height: "40px", padding: "0.5rem 0.75rem" }}
                      value={editFileName}
                      onChange={(e) => setEditFileName(e.target.value)}
                      placeholder="e.g. store-info.txt"
                      required
                    />
                  </div>

                  <div className="dash-field" style={{ marginTop: 0 }}>
                    <label className="dash-field-label">
                      Document Content (Text / Markdown)
                    </label>
                    <textarea
                      className="dash-field-textarea"
                      rows={12}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      placeholder="Paste or edit the document content here..."
                      style={{
                        fontFamily: "var(--sans)",
                        fontSize: "0.85rem",
                        lineHeight: 1.5,
                        resize: "vertical",
                      }}
                      required
                    />
                  </div>

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      gap: "0.65rem",
                      marginTop: "0.5rem",
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setEditingDoc(null)}
                      disabled={savingDoc}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={savingDoc || !editContent.trim()}
                    >
                      {savingDoc && <Spinner size={14} />}
                      {savingDoc ? "Saving..." : "Save"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
