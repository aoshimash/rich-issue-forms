// The new value fits the record type: an IPv4 address in dotted decimal for
// A, an IPv6 address for AAAA, a host name for CNAME, and 1 to 255 characters
// for TXT. An empty value passes: whether one is needed is the field's
// isRequired. Without a record type there is nothing to compare with, so the
// value passes until one is chosen.
export default function dnsRecordValue(value, values) {
  if (value === null) return true;
  switch (values.recordType) {
    case "A":
      return isIpv4(value);
    case "AAAA":
      return isIpv6(value);
    case "CNAME":
      return isHostName(value);
    case "TXT":
      return value.length <= 255;
    default:
      return true;
  }
}

function isIpv4(text) {
  const parts = text.split(".");
  return (
    parts.length === 4 &&
    parts.every(
      (part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255,
    )
  );
}

// Eight groups of 1 to 4 hexadecimal digits, or fewer with one "::" standing
// for the missing groups. An embedded IPv4 address is not accepted.
function isIpv6(text) {
  const group = /^[0-9A-Fa-f]{1,4}$/;
  const halves = text.split("::");
  if (halves.length > 2) return false;
  const groups = halves.map((half) => (half === "" ? [] : half.split(":")));
  if (!groups.every((list) => list.every((part) => group.test(part)))) {
    return false;
  }
  const count = groups.reduce((sum, list) => sum + list.length, 0);
  return halves.length === 2 ? count <= 7 : count === 8;
}

function isHostName(text) {
  return (
    text.length <= 253 &&
    /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(text)
  );
}
