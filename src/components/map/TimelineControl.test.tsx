import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TimelineControl } from "./TimelineControl";

describe("timeline with fire history alone", () => {
  it("shows the year and no hectare figure, on screen or to a screen reader", () => {
    const noop = () => {};
    const { container, getByRole } = render(
      <TimelineControl
        currentYear={2023}
        playing={false}
        playSpeed={400}
        range={[1917, 2025]}
        stepSize={1}
        rendering={false}
        prefersReducedMotion={false}
        activeLayerIds={["fire-history"]}
        onTogglePlay={noop}
        onSetYear={noop}
        onSetSpeed={noop}
        onSetStepSize={noop}
        onClose={noop}
      />
    );
    expect(container.textContent).toContain("2023");
    expect(container.textContent).not.toMatch(/\bha\b|hectares|burned/);
    expect(getByRole("slider").getAttribute("aria-valuetext")).toBe("2023");
  });
});
