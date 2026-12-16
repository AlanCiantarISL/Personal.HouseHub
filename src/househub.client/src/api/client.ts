export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message)
  }
}

type RequestOptions = RequestInit & { parentModeToken?: string | null }

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { parentModeToken, headers, ...requestOptions } = options
  const response = await fetch(path, {
    ...requestOptions,
    headers: {
      ...(requestOptions.body ? { 'Content-Type': 'application/json' } : {}),
      ...(parentModeToken ? { 'X-Parent-Mode': parentModeToken } : {}),
      ...headers,
    },
  })

  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as {
      detail?: string
      title?: string
      errors?: Record<string, string[]>
    } | null
    const validationMessage = problem?.errors
      ? Object.values(problem.errors).flat().find(Boolean)
      : undefined
    throw new ApiError(
      problem?.detail ?? validationMessage ?? problem?.title ?? 'House Hub could not complete that request.',
      response.status,
    )
  }

  if (response.status === 204 || response.headers.get('content-length') === '0') {
    return undefined as T
  }

  const body = await response.text()
  if (!body.trim()) return undefined as T
  return JSON.parse(body) as T
}
