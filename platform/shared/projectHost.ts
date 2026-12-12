// Only a public-looking DNS name may leave the client. Never send the project's URL.
export function projectHost(value: string) {
  const host = value.toLowerCase().replace(/\.$/, "");
  if (host.length > 253 || !host.includes(".") || !host.split(".").every(
    label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)
  )) return "";
  if (/\.(?:\d+|0x[\da-f]+|local|internal|localhost|lan|home|test|invalid|example|onion|arpa)$/.test(host)) return "";
  return host;
}
