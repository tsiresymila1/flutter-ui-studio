// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DeviceBody, DeviceOverlay, skinFor } from "./DeviceSkin";

describe("device skins", () => {
  it("picks the hardware per preset", () => {
    expect(skinFor(393, 852).id).toBe("iphone-island");
    expect(skinFor(375, 667).id).toBe("iphone-home");
    expect(skinFor(412, 915).id).toBe("android-punch");
    expect(skinFor(333, 777).id).toBe("android-punch"); // custom size
  });

  it("draws the island on iPhone 15 and a home button on the SE", () => {
    const island = render(
      <>
        <DeviceBody skin={skinFor(393, 852)} width={393} height={852} />
        <DeviceOverlay skin={skinFor(393, 852)} color="#000" />
      </>,
    );
    expect(island.getByTestId("device-body").dataset.skin).toBe(
      "iphone-island",
    );
    expect(island.container.querySelectorAll("svg")).toHaveLength(3); // signal, wifi, battery
    island.unmount();
    const se = render(
      <DeviceBody skin={skinFor(375, 667)} width={375} height={667} />,
    );
    expect(se.getByTestId("device-body").dataset.skin).toBe("iphone-home");
  });
});
