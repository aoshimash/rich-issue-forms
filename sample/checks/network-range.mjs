// The network range is an IPv4 CIDR block in a private address range
// (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16), with no bit set after the
// prefix, and a prefix from /16 to /28; production needs /22 or larger.
// An empty value passes: whether one is needed is the field's isRequired.
export default function networkRange(value, values) {
  if (value === null) return true;
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(value);
  if (match === null) return false;
  const octets = match.slice(1, 5).map(Number);
  const prefix = Number(match[5]);
  if (octets.some((octet) => octet > 255)) return false;
  if (prefix < 16 || prefix > 28) return false;
  if (values.stage === "production" && prefix > 22) return false;
  const address =
    ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
  const hostBits = 2 ** (32 - prefix) - 1;
  if (address % (hostBits + 1) !== 0) return false;
  const inRange = (base, bits) =>
    Math.floor(address / 2 ** (32 - bits)) === Math.floor(base / 2 ** (32 - bits));
  return (
    inRange(0x0a000000, 8) || inRange(0xac100000, 12) || inRange(0xc0a80000, 16)
  );
}
