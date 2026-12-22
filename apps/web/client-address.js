/**
 * The address the API should rate limit. Visitors can send any
 * X-Forwarded-For they like, so only entries added by our own proxies count:
 * with `hops` trusted proxies in front, the real client is that many from the
 * right. With none, only the socket is believed.
 */
function clientAddress(forwardedFor, socketAddress, hops) {
  if (hops > 0 && forwardedFor) {
    const chain = String(forwardedFor)
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    const address = chain[chain.length - hops];
    if (address) return address;
  }
  return socketAddress || 'unknown';
}

module.exports = { clientAddress };
