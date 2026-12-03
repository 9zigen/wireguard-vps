import * as React from "react"

// The QR library is only needed when a config or an authenticator setup is shown, so it loads
// then instead of with the dashboard.
const QRCodeSVG = React.lazy(() => import("qrcode.react").then((m) => ({ default: m.QRCodeSVG })))

/** A QR code at a fixed size; a quiet placeholder of the same size holds its place while it loads. */
export function QrCode({ value, size = 200 }: { value: string; size?: number }) {
  return (
    <React.Suspense fallback={<div style={{ width: size, height: size }} className="rounded bg-sunk" />}>
      <QRCodeSVG value={value} size={size} level="M" />
    </React.Suspense>
  )
}
