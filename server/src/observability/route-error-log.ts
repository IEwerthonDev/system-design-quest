export interface RouteErrorLogEntry {
  level: 'error';
  route: string;
  errorName: string;
  errorMessage: string;
}

export function routeErrorLogEntry(route: string, err: unknown): RouteErrorLogEntry {
  if (err instanceof Error) {
    return { level: 'error', route, errorName: err.name, errorMessage: err.message };
  }
  return { level: 'error', route, errorName: 'NonError', errorMessage: String(err) };
}

export function logRouteError(route: string, err: unknown): void {
  console.error(JSON.stringify(routeErrorLogEntry(route, err)));
}
