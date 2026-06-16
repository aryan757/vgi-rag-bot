"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

interface KnowledgeBase {
  id: string;
  name: string;
  docCount: number;
  createdAt: string;
}

interface DocumentRow {
  id: string;
  filename: string;
  fileType: string;
  chunkCount: number;
  status: string;
  uploadedAt: string;
}

interface UsageStats {
  plan: "free" | "pro";
  kbCount: number;
  kbLimit: number | null;
  docLimitPerKb: number | null;
  questionsToday: number;
  questionLimit: number | null;
}

const COMPANY_NAME = process.env.NEXT_PUBLIC_COMPANY_NAME || "Knowledge Base";
const ACCEPTED = ".pdf,.docx,.txt,.csv,.png,.jpg,.jpeg";

export default function DashboardPage() {
  const router = useRouter();
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [activeKbId, setActiveKbId] = useState<string | null>(null);
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [usage, setUsage] = useState<UsageStats | null>(null);
  const [newKbName, setNewKbName] = useState("");
  const [uploading, setUploading] = useState<Record<string, number>>({});
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchKbsAndUsage = useCallback(async () => {
    const [kbRes, usageRes] = await Promise.all([
      fetch("/api/kb"),
      fetch("/api/usage"),
    ]);
    if (kbRes.ok) {
      const data: KnowledgeBase[] = await kbRes.json();
      setKbs(data);
      setActiveKbId((cur) => cur ?? (data[0]?.id ?? null));
    }
    if (usageRes.ok) {
      setUsage(await usageRes.json());
    }
  }, []);

  const fetchDocs = useCallback(async (kbId: string) => {
    const res = await fetch(`/api/documents?kbId=${kbId}`);
    setDocs(res.ok ? await res.json() : []);
  }, []);

  useEffect(() => {
    fetchKbsAndUsage();
    const params = new URLSearchParams(window.location.search);
    if (params.get("upgraded") === "true") {
      // biome-ignore lint/suspicious/noAlert: simple post-checkout confirmation
      alert("Welcome to Pro! Your account has been upgraded.");
      router.replace("/dashboard");
    }
  }, [fetchKbsAndUsage, router]);

  useEffect(() => {
    if (activeKbId) {
      fetchDocs(activeKbId);
    } else {
      setDocs([]);
    }
  }, [activeKbId, fetchDocs]);

  async function handleCreateKb() {
    const name = newKbName.trim();
    if (!name) {
      return;
    }
    const res = await fetch("/api/kb", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      // biome-ignore lint/suspicious/noAlert: surface KB quota error
      alert(data.error || "Could not create knowledge base");
      return;
    }
    setNewKbName("");
    setActiveKbId(data.id);
    fetchKbsAndUsage();
  }

  async function handleDeleteKb(kbId: string, name: string) {
    // biome-ignore lint/suspicious/noAlert: confirm destructive delete
    if (
      !confirm(`Delete knowledge base "${name}" and all its documents? This cannot be undone.`)
    ) {
      return;
    }
    await fetch(`/api/kb/${kbId}`, { method: "DELETE" });
    setActiveKbId((cur) => (cur === kbId ? null : cur));
    fetchKbsAndUsage();
  }

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      if (!activeKbId) {
        return;
      }
      const fileArray = Array.from(files);
      for (const file of fileArray) {
        setUploading((u) => ({ ...u, [file.name]: 0 }));
        const form = new FormData();
        form.append("file", file);
        form.append("kbId", activeKbId);

        const res = await fetch("/api/ingest", { method: "POST", body: form });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
          // biome-ignore lint/suspicious/noAlert: surface quota / processing errors
          alert(data.error || "Upload failed");
        }
        setUploading((u) => {
          const next = { ...u };
          delete next[file.name];
          return next;
        });
      }
      fetchDocs(activeKbId);
      fetchKbsAndUsage();
    },
    [activeKbId, fetchDocs, fetchKbsAndUsage]
  );

  async function handleDeleteDoc(docId: string, filename: string) {
    // biome-ignore lint/suspicious/noAlert: confirm destructive delete
    if (!confirm(`Delete "${filename}"? This cannot be undone.`)) {
      return;
    }
    await fetch(`/api/documents/${docId}/delete`, { method: "DELETE" });
    if (activeKbId) {
      fetchDocs(activeKbId);
    }
    fetchKbsAndUsage();
  }

  async function handleUpgrade() {
    const res = await fetch("/api/stripe/checkout", { method: "POST" });
    const { url, error } = await res.json();
    if (url) {
      window.location.href = url;
    } else if (error) {
      // biome-ignore lint/suspicious/noAlert: surface checkout error
      alert(error);
    }
  }

  async function handleManageBilling() {
    const res = await fetch("/api/stripe/portal", { method: "POST" });
    const { url, error } = await res.json();
    if (url) {
      window.location.href = url;
    } else if (error) {
      // biome-ignore lint/suspicious/noAlert: surface billing error
      alert(error);
    }
  }

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (e.dataTransfer.files.length > 0) {
        handleFiles(e.dataTransfer.files);
      }
    },
    [handleFiles]
  );

  const activeKb = kbs.find((k) => k.id === activeKbId);
  const canCreateKb =
    usage?.kbLimit == null || (usage?.kbCount ?? 0) < usage.kbLimit;
  const docLimitReached =
    usage?.docLimitPerKb != null &&
    (activeKb?.docCount ?? 0) >= usage.docLimitPerKb;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      {/* Header */}
      <div className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Image
            alt={COMPANY_NAME}
            className="object-contain"
            height={34}
            priority
            src="/logo/company-logo.png"
            width={120}
          />
          <span
            className={`rounded-full px-2 py-1 font-medium text-xs ${
              usage?.plan === "pro"
                ? "bg-purple-100 text-purple-800"
                : "bg-gray-100 text-gray-600"
            }`}
          >
            {usage?.plan === "pro" ? "Pro" : "Free"}
          </span>
        </div>
        <div className="flex gap-2">
          {usage?.plan === "pro" ? (
            <button
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-gray-500 text-sm hover:text-gray-700"
              onClick={handleManageBilling}
              type="button"
            >
              Manage billing
            </button>
          ) : (
            <button
              className="rounded-lg bg-purple-600 px-4 py-1.5 text-sm text-white hover:bg-purple-700"
              onClick={handleUpgrade}
              type="button"
            >
              Upgrade to Pro
            </button>
          )}
          <button
            className="rounded-lg bg-black px-4 py-1.5 text-sm text-white hover:bg-gray-800"
            onClick={() => router.push("/")}
            type="button"
          >
            Open chat
          </button>
        </div>
      </div>

      {/* Usage meters */}
      {usage && (
        <div className="mb-8 grid grid-cols-2 gap-4">
          <div className="rounded-xl border border-gray-200 p-4">
            <div className="mb-1 text-gray-500 text-sm">Knowledge bases</div>
            <div className="font-semibold text-2xl">{usage.kbCount}</div>
            <div className="text-gray-400 text-sm">
              {usage.kbLimit
                ? `of ${usage.kbLimit} on Free plan`
                : "Unlimited (Pro)"}
            </div>
          </div>
          <div className="rounded-xl border border-gray-200 p-4">
            <div className="mb-1 text-gray-500 text-sm">Questions today</div>
            <div className="font-semibold text-2xl">{usage.questionsToday}</div>
            <div className="text-gray-400 text-sm">
              {usage.questionLimit
                ? `of ${usage.questionLimit} on Free plan`
                : "Unlimited (Pro)"}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 md:grid-cols-[260px_1fr]">
        {/* KB list / create */}
        <div>
          <div className="mb-3 font-medium text-gray-700 text-sm">
            Your knowledge bases
          </div>
          <div className="mb-3 space-y-1.5">
            {kbs.length === 0 && (
              <div className="text-gray-400 text-sm">None yet — create one.</div>
            )}
            {kbs.map((kb) => (
              <div
                className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                  kb.id === activeKbId
                    ? "border-purple-300 bg-purple-50"
                    : "border-gray-200 hover:bg-gray-50"
                }`}
                key={kb.id}
              >
                <button
                  className="flex-1 text-left"
                  onClick={() => setActiveKbId(kb.id)}
                  type="button"
                >
                  <div className="font-medium text-gray-800 text-sm">
                    {kb.name}
                  </div>
                  <div className="text-gray-400 text-xs">
                    {kb.docCount} {kb.docCount === 1 ? "doc" : "docs"}
                  </div>
                </button>
                <button
                  className="rounded px-1.5 py-0.5 text-red-400 text-xs hover:bg-red-50 hover:text-red-600"
                  onClick={() => handleDeleteKb(kb.id, kb.name)}
                  type="button"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>

          {canCreateKb ? (
            <div className="flex gap-1.5">
              <input
                className="min-w-0 flex-1 rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm"
                onChange={(e) => setNewKbName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    handleCreateKb();
                  }
                }}
                placeholder="New KB name"
                value={newKbName}
              />
              <button
                className="rounded-lg bg-black px-3 py-1.5 text-sm text-white hover:bg-gray-800"
                onClick={handleCreateKb}
                type="button"
              >
                Add
              </button>
            </div>
          ) : (
            <div className="rounded-lg bg-gray-50 px-3 py-2 text-gray-500 text-xs">
              Free plan limit reached. Upgrade to Pro for unlimited knowledge
              bases.
            </div>
          )}
        </div>

        {/* Active KB documents + upload */}
        <div>
          {activeKb ? (
            <>
              <div className="mb-3 flex items-center justify-between">
                <div className="font-medium text-gray-700 text-sm">
                  {activeKb.name}
                </div>
                {usage?.docLimitPerKb && (
                  <div className="text-gray-400 text-xs">
                    {activeKb.docCount} / {usage.docLimitPerKb} docs
                  </div>
                )}
              </div>

              {/* Upload zone */}
              <div
                className={`mb-4 w-full rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
                  docLimitReached
                    ? "cursor-not-allowed border-gray-200 opacity-50"
                    : isDragging
                      ? "cursor-pointer border-purple-400 bg-purple-50"
                      : "cursor-pointer border-gray-200 hover:border-gray-300"
                }`}
                onClick={() => {
                  if (!docLimitReached) {
                    fileInputRef.current?.click();
                  }
                }}
                onDragLeave={() => setIsDragging(false)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!docLimitReached) {
                    setIsDragging(true);
                  }
                }}
                onDrop={onDrop}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !docLimitReached) {
                    fileInputRef.current?.click();
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <div className="mb-2 text-3xl">📄</div>
                <div className="mb-1 font-medium text-gray-700 text-sm">
                  {docLimitReached
                    ? "Document limit reached for this KB"
                    : "Drag and drop files here"}
                </div>
                <div className="mb-3 text-gray-400 text-xs">
                  PDF, DOCX, TXT, CSV, PNG, JPG supported
                </div>
                {!docLimitReached && (
                  <span className="inline-block rounded-lg bg-gray-900 px-4 py-2 text-sm text-white hover:bg-gray-700">
                    Choose files
                  </span>
                )}
                <input
                  accept={ACCEPTED}
                  className="hidden"
                  multiple
                  onChange={(e) => {
                    if (e.target.files) {
                      handleFiles(e.target.files);
                    }
                    e.target.value = "";
                  }}
                  ref={fileInputRef}
                  type="file"
                />
              </div>

              {/* Uploading indicators */}
              {Object.keys(uploading).map((name) => (
                <div
                  className="mb-2 flex items-center gap-3 rounded-lg bg-blue-50 px-4 py-2 text-sm"
                  key={name}
                >
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
                  <span className="text-blue-700">Processing {name}...</span>
                </div>
              ))}

              {/* Documents */}
              <div className="space-y-2">
                {docs.length === 0 && Object.keys(uploading).length === 0 && (
                  <div className="py-10 text-center text-gray-400 text-sm">
                    No documents in this knowledge base yet.
                  </div>
                )}
                {docs.map((doc) => (
                  <div
                    className="flex items-center justify-between rounded-xl border border-gray-100 px-4 py-3 hover:bg-gray-50"
                    key={doc.id}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xl">
                        {doc.fileType.includes("pdf")
                          ? "📑"
                          : doc.fileType.includes("image")
                            ? "🖼"
                            : "📄"}
                      </span>
                      <div>
                        <div className="font-medium text-gray-800 text-sm">
                          {doc.filename}
                        </div>
                        <div className="text-gray-400 text-xs">
                          {doc.chunkCount} chunks ·{" "}
                          {new Date(doc.uploadedAt).toLocaleDateString()}
                          {doc.status === "processing" && " · Processing..."}
                          {doc.status === "error" && " · Error processing"}
                        </div>
                      </div>
                    </div>
                    <button
                      className="rounded px-2 py-1 text-red-400 text-xs hover:bg-red-50 hover:text-red-600"
                      onClick={() => handleDeleteDoc(doc.id, doc.filename)}
                      type="button"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-gray-200 p-10 text-center text-gray-400 text-sm">
              Create or select a knowledge base to upload documents.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
