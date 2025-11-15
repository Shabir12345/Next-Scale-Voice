import { describe, expect, it } from "vitest";
import { buildInteractionSeries, generateEmptySeries, generateMockSeries } from "@/lib/supabase";

describe("analytics helpers", () => {
  it("creates a zero-filled series for the requested window", () => {
    const series = generateEmptySeries(7);
    expect(series).toHaveLength(7);
    const totals = series.map((point) => point.total);
    expect(totals.every((value) => value === 0)).toBe(true);
  });

  it("fills buckets with interaction rows", () => {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const rows = [
      { id: "1", created_at: today.toISOString() },
      { id: "2", created_at: today.toISOString() },
      { id: "3", created_at: yesterday.toISOString() },
    ];

    const series = buildInteractionSeries(rows, 2);
    expect(series).toHaveLength(2);
    const totals = series.map((point) => point.total);
    expect(totals).toEqual([1, 2]);
  });

  it("falls back to mock data when there are no interactions", () => {
    const series = buildInteractionSeries([], 5);
    expect(series).toHaveLength(5);
    const totals = series.map((point) => point.total);
    expect(totals.some((value) => value > 0)).toBe(true);
    const mock = generateMockSeries(5);
    expect(series).toEqual(mock);
  });
});
