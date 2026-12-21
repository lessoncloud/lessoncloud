"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch, API_PUBLIC_BASE } from "../lib/api";
import { ModelPicker } from "./model-picker";
import { LibraryModelPreview } from "./library-model-preview";
import type { LessonVisualPreference } from "@/lib/types";
import { LoadingState } from "./orbit-loader";
interface Item {
  reference: string;
  title: string;
  thumbnailUrl?: string | null;
  modelUrl?: string;
}
export function LessonVisualChoice({
  model,
  onModel,
  disabled,
  required = false,
}: {
  model: string;
  preference: LessonVisualPreference;
  onModel: (value: string) => void;
  onPreference: (value: LessonVisualPreference) => void;
  disabled: boolean;
  required?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (required) setExpanded(true);
  }, [required]);
  // Collapse only when the person picks a different model, not on every re-render or preference
  // change, which used to snap the panel shut while they were still choosing.
  const previousModel = useRef(model);
  useEffect(() => {
    if (model && model !== previousModel.current) setExpanded(false);
    previousModel.current = model;
  }, [model]);
  const query = useQuery({
    queryKey: ["lesson-model-suggestions"],
    enabled: expanded,
    queryFn: async () => {
      const [privateModels, workspace] = await Promise.all([
        apiFetch<{ items: Item[] }>("/learning/model-picker?source=private"),
        apiFetch<{ items: Item[] }>("/learning/model-picker?source=workspace"),
      ]);
      return [...privateModels.items, ...workspace.items].slice(0, 4);
    },
  });
  return (
    <section
      className="lesson-visual-choice"
      aria-label="Choose lesson visuals"
    >
      <details
        open={expanded}
        onToggle={(event) => setExpanded(event.currentTarget.open)}
      >
        <summary>
          {required && !model ? "Choose visuals to continue" : "Lesson visuals"}
          {model ? " · 3D model selected" : " · choose your 3D model"}
        </summary>
        <div className="lesson-visual-content">
          <p>
            Your lesson is built around an interactive 3D model. The agent adds
            supporting images where they help explain a concept.
          </p>
          <div
            className="lesson-visual-options"
            role="group"
            aria-label="Lesson visual approach"
          >
            <ModelPicker value={model} onChange={onModel} disabled={disabled} />
          </div>
          {expanded && query.isPending && (
            <LoadingState label="Loading available models…" />
          )}
          {query.error && (
            <p role="alert">
              Model suggestions could not load.{" "}
              <button
                className="agent-pill"
                type="button"
                onClick={() => void query.refetch()}
              >
                Retry
              </button>
            </p>
          )}
          <div className="lesson-model-suggestions">
            {query.data?.map((item) => (
              <button
                type="button"
                disabled={disabled}
                key={item.reference}
                aria-pressed={model === item.reference}
                onClick={() => onModel(item.reference)}
              >
                <LibraryModelPreview
                  title={item.title}
                  src={item.thumbnailUrl?.replace("/api/v1", API_PUBLIC_BASE)}
                  modelUrl={item.modelUrl?.replace("/api/v1", API_PUBLIC_BASE)}
                />
                <strong>{item.title}</strong>
              </button>
            ))}
          </div>
          {query.data?.length === 0 && (
            <p>
              No accessible models are available here yet. Upload a model or
              find one on Sketchfab to build your 3D lesson.
            </p>
          )}
          <div className="lesson-visual-links">
            <a target="_blank" rel="noreferrer" href="/console/learn/library">
              Add your own model ↗
            </a>
            <a target="_blank" rel="noreferrer" href="/console/models">
              Find on Sketchfab ↗
            </a>
          </div>
        </div>
      </details>
    </section>
  );
}
