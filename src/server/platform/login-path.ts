const PLATFORM_LOGIN_PATH_PATTERN = /^\/[A-Za-z0-9_-]{16,128}$/;

function configuredPlatformLoginPath() {
  const path = process.env.PLATFORM_LOGIN_PATH?.trim();
  return path && PLATFORM_LOGIN_PATH_PATTERN.test(path) ? path : null;
}

export function getPlatformLoginPath() {
  const path = configuredPlatformLoginPath();
  if (!path) {
    throw new Error("PLATFORM_LOGIN_PATH doit être configuré avec un chemin aléatoire d’au moins 16 caractères.");
  }
  return path;
}

export function matchesPlatformLoginPath(pathname: string) {
  return configuredPlatformLoginPath() === pathname;
}
