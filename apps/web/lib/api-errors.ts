/** A typed HTTP failure. No stack trace or raw response body reaches the UI. */
export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly requestId: string;

  public constructor(code: string, message: string, status: number, requestId: string) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}
