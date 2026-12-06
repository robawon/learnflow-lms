// Base application error with HTTP status code and machine-readable error code.
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

// Helper for 400 Bad Request errors.
export function badRequest(message: string, code = "BAD_REQUEST") {
  return new AppError(400, code, message);
}

// Helper for 401 Unauthorized errors.
export function unauthorized(message = "Authentication required", code = "UNAUTHORIZED") {
  return new AppError(401, code, message);
}

// Helper for 403 Forbidden errors.
export function forbidden(message = "You do not have permission to perform this action", code = "FORBIDDEN") {
  return new AppError(403, code, message);
}

// Helper for 404 Not Found errors.
export function notFound(message = "Resource not found", code = "NOT_FOUND") {
  return new AppError(404, code, message);
}
