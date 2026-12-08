"use client";

import L from "leaflet";
import { useEffect } from "react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import type { BikeRoute } from "@/lib/types";

function FitRoute({ route }: { route: BikeRoute }) {
  const map = useMap();

  useEffect(() => {
    const bounds = L.latLngBounds(
      route.track.map((point) => [point.lat, point.lon] as [number, number]),
    );
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
  }, [map, route.track]);

  return null;
}

export default function RouteMap({ route }: { route: BikeRoute }) {
  const center = route.track[Math.floor(route.track.length / 2)];

  return (
    <MapContainer
      className="route-map"
      center={[center.lat, center.lon]}
      zoom={12}
      scrollWheelZoom={false}
      attributionControl
    >
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
        attribution='Data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap">Perbaiki peta</a>'
      />
      <Polyline
        positions={route.track.map((point) => [point.lat, point.lon])}
        pathOptions={{ color: "#ff5c35", weight: 5, opacity: 0.9 }}
      />
      {route.points.map((point, index) => (
        <CircleMarker
          key={`${point.lat}-${point.lon}-${index}`}
          center={[point.lat, point.lon]}
          radius={index === 0 || index === route.points.length - 1 ? 8 : 6}
          pathOptions={{
            color: "#ffffff",
            fillColor:
              index === 0
                ? "#16885b"
                : index === route.points.length - 1
                  ? "#ff5c35"
                  : "#182b3a",
            fillOpacity: 1,
            weight: 3,
          }}
        >
          <Tooltip direction="top">{point.name}</Tooltip>
        </CircleMarker>
      ))}
      <FitRoute route={route} />
    </MapContainer>
  );
}
