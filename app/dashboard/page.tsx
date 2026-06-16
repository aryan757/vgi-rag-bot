"use client";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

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
  docCount: number;
  docLimit: number | null;
  questionsToday: number;
  questionLimit: number | null;
}

const COMPANY_NAME = process.env.NEXT_PUBLIC_COMPANY_NAME || "Knowledge Base";
const ACCEPTED = ".pdf,.docx,.txt,.csv,.png,.jpg,.jpeg";

export default function DashboardPage() {
  const router = useRouter();
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [usage, setUsage] = useState<UsageStats | null>(null);
  const [uploading, setUploading] = useState<Record<string, number>>({});
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchData = useCallback(async () => {
    const [docsRes, usageRes] = await Promise.all([
      fetch("/api/documents"),
      fetch("/api/usage"),
    ]);
    if (docsRes.ok) {
      setDocs(await docsRes.json());
    }
    if (usageRes.ok) {
      setUsage(await usageRes.json());
    }
  }, []);

  useEffect(() => {
    fetchData();
    const params = new URLSearchParams(window.location.search);
    if (params.get("upgraded") === "true") {
      // biome-ignore lint/suspicious/noAlert: simple post-checkout confirmation
      alert("Welcome to Pro! Your account has been upgraded.");
      router.replace("/dashboard");
    }
  }, [fetchData, router]);

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArray = Array.from(files);
      for (const file of fileArray) {
        setUploading((u) => ({ ...u, [file.name]: 0 }));
        const form = new FormData();
        form.append("file", file);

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
      fetchData();
    },
    [fetchData]
  );

  async function handleDelete(docId: string, filename: string) {
    // biome-ignore lint/suspicious/noAlert: confirm destructive delete
    if (!confirm(`Delete "${filename}"? This cannot be undone.`)) {
      return;
    }
    await fetch(`/api/documents/${docId}/delete`, { method: "DELETE" });
    fetchData();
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
            <div className="mb-1 text-gray-500 text-sm">Documents</div>
            <div className="font-semibold text-2xl">{usage.docCount}</div>
            <div className="text-gray-400 text-sm">
              {usage.docLimit
                ? `of ${usage.docLimit} on Free plan`
                : "Unlimited (Pro)"}
            </div>
            {usage.docLimit && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full bg-purple-500"
                  style={{
                    width: `${Math.min(100, (usage.docCount / usage.docLimit) * 100)}%`,
                  }}
                />
              </div>
            )}
          </div>
          <div className="rounded-xl border border-gray-200 p-4">
            <div className="mb-1 text-gray-500 text-sm">Questions today</div>
            <div className="font-semibold text-2xl">{usage.questionsToday}</div>
            <div className="text-gray-400 text-sm">
              {usage.questionLimit
                ? `of ${usage.questionLimit} on Free plan`
                : "Unlimited (Pro)"}
            </div>
            {usage.questionLimit && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
                <div
                  className="h-full rounded-full bg-blue-500"
                  style={{
                    width: `${Math.min(100, (usage.questionsToday / usage.questionLimit) * 100)}%`,
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Upload zone — clicking anywhere (or the button) opens the picker */}
      <div
        className={`mb-6 w-full cursor-pointer rounded-xl border-2 border-dashed p-10 text-center transition-colors ${
          isDragging
            ? "border-purple-400 bg-purple-50"
            : "border-gray-200 hover:border-gray-300"
        }`}
        onClick={() => fileInputRef.current?.click()}
        onDragLeave={() => setIsDragging(false)}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDrop={onDrop}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            fileInputRef.current?.click();
          }
        }}
        role="button"
        tabIndex={0}
      >
        <div className="mb-3 text-4xl">📄</div>
        <div className="mb-1 font-medium text-gray-700 text-sm">
          Drag and drop files here
        </div>
        <div className="mb-4 text-gray-400 text-xs">
          PDF, DOCX, TXT, CSV, PNG, JPG supported
        </div>
        <span className="inline-block rounded-lg bg-gray-900 px-4 py-2 text-sm text-white hover:bg-gray-700">
          Choose files
        </span>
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

      {/* Documents list */}
      <div className="space-y-2">
        {docs.length === 0 && Object.keys(uploading).length === 0 && (
          <div className="py-12 text-center text-gray-400 text-sm">
            No documents yet. Upload your first file above.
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
              onClick={() => handleDelete(doc.id, doc.filename)}
              type="button"
            >
              Delete
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
