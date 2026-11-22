// The network range is a private IPv4 CIDR block (10.0.0.0/8, 172.16.0.0/12,
// 192.168.0.0/16) with no bit set after the prefix, and a prefix from /16 to
// /28; production needs /22 or larger. Each octet is read as a decimal number,
// leading zeros included (010 is 10). An empty value passes: whether one is
// needed is the field's isRequired.
export default function networkRange(value, values) {
  if (value === null) return true;
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(
    value,
  );
  if (match === null) return false;
  const octets = match.slice(1, 5).map(Number);
  const prefix = Number(match[5]);
  if (octets.some((octet) => octet > 255)) return false;
  if (prefix < 16 || prefix > 28) return false;
  if (values.stage === "production" && prefix > 22) return false;
  const address = octets.reduce((sum, octet) => sum * 256 + octet, 0);
  const size = 2 ** (32 - prefix);
  if (address % size !== 0) return false;
  const within = (base, bits) =>
    Math.floor(address / 2 ** (32 - bits)) ===
    Math.floor(base / 2 ** (32 - bits));
  return (
    within(0x0a000000, 8) || within(0xac100000, 12) || within(0xc0a80000, 16)
  );
}
