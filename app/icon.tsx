import { ImageResponse } from "next/og";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

/** Wordmark glyph: acid square on ink. Matches the nav mark. */
export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0a0a0b",
        }}
      >
        <div style={{ width: 18, height: 18, background: "#d8ff3e" }} />
      </div>
    ),
    { ...size },
  );
}
