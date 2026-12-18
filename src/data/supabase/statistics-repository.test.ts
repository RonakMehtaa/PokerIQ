import { describe, expect, it, vi } from "vitest";
import type { PokerClient } from "./hand-repository";
import { StatisticsRepository } from "./statistics-repository";

describe("Players directory", () => {
  const data = { total: 0, uncertain: 0, rows: [] };

  it("retries a database timeout once with the same scope and sort", async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { code: "57014" } })
      .mockResolvedValueOnce({ data, error: null });
    const repo = new StatisticsRepository({ rpc } as unknown as PokerClient);

    await expect(
      repo.playerDirectory({ position: "BTN" }, "Maple", "", "vpip", 25, 50),
    ).resolves.toEqual(data);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(2, "player_analytics_directory", {
      p_filters: { position: "BTN" },
      p_query: "Maple",
      p_role: "",
      p_sort: "vpip",
      p_min: 25,
      p_offset: 50,
    });
  });

  it.each([
    ["57014", 2],
    ["42501", 1],
  ])("stops on database error %s after %i attempts", async (code, attempts) => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code } });
    const repo = new StatisticsRepository({ rpc } as unknown as PokerClient);

    await expect(
      repo.playerDirectory({}, "", "", "hands", 0, 0),
    ).rejects.toThrow("Statistics could not be read.");
    expect(rpc).toHaveBeenCalledTimes(attempts);
  });
});
