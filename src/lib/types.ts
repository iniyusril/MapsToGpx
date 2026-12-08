export type TravelMode =
  | "bicycling"
  | "driving"
  | "motorcycle"
  | "walking"
  | "transit";

export interface Coordinate {
  lat: number;
  lon: number;
}

export interface RoutePoint extends Coordinate {
  name: string;
}

export interface ParsedRoute {
  sourceUrl: string;
  locations: string[];
  travelMode: TravelMode;
}

export interface TurnInstruction {
  name: string;
  coordinate: Coordinate;
  distanceMeters: number;
  durationSeconds: number;
  maneuver: string;
}

export interface BikeRoute {
  points: RoutePoint[];
  track: Coordinate[];
  instructions: TurnInstruction[];
  distanceMeters: number;
  durationSeconds: number;
  travelMode: TravelMode;
}

export interface ConversionResult {
  route: BikeRoute;
  gpx: string;
  filename: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}
