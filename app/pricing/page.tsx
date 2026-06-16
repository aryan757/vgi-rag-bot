"use client";
import Link from "next/link";

const FREE_FEATURES = [
  "5 documents",
  "50 questions per day",
  "GPT-4o powered",
  "Hybrid search",
];
const PRO_FEATURES = [
  "Unlimited documents",
  "Unlimited questions",
  "GPT-4o powered",
  "Hybrid search",
  "Priority support",
];

export default function PricingPage() {
  async function handleUpgrade() {
    const res = await fetch("/api/stripe/checkout", { method: "POST" });
    const { url, error } = await res.json().catch(() => ({}));
    if (url) {
      window.location.href = url;
    } else if (res.status === 401) {
      // Not signed in — send them to register first.
      window.location.href = "/register";
    } else if (error) {
      // biome-ignore lint/suspicious/noAlert: surface checkout error
      alert(error);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-4 py-20">
      <h1 className="mb-2 font-semibold text-3xl text-gray-900">
        Simple pricing
      </h1>
      <p className="mb-12 text-gray-500">
        Start free. Upgrade when you need more.
      </p>

      <div className="grid w-full max-w-3xl grid-cols-1 gap-6 md:grid-cols-2">
        {/* Free */}
        <div className="rounded-2xl border border-gray-200 bg-white p-8">
          <div className="mb-1 font-medium text-gray-500 text-sm">Free</div>
          <div className="mb-6 font-bold text-4xl text-gray-900">
            $0<span className="font-normal text-gray-400 text-lg">/mo</span>
          </div>
          <ul className="mb-8 space-y-3">
            {FREE_FEATURES.map((f) => (
              <li
                className="flex items-center gap-2 text-gray-600 text-sm"
                key={f}
              >
                <span className="text-green-500">✓</span> {f}
              </li>
            ))}
          </ul>
          <Link
            className="block rounded-xl border border-gray-200 py-2.5 text-center font-medium text-gray-700 text-sm hover:bg-gray-50"
            href="/register"
          >
            Get started free
          </Link>
        </div>

        {/* Pro */}
        <div className="rounded-2xl border border-gray-800 bg-gray-900 p-8">
          <div className="mb-1 font-medium text-purple-400 text-sm">Pro</div>
          <div className="mb-6 font-bold text-4xl text-white">
            $29<span className="font-normal text-gray-400 text-lg">/mo</span>
          </div>
          <ul className="mb-8 space-y-3">
            {PRO_FEATURES.map((f) => (
              <li
                className="flex items-center gap-2 text-gray-300 text-sm"
                key={f}
              >
                <span className="text-purple-400">✓</span> {f}
              </li>
            ))}
          </ul>
          <button
            className="w-full rounded-xl bg-purple-600 py-2.5 font-medium text-sm text-white hover:bg-purple-700"
            onClick={handleUpgrade}
            type="button"
          >
            Upgrade to Pro
          </button>
        </div>
      </div>
    </div>
  );
}
