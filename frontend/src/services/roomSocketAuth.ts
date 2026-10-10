export function resolveRoomSocketToken(
  accountToken: string | null,
  guestToken: string | null,
): string | null {
  // A room-scoped guest ticket may be left in this tab after login. The
  // account credential must win so the socket keeps the account's permissions.
  return accountToken || guestToken
}
