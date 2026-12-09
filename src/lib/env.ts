export function resolveAppName(value: string | undefined): string {
  return value?.trim() || "PokerIQ";
}

export const publicEnv = {
  appName: resolveAppName(process.env.NEXT_PUBLIC_APP_NAME),
};
