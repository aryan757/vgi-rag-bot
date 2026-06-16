"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

interface KnowledgeBase {
  id: string;
  name: string;
  docCount: number;
}

interface Question {
  position: number;
  question: string;
  options: string[];
}

interface ResultItem extends Question {
  correctIndex: number;
  explanation: string;
  userAnswerIndex: number | null;
}

type Difficulty = "low" | "medium" | "high";
type Mode = "setup" | "taking" | "results";

export default function McqPage() {
  const router = useRouter();
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [kbId, setKbId] = useState("");
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [context, setContext] = useState("");

  const [mode, setMode] = useState<Mode>("setup");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [quizId, setQuizId] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [results, setResults] = useState<ResultItem[]>([]);
  const [score, setScore] = useState(0);

  useEffect(() => {
    fetch("/api/kb")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: KnowledgeBase[]) => {
        setKbs(data);
        if (data.length > 0) {
          setKbId(data[0].id);
        }
      });
  }, []);

  const handleGenerate = useCallback(async () => {
    setBusy(true);
    setError("");
    const res = await fetch("/api/mcq/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kbId, count, difficulty, context }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error || "Failed to generate quiz");
      return;
    }
    setQuizId(data.quizId);
    setQuestions(data.questions);
    setAnswers({});
    setMode("taking");
  }, [kbId, count, difficulty, context]);

  const handleSubmit = useCallback(async () => {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/mcq/quizzes/${quizId}/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error || "Failed to submit quiz");
      return;
    }
    setResults(data.results);
    setScore(data.score);
    setMode("results");
  }, [quizId, answers]);

  function reset() {
    setMode("setup");
    setQuestions([]);
    setResults([]);
    setAnswers({});
    setError("");
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="font-semibold text-2xl">MCQ Generator</h1>
          <p className="text-gray-500 text-sm">
            Test your knowledge with AI-generated multiple-choice questions.
          </p>
        </div>
        <button
          className="rounded-lg border border-gray-200 px-3 py-1.5 text-gray-600 text-sm hover:bg-gray-50"
          onClick={() => router.push("/insights")}
          type="button"
        >
          View insights
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-red-700 text-sm">
          {error}
        </div>
      )}

      {/* ---------------- SETUP ---------------- */}
      {mode === "setup" &&
        (kbs.length === 0 ? (
          <div className="rounded-xl border border-gray-200 p-8 text-center">
            <p className="mb-4 text-gray-600 text-sm">
              You need a knowledge base with documents first.
            </p>
            <button
              className="rounded-lg bg-black px-4 py-2 text-sm text-white hover:bg-gray-800"
              onClick={() => router.push("/dashboard")}
              type="button"
            >
              Go to Knowledge Bases
            </button>
          </div>
        ) : (
          <div className="space-y-5 rounded-xl border border-gray-200 p-6">
            <div>
              <label
                className="mb-1.5 block font-medium text-gray-700 text-sm"
                htmlFor="kb"
              >
                Knowledge base
              </label>
              <select
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                id="kb"
                onChange={(e) => setKbId(e.target.value)}
                value={kbId}
              >
                {kbs.map((kb) => (
                  <option key={kb.id} value={kb.id}>
                    {kb.name} ({kb.docCount} docs)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label
                  className="mb-1.5 block font-medium text-gray-700 text-sm"
                  htmlFor="count"
                >
                  Number of questions: {count}
                </label>
                <input
                  className="w-full"
                  id="count"
                  max={20}
                  min={1}
                  onChange={(e) => setCount(Number(e.target.value))}
                  type="range"
                  value={count}
                />
              </div>
              <div>
                <label
                  className="mb-1.5 block font-medium text-gray-700 text-sm"
                  htmlFor="difficulty"
                >
                  Difficulty
                </label>
                <select
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                  id="difficulty"
                  onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                  value={difficulty}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>
            </div>

            <div>
              <label
                className="mb-1.5 block font-medium text-gray-700 text-sm"
                htmlFor="context"
              >
                Focus / purpose{" "}
                <span className="text-gray-400">(optional)</span>
              </label>
              <textarea
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                id="context"
                onChange={(e) => setContext(e.target.value)}
                placeholder="e.g. focus on chapter 3, or questions for a job interview"
                rows={2}
                value={context}
              />
            </div>

            <button
              className="w-full rounded-lg bg-purple-600 px-4 py-2.5 font-medium text-sm text-white hover:bg-purple-700 disabled:opacity-50"
              disabled={busy || !kbId}
              onClick={handleGenerate}
              type="button"
            >
              {busy ? "Generating..." : `Generate ${count} questions`}
            </button>
          </div>
        ))}

      {/* ---------------- TAKING ---------------- */}
      {mode === "taking" && (
        <div className="space-y-5">
          {questions.map((q) => (
            <div
              className="rounded-xl border border-gray-200 p-5"
              key={q.position}
            >
              <div className="mb-3 font-medium text-gray-800 text-sm">
                {q.position + 1}. {q.question}
              </div>
              <div className="space-y-2">
                {q.options.map((opt, oi) => (
                  <label
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                      answers[q.position] === oi
                        ? "border-purple-400 bg-purple-50"
                        : "border-gray-200 hover:bg-gray-50"
                    }`}
                    key={oi}
                  >
                    <input
                      checked={answers[q.position] === oi}
                      name={`q-${q.position}`}
                      onChange={() =>
                        setAnswers((a) => ({ ...a, [q.position]: oi }))
                      }
                      type="radio"
                    />
                    {opt}
                  </label>
                ))}
              </div>
            </div>
          ))}
          <div className="flex gap-2">
            <button
              className="rounded-lg bg-purple-600 px-5 py-2.5 font-medium text-sm text-white hover:bg-purple-700 disabled:opacity-50"
              disabled={busy || Object.keys(answers).length < questions.length}
              onClick={handleSubmit}
              type="button"
            >
              {busy ? "Grading..." : "Submit answers"}
            </button>
            <button
              className="rounded-lg border border-gray-200 px-4 py-2.5 text-gray-600 text-sm hover:bg-gray-50"
              onClick={reset}
              type="button"
            >
              Cancel
            </button>
          </div>
          {Object.keys(answers).length < questions.length && (
            <p className="text-gray-400 text-xs">
              Answer all {questions.length} questions to submit.
            </p>
          )}
        </div>
      )}

      {/* ---------------- RESULTS ---------------- */}
      {mode === "results" && (
        <div className="space-y-5">
          <div className="rounded-xl border border-purple-200 bg-purple-50 p-6 text-center">
            <div className="text-gray-600 text-sm">Your score</div>
            <div className="font-bold text-4xl text-purple-700">
              {score} / {results.length}
            </div>
            <div className="mt-1 text-gray-500 text-sm">
              {Math.round((score / results.length) * 100)}%
            </div>
          </div>

          {results.map((r) => {
            const isCorrect = r.userAnswerIndex === r.correctIndex;
            return (
              <div
                className="rounded-xl border border-gray-200 p-5"
                key={r.position}
              >
                <div className="mb-3 flex items-start gap-2">
                  <span className={isCorrect ? "text-green-600" : "text-red-500"}>
                    {isCorrect ? "✓" : "✗"}
                  </span>
                  <span className="font-medium text-gray-800 text-sm">
                    {r.position + 1}. {r.question}
                  </span>
                </div>
                <div className="space-y-2">
                  {r.options.map((opt, oi) => {
                    const correct = oi === r.correctIndex;
                    const chosen = oi === r.userAnswerIndex;
                    return (
                      <div
                        className={`rounded-lg border px-3 py-2 text-sm ${
                          correct
                            ? "border-green-300 bg-green-50 text-green-800"
                            : chosen
                              ? "border-red-300 bg-red-50 text-red-700"
                              : "border-gray-200 text-gray-600"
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
                  <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-gray-600 text-xs">
                    <span className="font-medium">Explanation: </span>
                    {r.explanation}
                  </div>
                )}
              </div>
            );
          })}

          <div className="flex gap-2">
            <button
              className="rounded-lg bg-black px-5 py-2.5 font-medium text-sm text-white hover:bg-gray-800"
              onClick={reset}
              type="button"
            >
              New quiz
            </button>
            <button
              className="rounded-lg border border-gray-200 px-4 py-2.5 text-gray-600 text-sm hover:bg-gray-50"
              onClick={() => router.push("/insights")}
              type="button"
            >
              View insights
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
