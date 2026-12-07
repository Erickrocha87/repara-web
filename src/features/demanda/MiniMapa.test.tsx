import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const leaflet = vi.hoisted(() => {
  const fitBounds = vi.fn();
  const remove = vi.fn();
  const limites = { pad: vi.fn(() => "limites-com-folga") };
  const toBounds = vi.fn(() => limites);
  const adicionavel = () => ({ addTo: vi.fn().mockReturnThis() });
  return {
    fitBounds,
    remove,
    toBounds,
    limites,
    modulo: {
      map: vi.fn(() => ({
        attributionControl: { setPrefix: vi.fn() },
        fitBounds,
        remove,
      })),
      tileLayer: vi.fn(adicionavel),
      // A circle cannot give its bounds before the map has a view (zoom): like the real one.
      circle: vi.fn(() => ({
        addTo: vi.fn().mockReturnThis(),
        getBounds: () => {
          throw new TypeError("Set map center and zoom first.");
        },
      })),
      circleMarker: vi.fn(adicionavel),
      latLng: vi.fn(() => ({ toBounds })),
    },
  };
});

vi.mock("leaflet", () => ({ default: leaflet.modulo, ...leaflet.modulo }));
vi.mock("leaflet/dist/leaflet.css", () => ({}));

import { MiniMapa } from "./MiniMapa";

describe("MiniMapa", () => {
  it("fits the view to the radius without asking the circle for bounds (map has no view yet)", async () => {
    const { unmount } = render(
      <MiniMapa
        latitude={-23.5}
        longitude={-46.6}
        raioMetros={40}
        categoriaCodigo="BURACO"
        tiles={{ tipo: "osm" }}
      />,
    );

    await waitFor(() => expect(leaflet.fitBounds).toHaveBeenCalledWith(leaflet.limites.pad.mock.results[0].value));
    expect(leaflet.toBounds).toHaveBeenCalledWith(80);
    expect(leaflet.limites.pad).toHaveBeenCalledWith(0.35);

    unmount();
    expect(leaflet.remove).toHaveBeenCalled();
  });
});
