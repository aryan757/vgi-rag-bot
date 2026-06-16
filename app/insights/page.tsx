"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

interface QuizSummary {
  id: string;
  title: string;
  kbName: string;
  difficulty: string;
  score: number | null;
  numQuestions: number;
  percent: number;
  completedAt: string | null;
}

interface Insights {
  totals: {
    totalQuizzes: number;
    totalQuestions: number;
    totalCorrect: number;
    averagePercent: number;
  };
  trend: { id: string; title: string; percent: number }[];
  quizzes: QuizSummary[];
}

interface ReviewQuestion {
  position: number;
  question: string;
  options: string[];
  correctIndex?: number;
  explanation?: string;
  userAnswerIndex: number | null;
}

export default function InsightsPage() {
  const router = useRouter();
  const [data, setData] = useState<Insights | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [review, setReview] = useState<ReviewQuestion[] | null>(null);

  useEffect(() => {
    fetch("/api/insights")
      .then((r) => (r.ok ? r.json() : null))
      .then(setData);
  }, []);

  async function toggleReview(id: string) {
    if (openId === id) {
      setOpenId(null);
      setReview(null);
      return;
    }
    setOpenId(id);
    setReview(null);
    const res = await fetch(`/api/mcq/quizzes/${id}`);
    if (res.ok) {
      const detail = await res.json();
      setReview(detail.questions);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="font-semibold text-2xl">Insights</h1>
          <p className="text-gray-500 text-sm">
            Your quiz history, scores, and progress.
          </p>
        </div>
        <button
          className="rounded-lg bg-purple-600 px-4 py-1.5 text-sm text-white hover:bg-purple-700"
          onClick={() => router.push("/mcq")}
          type="button"
        >
          New quiz
        </button>
      </div>

      {!data && <div className="py-12 text-center text-gray-400">Loading…</div>}

      {data && data.totals.totalQuizzes === 0 && (
        <div className="rounded-xl border border-gray-200 p-10 text-center">
          <p className="mb-4 text-gray-600 text-sm">
            You haven't taken any quizzes yet.
          </p>
          <button
            className="rounded-lg bg-black px-4 py-2 text-sm text-white hover:bg-gray-800"
            onClick={() => router.push("/mcq")}
            type="button"
          >
            Generate your first quiz
          </button>
        </div>
      )}

      {data && data.totals.totalQuizzes > 0 && (
        <>
          {/* Summary cards */}
          <div className="mb-6 grid grid-cols-3 gap-4">
            <div className="rounded-xl border border-gray-200 p-4">
              <div className="text-gray-500 text-sm">Quizzes taken</div>
              <div className="font-semibold text-2xl">
                {data.totals.totalQuizzes}
              </div>
            </div>
            <div className="rounded-xl border border-gray-200 p-4">
              <div className="text-gray-500 text-sm">Questions answered</div>
              <div className="font-semibold text-2xl">
                {data.totals.totalQuestions}
              </div>
            </div>
            <div className="rounded-xl border border-gray-200 p-4">
              <div className="text-gray-500 text-sm">Average score</div>
              <div className="font-semibold text-2xl text-purple-700">
                {data.totals.averagePercent}%
              </div>
            </div>
          </div>

          {/* Progress trend */}
          {data.trend.length > 1 && (
            <div className="mb-6 rounded-xl border border-gray-200 p-5">
              <div className="mb-3 font-medium text-gray-700 text-sm">
                Progress over time
              </div>
              <div className="flex h-32 items-end gap-1.5">
                {data.trend.map((t) => (
                  <div
                    className="flex flex-1 flex-col items-center gap-1"
                    key={t.id}
                    title={`${t.title}: ${t.percent}%`}
                  >
                    <div
                      className="w-full rounded-t bg-purple-400"
                      style={{ height: `${Math.max(4, t.percent)}%` }}
                    />
                    <span className="text-[10px] text-gray-400">
                      {t.percent}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Past quizzes */}
          <div className="space-y-2">
            {data.quizzes.map((q) => (
              <div
                className="rounded-xl border border-gray-100"
                key={q.id}
              >
                <button
                  className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-gray-50"
                  onClick={() => toggleReview(q.id)}
                  type="button"
                >
                  <div>
                    <div className="font-medium text-gray-800 text-sm">
                      {q.title}
                    </div>
                    <div className="text-gray-400 text-xs">
                      {q.kbName} · {q.difficulty} ·{" "}
                      {q.completedAt
                        ? new Date(q.completedAt).toLocaleDateString()
                        : ""}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold text-purple-700 text-sm">
                      {q.score}/{q.numQuestions}
                    </div>
                    <div className="text-gray-400 text-xs">{q.percent}%</div>
                  </div>
                </button>

                {openId === q.id && (
                  <div className="border-gray-100 border-t px-4 py-3">
                    {!review && (
                      <div className="text-gray-400 text-sm">Loading…</div>
                    )}
                    {review?.map((r) => {
                      const isCorrect = r.userAnswerIndex === r.correctIndex;
                      return (
                        <div className="mb-3 last:mb-0" key={r.position}>
                          <div className="mb-1.5 flex items-start gap-2 font-medium text-gray-800 text-sm">
                            <span
                              className={
                                isCorrect ? "text-green-600" : "text-red-500"
                              }
                            >
                              {isCorrect ? "✓" : "✗"}
                            </span>
                            {r.position + 1}. {r.question}
                          </div>
                          <div className="space-y-1 pl-5">
                            {r.options.map((opt, oi) => {
                              const correct = oi === r.correctIndex;
                              const chosen = oi === r.userAnswerIndex;
                              return (
                                <div
                                  className={`rounded px-2 py-1 text-xs ${
                                    correct
                                      ? "bg-green-50 text-green-800"
                                      : chosen
                                        ? "bg-red-50 text-red-700"
                                        : "text-gray-500"
                                  }`}
                                  key={oi}
                                >
                                  {opt}
                                  {correct && " ✓"}
                                  {chosen && !correct && " (your answer)"}
                                </div>
                              );
                            })}
                          </div>
                          {r.explanation && (
                            <div className="mt-1.5 pl-5 text-gray-500 text-xs">
                              {r.explanation}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
