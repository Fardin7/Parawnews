// RFC 9457 problem details, same shape as ASP.NET Core ProblemDetails, so screens handle mock and
// real back-end errors identically.
export class ApiError extends Error {
  constructor(status, code, detail = '', extra = {}) {
    super(detail || code);
    this.name = 'ApiError';
    this.status = status;
    this.problem = { type: `https://paranews.com/problems/${code}`, title: code, status, code, detail, ...extra };
  }
  get code() { return this.problem.code; }
}

export const unauthorized = () => new ApiError(401, 'unauthorized', 'Sign in required');
export const forbidden = (perm) => new ApiError(403, 'forbidden', `Missing permission ${perm}`, { permission: perm });
export const notFound = (what) => new ApiError(404, 'not_found', `${what} not found`);
export const staleRevision = () => new ApiError(412, 'stale_revision', 'Someone else changed this item. Reload to see the latest version.');
export const validation = (errors) => new ApiError(400, 'validation', 'Validation failed', { errors });
export const notConnected = (flag) => new ApiError(501, 'not_connected', `Not connected yet: ${flag}`, { flag });
export const notInMockYet = (op) => new ApiError(501, 'not_in_mock_yet', `${op} is part of the contract and arrives in a later build phase`);
