import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { auth } from "@/app/(auth)/auth";

export default function InsightsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Suspense fallback={null}>
        <InsightsGuard>{children}</InsightsGuard>
      </Suspense>
    </div>
  );
}

async function InsightsGuard({ children }: { children: ReactNode }) {
  const session = await auth();
  if (!session?.user?.id || session.user.type === "guest") {
    redirect("/register");
  }
  return <>{children}</>;
}
