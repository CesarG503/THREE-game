export const OBSERVER_SHOTS = Object.freeze(["overview", "follow", "orbit", "closeup", "camera"]);
const MAX_DURATION_SECONDS = 120;

export function validateObserverRequest(request, allowedTargetIds, allowedCameraIds) {
  if (!request || typeof request !== "object" || Array.isArray(request)) throw new TypeError("request must be an object");
  if (!OBSERVER_SHOTS.includes(request.shot)) throw new TypeError("unsupported shot");
  const durationSeconds = request.durationSeconds === undefined ? 2 : request.durationSeconds;
  if (typeof durationSeconds !== "number" || !Number.isFinite(durationSeconds) || durationSeconds < 0 || durationSeconds > MAX_DURATION_SECONDS) {
    throw new RangeError("durationSeconds must be between 0 and 120");
  }
  if (request.target !== undefined && (typeof request.target !== "string" || !allowedTargetIds.has(request.target))) {
    throw new Error("target is not permitted");
  }
  if (request.shot === "camera" && (typeof request.cameraId !== "string" || !allowedCameraIds.has(request.cameraId))) {
    throw new Error("cameraId is not an available logic camera");
  }
  return Object.freeze({ shot: request.shot, ...(request.target ? { target: request.target } : {}), ...(request.cameraId ? { cameraId: request.cameraId } : {}), durationSeconds });
}

export function canOpenObserver({ gameMode, canEdit, spectatorAllowed }) {
  return gameMode === "editor" && (canEdit === true || spectatorAllowed === true);
}

export function chooseDirectorShot(event) {
  if (event === "started") return "overview";
  if (event === "checkpoint") return "follow";
  if (event === "finished") return "closeup";
  if (event === "spawn" || event === "trigger") return "orbit";
  if (event === "death") return "overview";
  return null;
}
