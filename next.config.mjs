/** @type {import('next').NextConfig} */
const nextConfig = {
  // UI, REST, and WebSocket are served by server/index.js on one port.
  // Do not rewrite /api or /ws to another port — that drops button
  // presses on a process that is not talking to the power supply.
}

export default nextConfig