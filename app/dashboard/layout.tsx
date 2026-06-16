import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { auth } from "@/app/(auth)/auth";

export default function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Suspense fallback={null}>
        <DashboardGuard>{children}</DashboardGuard>
      </Suspense>
    </div>
  );
}

// Auth/cookies are dynamic; under `cacheComponents` they must be read inside a
// Suspense boundary (mirrors the template's (chat) layout pattern).
async function DashboardGuard({ children }: { children: ReactNode }) {
  const session = await auth();

  // Uploading and billing require a real (non-guest) account.
  if (!session?.user?.id || session.user.type === "guest") {
    redirect("/register");
  }

  return <>{children}</>;
}
