/**
 * Error type for expected, client-facing failures (4xx).
 * Anything that is not an HttpError is treated as an internal error and
 * reported as a generic 500 without leaking details.
 */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "HttpError";
  }
}
