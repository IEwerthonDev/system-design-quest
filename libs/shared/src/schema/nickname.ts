export const NICKNAME_MIN_LENGTH = 3;
export const NICKNAME_MAX_LENGTH = 20;
const NICKNAME_PATTERN = /^[a-zA-Z0-9_-]+$/;

export function isValidNickname(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length >= NICKNAME_MIN_LENGTH &&
    trimmed.length <= NICKNAME_MAX_LENGTH &&
    NICKNAME_PATTERN.test(trimmed)
  );
}

export function normalizeNickname(value: string): string {
  return value.trim();
}
