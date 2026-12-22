import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TaskBoard } from "@/components/tasks/task-board";
import { SEED_DATA } from "@/lib/mock-data/seed";

describe("TaskBoard accessibility", () => {
  it("keeps the task button accessible name aligned with its visible content", () => {
    const task = SEED_DATA.TASKS[0];
    const html = renderToStaticMarkup(createElement(TaskBoard, {
      tasks: [task],
      onMove: () => undefined,
      onToggle: () => undefined
    }));
    expect(html).toContain(task.title);
    expect(html).toContain(task.tag);
    expect(html).toContain(task.assignee);
    expect(html).not.toContain('aria-label="' + task.title + '"');
  });
});
