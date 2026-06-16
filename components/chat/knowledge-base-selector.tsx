"use client";

import { DatabaseIcon, PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { fetcher } from "@/lib/utils";
import { ChevronDownIcon } from "./icons";

interface KnowledgeBase {
  id: string;
  name: string;
  docCount: number;
}

const COOKIE = "selected-kb-id";

function readCookie(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const m = document.cookie.match(/(?:^|;\s*)selected-kb-id=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

function writeCookie(id: string) {
  document.cookie = `${COOKIE}=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`;
}

// Lets the user choose which knowledge base a new chat will query. The choice
// is persisted in a cookie and read by the chat transport. Existing chats stay
// locked to the KB they were created with (enforced server-side).
export function KnowledgeBaseSelector() {
  const router = useRouter();
  const { data: kbs } = useSWR<KnowledgeBase[]>("/api/kb", fetcher);
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Initialise from cookie, and default to the first KB if none chosen yet.
  useEffect(() => {
    if (!kbs) {
      return;
    }
    const fromCookie = readCookie();
    if (fromCookie && kbs.some((k) => k.id === fromCookie)) {
      setSelectedId(fromCookie);
    } else if (kbs.length > 0) {
      setSelectedId(kbs[0].id);
      writeCookie(kbs[0].id);
    } else {
      setSelectedId(null);
    }
  }, [kbs]);

  if (kbs && kbs.length === 0) {
    return (
      <Button
        className="h-8 gap-1.5 text-xs"
        onClick={() => router.push("/dashboard")}
        size="sm"
        variant="outline"
      >
        <PlusIcon className="size-3.5" />
        Create a knowledge base
      </Button>
    );
  }

  const selected = kbs?.find((k) => k.id === selectedId);

  return (
    <DropdownMenu onOpenChange={setOpen} open={open}>
      <DropdownMenuTrigger asChild>
        <Button className="h-8 gap-1.5 text-xs" size="sm" variant="outline">
          <DatabaseIcon className="size-3.5 text-muted-foreground" />
          <span className="max-w-[140px] truncate">
            {selected ? selected.name : "Select knowledge base"}
          </span>
          <ChevronDownIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[220px]">
        {kbs?.map((kb) => (
          <DropdownMenuItem
            className="flex items-center justify-between gap-3"
            key={kb.id}
            onSelect={() => {
              setSelectedId(kb.id);
              writeCookie(kb.id);
            }}
          >
            <span className="truncate">{kb.name}</span>
            <span className="text-muted-foreground text-xs">
              {kb.docCount} {kb.docCount === 1 ? "doc" : "docs"}
            </span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push("/dashboard")}>
          <PlusIcon className="mr-2 size-3.5" />
          Manage knowledge bases
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
