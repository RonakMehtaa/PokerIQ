export const applicationVersion = "1.0.0";
const candidate = process.env.VERCEL_GIT_COMMIT_SHA;
export const releaseCommit =
  candidate && /^[a-f0-9]{40}$/.test(candidate) ? candidate : null;
export const offlineShellVersion = releaseCommit?.slice(0, 12) ?? "m10-1";
