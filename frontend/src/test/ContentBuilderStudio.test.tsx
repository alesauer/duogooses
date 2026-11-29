import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { ContentTree } from "@/features/builder/ContentTree";
import type { LessonDraft } from "@/features/builder/LessonEditorPane";
import { PropertiesPanel } from "@/features/builder/PropertiesPanel";
import type {
  StudioLessonDetail,
  StudioSubjectTree,
} from "@/features/builder/studioTypes";

const mockTree: StudioSubjectTree = {
  id: "subj-1",
  organization_id: null,
  code: "ALG101",
  slug: "alg101",
  title: "Algoritmos",
  description: "Introdução",
  icon: "book",
  accent_color: "#58CC02",
  license_type: "cc-by",
  status: "draft",
  degree_program_id: "prog-1",
  is_reusable: false,
  review_note: "",
  published_at: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  competencies: [
    { id: "comp-1", code: "C1", name: "Lógica", description: "", bloom_level: "understand" },
  ],
  units: [
    {
      id: "unit-1",
      subject_id: "subj-1",
      title: "Unidade 1",
      description: "",
      position: 1,
      status: "draft",
      learning_paths: [
        {
          id: "path-1",
          unit_id: "unit-1",
          subject_id: "subj-1",
          title: "Trilha A",
          description: "",
          position: 1,
          status: "draft",
          modules: [
            {
              id: "mod-1",
              learning_path_id: "path-1",
              title: "Módulo Básico",
              description: "",
              position: 1,
              status: "draft",
              lessons: [
                {
                  id: "les-1",
                  module_id: "mod-1",
                  title: "Variáveis",
                  summary: "Conceito inicial",
                  estimated_minutes: 10,
                  position: 1,
                  status: "draft",
                  version_number: 1,
                  ai_generated: false,
                  difficulty: "easy",
                  availability: "available",
                  activity_count: 2,
                  has_content: true,
                  has_objective: true,
                  has_unpublished_changes: false,
                  updated_at: "2026-01-01T00:00:00Z",
                },
                {
                  id: "les-2",
                  module_id: "mod-1",
                  title: "Laços",
                  summary: "",
                  estimated_minutes: 15,
                  position: 2,
                  status: "published",
                  version_number: 1,
                  ai_generated: false,
                  difficulty: "medium",
                  availability: "available",
                  activity_count: 0,
                  has_content: false,
                  has_objective: false,
                  has_unpublished_changes: false,
                  updated_at: "2026-01-01T00:00:00Z",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const mockLesson: StudioLessonDetail = {
  id: "les-1",
  module_id: "mod-1",
  title: "Variáveis",
  summary: "Conceito inicial",
  objective: "Entender variáveis",
  content_html: "<p>Conteúdo</p>",
  estimated_minutes: 10,
  position: 1,
  status: "draft",
  version_number: 1,
  review_note: "",
  published_version_id: null,
  has_unpublished_changes: false,
  published_at: null,
  updated_at: "2026-01-01T00:00:00Z",
  ai_generated: false,
  difficulty: "easy",
  xp_reward: 25,
  availability: "available",
  available_from: null,
  learning_objectives: ["Entender variáveis"],
  prerequisite_ids: [],
  competency_ids: ["comp-1"],
  activities: [],
};

const mockDraft: LessonDraft = {
  title: "Variáveis",
  summary: "Conceito inicial",
  objective: "Entender variáveis",
  content_html: "<p>Conteúdo</p>",
  estimated_minutes: 10,
  difficulty: "easy",
  xp_reward: 25,
  availability: "available",
  available_from: null,
  learning_objectives: ["Entender variáveis"],
  prerequisite_ids: [],
  competency_ids: ["comp-1"],
};

describe("ContentTree", () => {
  it("renders hierarchy and filters lessons by search query", () => {
    const onAction = vi.fn();
    render(
      <ContentTree
        tree={mockTree}
        selected={{ kind: "lesson", id: "les-1" }}
        onAction={onAction}
      />
    );

    expect(screen.getByText("Unidade 1")).toBeInTheDocument();
    expect(screen.getByText("Variáveis")).toBeInTheDocument();
    expect(screen.getByText("Laços")).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/filtrar/i);
    fireEvent.change(searchInput, { target: { value: "Variáveis" } });

    expect(screen.getByText("Variáveis")).toBeInTheDocument();
    expect(screen.queryByText("Laços")).not.toBeInTheDocument();
  });
});

describe("PropertiesPanel", () => {
  it("shows lesson properties and calls onDraftChange when edited", () => {
    const onDraftChange = vi.fn();
    render(
      <PropertiesPanel
        tree={mockTree}
        selected={{ kind: "lesson", id: "les-1" }}
        lesson={mockLesson}
        draft={mockDraft}
        onDraftChange={onDraftChange}
        onRenameContainer={vi.fn()}
        onClose={vi.fn()}
      />
    );

    const titleInput = screen.getByDisplayValue("Variáveis");
    fireEvent.change(titleInput, { target: { value: "Variáveis e Tipos" } });
    expect(onDraftChange).toHaveBeenCalledWith({ title: "Variáveis e Tipos" });
  });
});
