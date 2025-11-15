"use client";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToolForm } from "@/components/tools/tool-form";

describe("ToolForm", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("displays an error when config JSON is invalid", async () => {
    const user = userEvent.setup();
    global.fetch = vi.fn() as unknown as typeof global.fetch;

    render(<ToolForm />);

    const nameInput = screen.getByLabelText(/name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Calendar");

    const configInput = screen.getByLabelText(/config/i);
    await user.clear(configInput);
    await user.type(configInput, "{{ invalid json");

    const submitButton = screen.getByRole("button", { name: /create tool/i });
    await user.click(submitButton);

    expect(await screen.findByText(/config must be valid json/i)).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("submits the tool definition to the API", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ tool: { id: "tool-123" } }),
    });

    global.fetch = fetchMock as unknown as typeof global.fetch;

    render(<ToolForm onCreated={onCreated} />);

    const nameInput = screen.getByLabelText(/name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Calendar");

    const descriptionInput = screen.getByLabelText(/description/i);
    await user.clear(descriptionInput);
    await user.type(descriptionInput, "Mock calendar integration.");

    const submitButton = screen.getByRole("button", { name: /create tool/i });
    await user.click(submitButton);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/tools");
    expect(options?.method).toBe("POST");

    const body = JSON.parse(options?.body?.toString() ?? "{}");
    expect(body).toMatchObject({
      name: "Calendar",
      description: "Mock calendar integration.",
    });
    expect(body.config).toMatchObject({
      type: "function",
      function: {
        name: expect.any(String),
        parameters: expect.any(Object),
      },
    });

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalled();
    });
  });
});


